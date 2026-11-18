// ── App cards ─────────────────────────────────────────────────────────────────
// Add or update entries here to change what appears on the dashboard.
// Set live: true and add an href when an app is ready to use.
// Use favicon: "domain.com" to pull the site's icon, or icon: "lock" for a
// built-in line icon (see ICONS below).
// Set search: "term" to match against vault entries in credential-copy mode.
// Set noCredentials: true to always navigate normally (e.g. the password manager itself).

const apps = [
  // ── Communication & Daily ───────────────────────────────────────────────────
  {
    favicon: "whatsapp.com",
    title: "WhatsApp",
    desc: "Messages and chats without picking up your phone.",
    href: "https://web.whatsapp.com",
    search: "whatsapp",
    live: true,
  },
  {
    favicon: "calendar.google.com",
    title: "Google Calendar",
    desc: "Your schedule at a glance.",
    href: "https://calendar.google.com",
    search: "google calendar",
    live: true,
  },

  // ── Productivity & Dev ──────────────────────────────────────────────────────
  {
    favicon: "drive.google.com",
    title: "Google Drive",
    desc: "Files, docs, and everything in between.",
    href: "https://drive.google.com",
    search: "google drive",
    live: true,
  },
  {
    favicon: "github.com",
    title: "GitHub",
    desc: "Repos, pull requests, and code.",
    href: "https://github.com",
    search: "github",
    live: true,
  },
  {
    favicon: "aws.amazon.com",
    title: "AWS Console",
    desc: "Manage your cloud infrastructure.",
    href: "https://console.aws.amazon.com",
    search: "aws",
    live: true,
  },
  {
    icon: "lock",
    title: "Password Manager",
    desc: "Encrypted password vault — all crypto happens in your browser.",
    href: "/passwords",
    noCredentials: true,
    live: true,
  },

  // ── Entertainment ───────────────────────────────────────────────────────────
  {
    favicon: "open.spotify.com",
    title: "Spotify",
    desc: "Music, podcasts, and playlists.",
    href: "https://open.spotify.com",
    search: "spotify",
    live: true,
  },
  {
    favicon: "youtube.com",
    title: "YouTube",
    desc: "Videos, tutorials, and everything else.",
    href: "https://youtube.com",
    search: "youtube",
    live: true,
  },
  {
    favicon: "chess.com",
    title: "Chess.com",
    desc: "Play, learn, and improve your game.",
    href: "https://chess.com",
    search: "chess",
    live: true,
  },
];

// ── Render ────────────────────────────────────────────────────────────────────

const ICONS = {
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
};

const ARROW_SVG =
  '<svg class="icon card-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg>';

function iconHtml(app) {
  if (app.favicon) {
    return `<span class="logo-tile"><img src="https://www.google.com/s2/favicons?domain=${app.favicon}&sz=64" alt="" loading="lazy" /></span>`;
  }
  return `<span class="logo-tile"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[app.icon] || ""}</svg></span>`;
}

function renderCards() {
  const grid = document.getElementById("grid");

  grid.innerHTML = apps
    .map((app, i) => {
      const delay = `style="animation-delay:${60 + i * 35}ms"`;
      if (app.live) {
        return `
        <a class="card" href="${app.href}" data-app-index="${i}" ${delay}>
          ${iconHtml(app)}
          ${ARROW_SVG}
          <div class="card-title">${app.title}</div>
          <div class="card-desc">${app.desc}</div>
        </a>`;
      }
      return `
      <div class="card inactive" data-app-index="${i}" ${delay}>
        ${iconHtml(app)}
        <div class="card-title">${app.title}</div>
        <div class="card-desc">${app.desc}</div>
        <span class="badge-soon">Coming soon</span>
      </div>`;
    })
    .join("");
}

renderCards();

// ── Click delegation ──────────────────────────────────────────────────────────
// Passes clicks to vault.js handleCardClick so credential-copy mode can
// intercept navigation when the toggle is on.

document.getElementById("grid").addEventListener("click", (e) => {
  const card = e.target.closest("[data-app-index]");
  if (!card) return;
  const idx = parseInt(card.dataset.appIndex, 10);
  handleCardClick(e, apps[idx]);
});
