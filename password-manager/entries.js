// ── Entries ───────────────────────────────────────────────────────────────────
// Vault CRUD, search/filter, rendering, editing and drag-to-reorder.
// Depends on: app.js (state), crypto.js (decrypt, encrypt, esc)

const MASK = "••••••••";
let editingId = null;   // id of the entry open in the editor, null when adding
let deletingId = null;  // id awaiting delete confirmation

function api(path, opts = {}) {
  return fetch(`${API_URL}${path}`, {
    ...opts,
    headers: {
      Authorization: `Bearer ${authToken}`,
      ...(opts.body ? { "Content-Type": "application/json" } : {}),
    },
  });
}

async function loadEntries() {
  const el = document.getElementById("entries-body");
  if (!allEntries.length) el.innerHTML = '<div class="state">Loading…</div>';

  try {
    const res = await api("/entries");
    if (!res.ok) throw new Error("Fetch failed");

    const { entries } = await res.json();

    const decrypted = await Promise.all(
      entries.map(async (e) => {
        const plain = await decrypt(e.encrypted_data, e.iv, encryptionKey);
        return { id: e.id, ...plain };
      })
    );

    allEntries = decrypted;
    filterEntries(); // re-apply any active search after a reload
  } catch (e) {
    el.innerHTML = `<div class="state err">Could not load entries — ${esc(e.message)}</div>`;
  }
}

// ── Search ────────────────────────────────────────────────────────────────────

function filterEntries() {
  const q = document.getElementById("search").value.trim().toLowerCase();
  const list = document.getElementById("entries-body");
  list.classList.toggle("is-filtered", !!q);
  document.getElementById("list-hint").hidden = !!q || allEntries.length < 2;

  if (!q) {
    renderEntries(allEntries);
    return;
  }
  const filtered = allEntries.filter((e) =>
    (e.site || "").toLowerCase().includes(q) ||
    (e.username || "").toLowerCase().includes(q) ||
    (e.description || "").toLowerCase().includes(q)
  );
  renderEntries(filtered);
}

// ── Render ────────────────────────────────────────────────────────────────────

