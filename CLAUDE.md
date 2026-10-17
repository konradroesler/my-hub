# applets

Static website of small personal tools and widgets. Plain HTML, CSS and JavaScript only: no frameworks, no build step, no npm.

This repo is public. Never put personal data, API keys or secrets in it.

## How the site is served

The site is served by a small Python server that lives in a separate repo (`~/repos/my-hub`). Don't add a server, backend code or data files here.

## Persistent data

All persistent data goes through the server's `/api/data` endpoint, which reads and writes a single JSON file. Use exactly these two helpers:

```js
async function load() {
  return (await fetch("/api/data")).json();
}

async function save(data) {
  await fetch("/api/data", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
}
```

Rules:

- `save()` replaces the whole file. Always `load()` first, change only your applet's part, then `save()` the full object. Never save a fresh object, or every other applet's data is wiped.
- Each applet keeps its data under its own top-level key, e.g. `data.todos`, `data.habits`.
- Don't use `localStorage`, IndexedDB or cookies for persistent data. They're fine only for throwaway UI state (an open tab, a collapsed panel).
- Handle a failed `fetch` gracefully (show a small "hub offline" message) instead of silently losing changes.
