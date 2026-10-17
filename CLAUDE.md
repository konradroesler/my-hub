# my-hub

Server and data store for a private personal website. The website itself lives in `~/repos/applets`; this repo only serves it and stores its data.

## Layout

- `server.py`: Python standard-library server, bound to `127.0.0.1:8000`. Serves `~/repos/applets` and handles `/api/data`.
- `data/data.json`: all persistent data, a single JSON object. Git-ignored; never commit or push it.

## Writing data

The frontend reads and writes `data.json` only through `/api/data`, using exactly these helpers:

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

`POST /api/data` replaces the whole file, so callers must `load()`, modify their own top-level key, then `save()` the full object. Keep this API stable; the applets repo depends on it.

## Running

- Runs as a systemd user service: `systemctl --user restart my-hub` after changing `server.py`.
- Reached from other devices only via Tailscale (`tailscale serve`). Never bind to anything other than `127.0.0.1` and never use `tailscale funnel`.