function icon(name) {
  return `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
}

function hueFor(str) {
  let h = 0;
  for (const c of str.toLowerCase()) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}

function renderEntries(entries) {
  const el = document.getElementById("entries-body");
  document.getElementById("entry-count").textContent =
    entries.length === allEntries.length
      ? entries.length
      : `${entries.length} of ${allEntries.length}`;

  if (entries.length === 0) {
    el.innerHTML = allEntries.length === 0
      ? '<div class="state"><strong>No passwords yet</strong>Add your first one with “New entry”.</div>'
      : '<div class="state"><strong>No matches</strong>Try a different search.</div>';
    return;
  }

  el.innerHTML = entries
    .map((e, i) => {
      const site = e.site || "—";
      const letter = (site.match(/[a-z0-9]/i) || ["?"])[0].toUpperCase();
      return `
      <div class="entry" data-id="${esc(e.id)}" style="animation-delay:${Math.min(i, 12) * 25}ms">
        <button class="grip" data-action="grip" title="Drag to reorder (or use ↑ ↓ keys)" aria-label="Reorder ${esc(site)}">${icon("grip")}</button>
        <span class="avatar" style="--h:${hueFor(site)}" aria-hidden="true">${esc(letter)}</span>
        <div class="entry-main">
          <div class="entry-site">${esc(site)}</div>
          <div class="entry-sub">
            <button class="entry-user" data-action="copy-user" title="Copy username">${esc(e.username || "—")}</button>
            ${e.description ? `<span class="entry-note">${esc(e.description)}</span>` : ""}
          </div>
        </div>
        <div class="entry-pw">
          <span class="pw-text masked">${MASK}</span>
          <button class="icon-btn" data-action="reveal" title="Show password" aria-label="Show password">${icon("eye")}</button>
          <button class="icon-btn" data-action="copy" title="Copy password" aria-label="Copy password">${icon("copy")}</button>
        </div>
        <div class="menu-wrap">
          <button class="icon-btn" data-action="menu" title="More" aria-label="More actions" aria-haspopup="menu">${icon("more")}</button>
          <div class="menu" role="menu" hidden>
            <button role="menuitem" data-action="edit">${icon("pencil")}Edit</button>
            <button role="menuitem" class="danger" data-action="delete">${icon("trash")}Delete</button>
          </div>
        </div>
      </div>`;
    })
    .join("");
}

// ── Row actions (event delegation) ────────────────────────────────────────────
// Passwords are looked up from allEntries in memory rather than stored in the
// DOM, keeping plaintext out of the page source until explicitly revealed.

document.getElementById("entries-body").addEventListener("click", (ev) => {
  const btn = ev.target.closest("[data-action]");
  if (!btn) return;
  const row = btn.closest(".entry");
  const entry = row && allEntries.find((e) => e.id === row.dataset.id);
  if (!entry) return;

  switch (btn.dataset.action) {
    case "reveal": return toggleReveal(row, entry, btn);
    case "copy": return copyText(entry.password, "Password copied", btn);
    case "copy-user": return copyText(entry.username, "Username copied");
    case "menu": return toggleMenu(row);
    case "edit": closeMenus(); return openEditor(entry);
    case "delete": closeMenus(); return askDelete(entry);
  }
});

function toggleReveal(row, entry, btn) {
  const el = row.querySelector(".pw-text");
  const show = el.classList.contains("masked");
  el.textContent = show ? entry.password : MASK;
  el.classList.toggle("masked", !show);
  el.classList.toggle("revealed", show);
  btn.innerHTML = icon(show ? "eye-off" : "eye");
  btn.title = show ? "Hide password" : "Show password";
}

async function copyText(text, msg, btn) {
  try {
    await navigator.clipboard.writeText(text || "");
    showToast(msg);
    if (btn) {
      btn.innerHTML = icon("check");
      btn.classList.add("is-done");
      setTimeout(() => {
        btn.innerHTML = icon("copy");
        btn.classList.remove("is-done");
      }, 1400);
    }
  } catch {
    showToast("Copy failed — use the reveal button instead", true);
  }
}

// ── ⋯ menu ────────────────────────────────────────────────────────────────────

function closeMenus() {
  document.querySelectorAll(".menu:not([hidden])").forEach((m) => (m.hidden = true));
}

function toggleMenu(row) {
  const menu = row.querySelector(".menu");
  const wasOpen = !menu.hidden;
  closeMenus();
  if (wasOpen) return;
  menu.hidden = false;
  // Open upwards if it would run off the bottom of the screen
  const rect = menu.getBoundingClientRect();
  menu.classList.toggle("up", rect.bottom > window.innerHeight - 8);
  menu.querySelector("button").focus();
}

document.addEventListener("click", (ev) => {
  if (!ev.target.closest(".menu-wrap")) closeMenus();
});

document.addEventListener("keydown", (ev) => {
  if (ev.key !== "Escape") return;
  closeMenus();
  if (!document.getElementById("editor").hidden) closeEditor();
  if (!document.getElementById("confirm").hidden) closeConfirm();
});

// ── Add / edit ────────────────────────────────────────────────────────────────

const FIELDS = { site: "f-site", username: "f-user", password: "f-pass", description: "f-desc" };

function openEditor(entry) {
  editingId = entry ? entry.id : null;
  for (const [key, id] of Object.entries(FIELDS)) {
    document.getElementById(id).value = entry ? entry[key] || "" : "";
  }
  const pw = document.getElementById("f-pass");
  pw.type = "password";
  pw.nextElementSibling.innerHTML = icon("eye");

  document.getElementById("editor-title").textContent = entry ? `Edit ${entry.site || "entry"}` : "New entry";
  document.getElementById("editor-icon").innerHTML = icon(entry ? "pencil" : "plus");
  document.getElementById("save-btn").textContent = entry ? "Save changes" : "Save";
  document.getElementById("save-error").textContent = "";
  document.getElementById("editor").hidden = false;
  setTimeout(() => document.getElementById(entry ? "f-user" : "f-site").focus(), 30);
}

function closeEditor() {
  document.getElementById("editor").hidden = true;
  Object.values(FIELDS).forEach((id) => (document.getElementById(id).value = ""));
  editingId = null;
}

async function saveEntry() {
  const site = document.getElementById("f-site").value.trim();
  const username = document.getElementById("f-user").value.trim();
  const password = document.getElementById("f-pass").value;
  const description = document.getElementById("f-desc").value.trim();
  const errEl = document.getElementById("save-error");
  const btn = document.getElementById("save-btn");
  const label = btn.textContent;

  errEl.textContent = "";
  if (!site || !username || !password) {
    errEl.textContent = "Site, username and password are required";
    return;
  }

  btn.disabled = true;
  btn.textContent = "Saving…";

  try {
    const { iv, ciphertext } = await encrypt(
      { site, username, password, description },
      encryptionKey
    );
    const body = JSON.stringify({ encrypted_data: ciphertext, iv });
    const res = editingId
      ? await api(`/entries/${encodeURIComponent(editingId)}`, { method: "PUT", body })
      : await api("/entries", { method: "POST", body });

    if (!res.ok) throw new Error("Save failed");

    const wasEdit = !!editingId;
    closeEditor();
    await loadEntries();
    showToast(wasEdit ? "Changes saved" : "Entry saved");
  } catch (e) {
    errEl.textContent = e.message;
  } finally {
    btn.disabled = false;
    btn.textContent = label;
  }
}

// ── Delete ────────────────────────────────────────────────────────────────────

function askDelete(entry) {
  deletingId = entry.id;
  document.getElementById("confirm-title").textContent = `Delete ${entry.site || "entry"}?`;
  document.getElementById("confirm-text").textContent =
    `The saved password for ${entry.username || "this account"} will be permanently removed. This can't be undone.`;
  document.getElementById("confirm").hidden = false;
  setTimeout(() => document.getElementById("confirm-btn").focus(), 30);
}

function closeConfirm() {
  document.getElementById("confirm").hidden = true;
  deletingId = null;
}

