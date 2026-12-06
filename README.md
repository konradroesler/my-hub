# my-hub

[![CI](https://github.com/konradroesler/my-hub/actions/workflows/ci.yml/badge.svg)](https://github.com/konradroesler/my-hub/actions/workflows/ci.yml)

A self-hosted personal hub: a collection of small web tools ("applets") that I use every day from my laptop and phone. It is one dependency-free Python server and a static site of plain HTML, CSS and JavaScript, with no framework, no build step and no npm. It runs on my NixOS laptop and is only reachable from my own devices through Tailscale.

<p>
  <img src="docs/screenshots/exercise.png" width="49%" alt="Practice app: an exercise with tags, focus points, sheet music snippet and a BPM chart (dark theme)">
  <img src="docs/screenshots/library.png" width="49%" alt="Practice app: the exercise library with tag chips (light theme)">
</p>

## Applets

| | |
|---|---|
| **Practice** | A music practice planner and player. An exercise library with a fixed tagging scheme, routines built from fixed exercises or tag filters ("any technique exercise that isn't advanced"), sessions generated from those routines with re-roll and swap, a timed player with a metronome and drone, sheet music snippets in ABC notation, and a practice log with BPM progress and time-per-skill history. About 3,400 lines of vanilla JS in ES modules. |
| **Tonstufen** | Ear-training drills: random scale-degree sequences in the modes of major, harmonic and melodic minor, played back at a set tempo. |
| **Todo Board** | A to-do list with notes and keyboard shortcuts. |
| **Scratchpad** | A blank page for quick notes (not saved). |

<p>
  <img src="docs/screenshots/index.png" width="38%" alt="The hub's applet list">
  <img src="docs/screenshots/todoboard.png" width="38%" alt="Todo board (dark theme)">
  <img src="docs/screenshots/phone.png" width="18%" alt="Practice routines at phone width">
</p>

## Design decisions

**No dependencies, no build.** The server uses only the Python standard library; the frontend is native ES modules loaded directly by the browser. The one third-party library, [abcjs](https://abcjs.net) for sheet music, is vendored so the app works offline. There is nothing to install and nothing to break on upgrade.

**One JSON document as the database.** All applets share `data/data.json` through `GET`/`POST /api/data`, each under its own top-level key. Writes are atomic (write to a temp file, then `os.replace`). A small `store()` helper in `site/base.js` does load → change my key → save, queues saves so they never overtake each other, and shows "hub offline" instead of silently dropping a change when the laptop is asleep. Binary files go through a separate `/api/attachments` endpoint.

**Private by construction.** The server binds to `127.0.0.1` only; [`tailscale serve`](https://tailscale.com/kb/1312/serve) puts it on my tailnet with HTTPS, and nothing is exposed to the internet. Because a localhost server is still reachable from any website open in my browser, `server.py` also defends against that:

- **DNS rebinding:** requests are answered only for `Host: 127.0.0.1:8000`, `localhost:8000` or a `*.ts.net` name; anything else gets a 403.
- **Cross-site writes:** a `POST` or `DELETE` whose `Origin` is another site is rejected, so a malicious page can't overwrite the data with a form or `fetch`.
- **Uploaded files:** attachments are served with `Content-Security-Policy: sandbox` and `nosniff`, so an uploaded HTML or SVG file can't run scripts as the hub. Attachment names are restricted to plain file names (no path traversal), and hidden paths like `/.git` are never served.

**Specified before built.** The practice app was built against a written specification, [`docs/practice-spec.md`](docs/practice-spec.md): data model, generation rules for sessions, edge cases like deleted or archived exercises in a running session, and versioned schema migrations (now at version 5) that upgrade stored data on load.

**Accurate timing in the browser.** The metronome uses a lookahead scheduler: a Web Worker ticks every 25 ms (Worker timers aren't throttled in background tabs), and each tick schedules the next 120 ms of beats at exact `AudioContext` times. Tempo changes take effect on the next beat with no gap or double beat, and after a stall missed beats are skipped rather than played late.

## Tests

```sh
python3 -m unittest discover -s tests       # server: host and origin checks, data and attachment API
node --test 'tests/js/*.test.mjs'           # practice app: tags, filters, formatting, beat scheduler
```

Both run in [CI](.github/workflows/ci.yml) on every push. `nix develop` gives a shell with Python and Node. See [docs/development.md](docs/development.md) for running a throwaway hub with its own data.

## Layout

```
server.py          the server: static files + /api/data + /api/attachments
site/              the website (served as-is)
  base.js, base.css, theme.css   shared helpers, styles, light/dark palette
  template.html                  starting point for a new applet
  <applet>/                      one directory per applet
tests/             server tests (unittest) and JS tests (node:test)
docs/              practice app spec, development notes, screenshots
data/              data.json and attachments/ (git-ignored)
```

## Running it yourself

```sh
python3 server.py          # http://localhost:8000
```

`HUB_PORT`, `HUB_DATA` and `HUB_SITE` override the port, data directory and site directory.

On my machine it runs as a systemd user service declared in my NixOS configuration:

```nix
systemd.user.services.my-hub = {
  description = "Personal hub web server";
  wantedBy = [ "default.target" ];
  serviceConfig = {
    ExecStart = "${pkgs.python3}/bin/python3 %h/repos/my-hub/server.py";
    WorkingDirectory = "%h/repos/my-hub";
    Restart = "on-failure";
  };
};
```

To reach it from a phone, enable MagicDNS and HTTPS certificates in the Tailscale admin console and run `sudo tailscale serve --bg 8000`. The hub is then at `https://<machine>.<tailnet>.ts.net` for devices on the tailnet only. Use `serve`, never `funnel`, which would make it public.

Changes under `site/` show up on the next page load; after changing `server.py`, run `systemctl --user restart my-hub`.

## License

[MIT](LICENSE). abcjs is MIT-licensed; its license is in `site/practice/vendor/`.
