# Practice app: implementation progress

Status of the work on [SPEC.md](SPEC.md), which is the source of truth. Update this file at the end of each session. Work happens on the `practice` branch.

## Status (by SPEC §9)

| Step | Scope | Status |
|---|---|---|
| 1 | Skeleton, `storage.js`, JSDoc types | **done** |
| 2 | Tags and exercise CRUD: library list, detail view, form, PDF attachments | next |
| 3 | Routines with fixed slots only, plus the player | not started |
| 4 | Practice log, writes from the player, history views | not started |
| 5 | Filter slots, session generation, review step (re-roll/swap) | not started |

## Files

- `index.html`: page shell from `../template.html`. Tab nav (`library`, `routines`, `history`, `tags`) and one `<section class="card view" id="view-<name>">` per view. Each section only holds an empty-state line so far.
- `script.js`: entry module. Shows the view named in the URL hash (default `library`), sets `aria-current` on the active tab, and calls `RENDER[view]()`. Add each new view's rendering to `RENDER`.
- `style.css`: app styles (tabs, `.empty`). Colors come only from `../theme.css`.
- `config.js`: constants (`STORE_KEY`, `SCHEMA_VERSION`, `ATTACHMENT_NAME` regex, `PDF_TYPE`). This is the "config module" of SPEC §10. Add new defaults here, not in a settings UI.
- `types.js`: JSDoc `@typedef`s for every shape in SPEC §4. It exports nothing. Import types with `/** @typedef {import('./types.js').Exercise} Exercise */`.
- `storage.js`: the app's only persistence layer. It uses top-level `await`, so importing it waits for the first load.
  - `doc` is `data.practice`, or `emptyDocument()` on first run. Mutate it in place, then call `persist()`. If the hub was offline on page load, `persist()` refuses to write and shows "hub offline".
  - `newId()` returns `crypto.randomUUID()`. `now()` returns an ISO UTC timestamp without milliseconds.
  - `attachmentName(exerciseId, n)` builds `practice-<id>-<n>.pdf`. `isPdf(file)` requires both the MIME type and the `.pdf` extension.
  - `uploadPdf(name, file)`, `pdfUrl(name)` and `deletePdf(name)` validate the name (and the file, for uploads) before any request and toggle `hubOffline`. They rethrow on failure. `pdfUrl` returns an object URL for an `<iframe>`; revoke it when done. `deletePdf` treats a 404 as success.
  - Write order is the caller's job (SPEC §3.4): upload files, then `persist()` when adding; `persist()`, then `deletePdf` when removing. When the user cancels a form, call `deletePdf(name).catch(() => {})` for files uploaded during the edit.

The applet is also listed in the hub launcher (`../index.html`, tint `rose`).

## Changes outside `practice/`

- `../base.js`: all hub requests go through the new `hubRequest(url, options)`. It throws if the hub can't be reached or answers with a non-2xx status, and the error's `.status` then holds the HTTP status. `load()`, `save()` and the four attachment helpers use it; their names and signatures are unchanged. `CLAUDE.md` and SPEC §3.3 were updated to match.

## Decisions and notes

- The current view lives in the URL hash, not in `localStorage`.
- Any failed attachment request shows "hub offline", even when the hub is reachable (e.g. a 404 when loading a missing PDF). This is accepted for now.
- An unknown `schemaVersion` in `data.practice` is not handled yet. This is accepted for now.
- `store()` in `base.js` merges `defaults` shallowly, so arrays missing from a stored document are filled from `emptyDocument()`.

## Testing without touching real data

The hub server (`127.0.0.1:8000`) serves the real `data/`. Just opening the page writes nothing, because nothing calls `persist()` yet. To test error paths, stub `window.fetch` inside the page (e.g. with Playwright's `browser_evaluate`) instead of saving. Deleting a non-existent `practice-<new uuid>-1.pdf` is a safe way to exercise the 404 path. Check every view in both themes and at phone width (375px), with no horizontal scroll.