async function confirmDelete() {
  if (!deletingId) return;
  const btn = document.getElementById("confirm-btn");
  btn.disabled = true;
  try {
    const res = await api(`/entries/${encodeURIComponent(deletingId)}`, { method: "DELETE" });
    if (!res.ok) throw new Error("Delete failed");
    closeConfirm();
    await loadEntries();
    showToast("Entry deleted");
  } catch (e) {
    showToast(e.message, true);
  } finally {
    btn.disabled = false;
  }
}

// ── Reorder ───────────────────────────────────────────────────────────────────
// Drag a row by its grip (mouse or touch), or focus the grip and press ↑ / ↓.
// The new order is saved to the API once the drag ends.

(() => {
  const list = document.getElementById("entries-body");
  let drag = null;

  list.addEventListener("pointerdown", (ev) => {
    const grip = ev.target.closest('[data-action="grip"]');
    if (!grip || list.classList.contains("is-filtered") || ev.button > 0) return;
    ev.preventDefault();
    closeMenus();

    const row = grip.closest(".entry");
    drag = { row, startY: ev.clientY, offset: 0, before: currentOrder() };
    grip.setPointerCapture(ev.pointerId);
    row.classList.add("dragging");
    document.body.classList.add("is-dragging");
  });

  list.addEventListener("pointermove", (ev) => {
    if (!drag) return;
    const { row } = drag;
    let dy = ev.clientY - drag.startY;

    // Swap with neighbours while the dragged row is past their midpoint
    // (loops so a fast drag can move several places in one event)
    for (;;) {
      const prev = row.previousElementSibling;
      const next = row.nextElementSibling;
      if (dy < 0 && prev && dy < -prev.offsetHeight / 2) {
        swap(prev, row, prev);
        drag.startY -= prev.offsetHeight;
      } else if (dy > 0 && next && dy > next.offsetHeight / 2) {
        swap(row, next, next);
        drag.startY += next.offsetHeight;
      } else break;
      dy = ev.clientY - drag.startY;
    }
    row.style.transform = `translateY(${dy}px)`;
  });

  const end = () => {
    if (!drag) return;
    const { row, before } = drag;
    drag = null;
    row.style.transition = "transform 0.18s ease";
    row.style.transform = "";
    setTimeout(() => {
      row.style.transition = "";
      row.classList.remove("dragging");
    }, 180);
    document.body.classList.remove("is-dragging");
    commitOrder(before);
  };
  list.addEventListener("pointerup", end);
  list.addEventListener("pointercancel", end);

  // Keyboard reordering
  list.addEventListener("keydown", (ev) => {
    const grip = ev.target.closest('[data-action="grip"]');
    if (!grip || list.classList.contains("is-filtered")) return;
    if (ev.key !== "ArrowUp" && ev.key !== "ArrowDown") return;
    ev.preventDefault();
    const row = grip.closest(".entry");
    const before = currentOrder();
    if (ev.key === "ArrowUp" && row.previousElementSibling) swap(row.previousElementSibling, row, row.previousElementSibling);
    if (ev.key === "ArrowDown" && row.nextElementSibling) swap(row, row.nextElementSibling, row.nextElementSibling);
    grip.focus();
    commitOrder(before);
  });

  // Moves `b` above `a` (adjacent rows, a first), sliding `slide` into its new place
  function swap(a, b, slide) {
    const top = slide.getBoundingClientRect().top;
    list.insertBefore(b, a);
    const delta = top - slide.getBoundingClientRect().top;
    slide.style.transition = "none";
    slide.style.transform = `translateY(${delta}px)`;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      slide.style.transition = "transform 0.18s ease";
      slide.style.transform = "";
    }));
  }

  function currentOrder() {
    return [...list.querySelectorAll(".entry")].map((r) => r.dataset.id);
  }

  let saveTimer = null;
  function commitOrder(before) {
    const after = currentOrder();
    if (after.join() === before.join()) return;
    const byId = new Map(allEntries.map((e) => [e.id, e]));
    allEntries = after.map((id) => byId.get(id)).filter(Boolean);

    // Debounce so a burst of arrow-key moves becomes one save
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveOrder, 400);
  }

  async function saveOrder() {
    try {
      const res = await api("/entries/order", {
        method: "PUT",
        body: JSON.stringify({ ids: allEntries.map((e) => e.id) }),
      });
      if (!res.ok) throw new Error();
      showToast("Order saved");
    } catch {
      showToast("Couldn't save the new order", true);
      loadEntries();
    }
  }
})();

// ── Show / hide a password field ──────────────────────────────────────────────

function togglePwField(inputId, btn) {
  const input = document.getElementById(inputId);
  const show = input.type === "password";
  input.type = show ? "text" : "password";
  btn.innerHTML = icon(show ? "eye-off" : "eye");
  btn.title = show ? "Hide password" : "Show password";
  btn.setAttribute("aria-label", btn.title);
}

// ── Toast ─────────────────────────────────────────────────────────────────────

let toastTimer = null;
function showToast(msg, isError = false) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.toggle("is-error", isError);
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2400);
}
