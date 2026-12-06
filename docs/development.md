# Development

## Dev shell and tests

```sh
nix develop            # or direnv: python3 and node on PATH
python3 -m unittest discover -s tests       # server: host/origin checks, data and attachment API
node --test 'tests/js/*.test.mjs'           # practice app: pure logic modules
```

CI runs both on every push (`.github/workflows/ci.yml`).

## A throwaway hub

The service on `127.0.0.1:8000` serves the real `data/`. To try changes without touching it, run a second server on another port with its own data directory:

```sh
mkdir -p /tmp/hubdata
HUB_PORT=8001 HUB_DATA=/tmp/hubdata python3 server.py
```

Then open `http://127.0.0.1:8001/`. `HUB_SITE` points it at another `site/` directory if needed.

- The browser caches CSS and JS modules, so a plain reload may run old code. After editing, `fetch(url, {cache: 'reload'})` each changed file, then reload.
- Seed data with `load()`/`save()` from the page console, then reload.
- Stub `window.fetch` to simulate the hub being offline.
- Check every view in both themes and at phone width (375px), with no horizontal scroll, including open dialogs.

## Practice app structure

```
site/practice/
├── index.html       page shell: tab nav, one <section> per view, the modal dialogs
├── style.css
├── vendor/          abcjs (sheet music rendering), vendored with its licenses
└── js/
    ├── script.js    hash router: #library, #exercise/<id>, #routines, #routine/<id>,
    │                #review/<id>, #adhoc, #play/<id>, #history
    ├── model/       data and logic, no UI: storage (load, schema migrations, save),
    │                session (generation from routines, log writes), tags, config, types
    ├── views/       one module per view: library, exercise, routines, routine, review,
    │                player, history
    ├── dialogs/     exercise form, log entry editor, JSON import
    ├── ui/          shared pieces: tag filter editor, exercise picker, ABC snippet, formatting
    └── tools/       player tools on the Web Audio API: a lookahead beat scheduler driven
                     by a Worker, metronome, drone
```

The behaviour is specified in [practice-spec.md](practice-spec.md).
