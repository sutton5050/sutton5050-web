import json
import os
import time
import uuid

import boto3
from boto3.dynamodb.conditions import Key

from shared.auth_utils import get_jwt_secret, verify_jwt

dynamodb = boto3.resource("dynamodb")
table = dynamodb.Table(os.environ["TABLE_NAME"])

CORS = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type,Authorization",
    "Content-Type": "application/json",
}


def resp(status: int, body: dict) -> dict:
    return {"statusCode": status, "headers": CORS, "body": json.dumps(body)}


def require_auth(event) -> tuple:
    """Returns (payload, None) on success or (None, error_response) on failure."""
    auth_header = (event.get("headers") or {}).get("authorization", "")
    if not auth_header.startswith("Bearer "):
        return None, resp(401, {"error": "Missing or invalid Authorization header"})
    token = auth_header[7:]
    try:
        payload = verify_jwt(token, get_jwt_secret())
        return payload, None
    except ValueError as e:
        return None, resp(401, {"error": str(e)})


def lambda_handler(event, context):
    _, err = require_auth(event)
    if err:
        return err

    route = event.get("routeKey", "")

    if route == "GET /entries":
        return handle_list()

    if route == "POST /entries":
        body = json.loads(event.get("body") or "{}")
        return handle_create(body)

    if route == "PUT /entries/order":
        body = json.loads(event.get("body") or "{}")
        return handle_reorder(body)

    if route == "PUT /entries/{id}":
        entry_id = (event.get("pathParameters") or {}).get("id")
        body = json.loads(event.get("body") or "{}")
        return handle_update(entry_id, body)

    if route == "DELETE /entries/{id}":
        entry_id = (event.get("pathParameters") or {}).get("id")
        return handle_delete(entry_id)

    return resp(404, {"error": "Not found"})


def _sort_key(item):
    """Entries the user has ordered come in their saved order. Entries without
    a saved position (added since the last reorder) go first, newest first."""
    created = item.get("created_at", "")
    # Invert created_at so newer sorts first within the same bucket
    newest_first = tuple(-ord(c) for c in created)
    if "position" in item:
        return (1, int(item["position"]), newest_first)
    return (0, 0, newest_first)


def handle_list():
    try:
        result = table.query(KeyConditionExpression=Key("PK").eq("ENTRY"))
        items = result.get("Items", [])
        entries = [
            {
                "id": item["SK"],
                "encrypted_data": item["encrypted_data"],
                "iv": item["iv"],
                "created_at": item.get("created_at", ""),
            }
            for item in sorted(items, key=_sort_key)
        ]
        return resp(200, {"entries": entries})
    except Exception as e:
        return resp(500, {"error": str(e)})


def handle_create(body: dict):
    try:
        encrypted_data = body.get("encrypted_data")
        iv = body.get("iv")
        if not encrypted_data or not iv:
            return resp(400, {"error": "Missing encrypted_data or iv"})

        entry_id = str(uuid.uuid4())
        table.put_item(
            Item={
                "PK": "ENTRY",
                "SK": entry_id,
                "encrypted_data": encrypted_data,
                "iv": iv,
                "created_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            }
        )
        return resp(201, {"id": entry_id})
    except Exception as e:
        return resp(500, {"error": str(e)})


def handle_delete(entry_id: str):
    try:
        if not entry_id:
            return resp(400, {"error": "Missing entry ID"})
        table.delete_item(Key={"PK": "ENTRY", "SK": entry_id})
        return resp(200, {"deleted": True})
    except Exception as e:
        return resp(500, {"error": str(e)})


def handle_update(entry_id: str, body: dict):
    try:
        encrypted_data = body.get("encrypted_data")
        iv = body.get("iv")
        if not entry_id:
            return resp(400, {"error": "Missing entry ID"})
        if not encrypted_data or not iv:
            return resp(400, {"error": "Missing encrypted_data or iv"})

        table.update_item(
            Key={"PK": "ENTRY", "SK": entry_id},
            UpdateExpression="SET encrypted_data = :d, iv = :iv, updated_at = :u",
            ConditionExpression="attribute_exists(SK)",
            ExpressionAttributeValues={
                ":d": encrypted_data,
                ":iv": iv,
                ":u": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            },
        )
        return resp(200, {"id": entry_id})
    except table.meta.client.exceptions.ConditionalCheckFailedException:
        return resp(404, {"error": "Entry not found"})
    except Exception as e:
        return resp(500, {"error": str(e)})


def handle_reorder(body: dict):
    """Body: {"ids": [id, id, ...]} in the desired display order."""
    try:
        ids = body.get("ids")
        if not isinstance(ids, list) or not all(isinstance(i, str) and i for i in ids):
            return resp(400, {"error": "ids must be a list of entry IDs"})
        if len(ids) > 1000:
            return resp(400, {"error": "Too many entries"})

        for position, entry_id in enumerate(ids):
            try:
                table.update_item(
                    Key={"PK": "ENTRY", "SK": entry_id},
                    UpdateExpression="SET #p = :p",
                    ConditionExpression="attribute_exists(SK)",
                    ExpressionAttributeNames={"#p": "position"},
                    ExpressionAttributeValues={":p": position},
                )
            except table.meta.client.exceptions.ConditionalCheckFailedException:
                continue  # entry was deleted meanwhile — skip it
        return resp(200, {"ordered": len(ids)})
    except Exception as e:
        return resp(500, {"error": str(e)})
