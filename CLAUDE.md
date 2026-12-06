# my-hub

Private personal website: a small Python server plus a static site of small personal tools and widgets ("applets").

Never commit personal data, API keys or secrets.

## Layout

- `server.py`: Python standard-library server, bound to `127.0.0.1:8000`. Serves `site/` and handles `/api/data`.
- `data/data.json`: all persistent data, a single JSON object. Git-ignored; never commit or push it.
- `site/`: the website. Plain HTML, CSS and JavaScript only: no frameworks, no build step, no npm. No server, backend code or data files go in here.
  - `theme.css`: all colors, for both light and dark theme.
  - `base.css`, `base.js`: shared styles and helpers (including the theme toggle).
  - `template.html`: starting point for a new applet; copy it to `<name>/index.html`.
  - `<name>/`: one directory per applet, named after the applet.
- `tests/`: `test_server.py` (unittest) and `js/*.test.mjs` (node:test). Run with `python3 -m unittest discover -s tests` and `node --test 'tests/js/*.test.mjs'`; CI runs both. Add tests for new server behaviour and for pure logic modules.
- `docs/`: `practice-spec.md` (source of truth for the practice app's behaviour; update it with behaviour changes), `development.md` (throwaway hub, structure), `screenshots/` (used by the README).
- `flake.nix`: dev shell with python3 and node (`nix develop`, or direnv).

## Running

- Runs as a systemd user service: `systemctl --user restart my-hub` after changing `server.py`. Changes in `site/` need no restart.
- Reached from other devices only via Tailscale (`tailscale serve`). Never bind to anything other than `127.0.0.1` and never use `tailscale funnel`.
- `server.py` answers only `Host: 127.0.0.1:8000`, `localhost:8000` or a `*.ts.net` name (403 otherwise), rejects writes whose `Origin` is another site, and serves attachments with `Content-Security-Policy: sandbox`. Keep these checks; they stop other websites from reading or wiping the hub.

## Persistent data

Applets read and write `data.json` only through `/api/data`, using exactly these two helpers from `base.js`:

```js
async function load() {
  return (await hubRequest("/api/data")).json();
}

async function save(data) {
  await hubRequest("/api/data", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
}
```

`hubRequest(url, options)` wraps `fetch`. It throws if the hub can't be reached or answers with an error status; the error's `status` then holds the HTTP status (e.g. `404`). Prefer `store()` in `base.js`, which does load → change your key → save, queued, and shows "hub offline" on failure. Its save function returns a promise of `true` once written or `false` if not; await it when something must happen only after the data is saved.

Keep this API stable; every applet depends on it.

Rules:

- `POST /api/data` replaces the whole file. Always `load()` first, change only your applet's part, then `save()` the full object. Never save a fresh object, or every other applet's data is wiped.
- Each applet keeps its data under its own top-level key, e.g. `data.todos`, `data.habits`.
- Don't use `localStorage`, IndexedDB or cookies for persistent data. They're fine only for throwaway UI state (an open tab, a collapsed panel, the chosen theme).
- Handle a failed `fetch` gracefully (show a small "hub offline" message) instead of silently losing changes.

### Attachments

Files (images, PDFs, anything not JSON) go in `data/attachments/` (git-ignored, like `data.json`), through `/api/attachments`:

- `GET /api/attachments`: JSON array of all file names.
- `GET /api/attachments/<name>`: the file.
- `POST /api/attachments/<name>`: saves the raw request body as that file, replacing it if it exists.
- `DELETE /api/attachments/<name>`: removes the file (404 if missing).

Names are plain file names, URL-encoded: no `/` or `\`, no leading `.`. Letters, digits, spaces, dashes and dots are fine, e.g. `<text>-<number>.<extension>`. Invalid names get a 400.

Use the helpers in `base.js`, which throw on any failure (catch and show "hub offline"):

```js
await listAttachments();             // ["todo-1.png", ...]
await loadAttachment(name);          // Blob
await saveAttachment(name, file);    // file: Blob, File or string
await deleteAttachment(name);
```

Rules:

- The folder is shared by all applets, so prefix file names with your applet's name, e.g. `todoboard-3.png`.
- Keep any metadata about a file (title, order, which item it belongs to) in your applet's key in `data.json`, and refer to the file by name.

## Applet design

- Start from `template.html`, which links `theme.css`, `base.css` and `base.js`.
- Colors: take all colors from the CSS custom properties in `theme.css`. Don't hardcode colors in an applet; if a color is missing, add it to `theme.css`.
- Palette: soft pastel colors.
- Light and dark theme are both required. `theme.css` defines every color for both; dark applies via `<html data-theme="dark">`, which `base.js` sets from `prefers-color-scheme` until the user toggles it. Check each new applet in both themes.
- Layout: card-based and centered. Content sits in a single centered column with a max width; each tool or section is a card (padding, rounded corners, subtle shadow or border). It must also work at phone width without horizontal scrolling.
- Don't use text in the page to explain how it works. How to use the page should be clear from it's design.
