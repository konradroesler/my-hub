# Practice app: implementation progress

Status of the work on [SPEC.md](SPEC.md), which is the source of truth. Update this file at the end of each session. Work happens on the `practice` branch.

## Status (by SPEC §9)

| Step | Scope | Status |
|---|---|---|
| 1 | Skeleton, `storage.js`, JSDoc types | **done** |
| 2 | Tags and exercise CRUD: library list, detail view, form, PDF attachments | **done**, except "Practise this now" (needs the player, step 3) |
| 3 | Routines with fixed slots only, plus the player | next |
| 4 | Practice log, writes from the player, history views | not started (the per-exercise history from §8.2 already exists, see below) |
| 5 | Filter slots, session generation, review step (re-roll/swap) | not started |

### To do in step 3

- **"Practise this now"** (SPEC §5.1) on the exercise detail: build an ad-hoc single-item session and start the player. Add the button in `exercise.js` once the player exists.
- **Deleted exercises in sessions** (SPEC §4.5, §5.3, §7.6): sessions don't block hard-deleting an exercise. Wherever a session item whose exercise no longer exists is shown, show `DELETED_EXERCISE` from `config.js` ("This exercise has been deleted.") instead of the exercise. The player **plays such an item normally**: the countdown runs for its planned duration, with the placeholder in place of the name (also under "up next") and without focus points, tempo or PDFs. It is not skipped like an unresolved item.

### To do in step 4

- **Log entries for deleted exercises** (SPEC §4.6, §8.2): an item whose exercise was deleted still gets a log entry when it ends with time > 0. The entry keeps the dangling `exerciseId`, and the user can delete it in the log view. The history views show such entries with `DELETED_EXERCISE`, and their time counts towards no skill tag. The user's reasoning: recording is the safe default, since an entry can always be deleted later.

## Files

```
practice/
├── index.html       page shell and all static markup
├── style.css        app styles
├── SPEC.md          the specification
├── PROGRESS.md      this file
└── js/              all JavaScript modules; js/script.js is the entry point
```

All modules are native ES modules in `js/`. They import each other with `./name.js` and share one level, so keep new modules there and don't nest folders. Most render with HTML template strings (escape with `esc()`) plus event delegation on static containers in `index.html`.

- `index.html`: page shell. Tab nav, then one `<section class="view" id="view-<name>">` per view: `library`, `exercise` (detail), `routines`, `history`, `tags`. `routines` and `history` are still placeholders that show counts. The exercise form sits outside `<main>` in `<dialog id="exDialog">`.
- Each view's cards are labelled with what they contain:
  - library: a "search" card (search, tag filter, archived toggle), then an "exercises <count>" card with the list and the "+ new exercise" button
  - tags: a "new tag" card, then a "tags <count>" card
  - history: "sessions"
- `js/script.js`: router. The URL hash picks the route: `#library`, `#exercise/<id>`, `#routines`, `#history`, `#tags`. Each route names a view, the tab to highlight and a render function. A render function may return a `leave()` handler, which runs before the next route renders (used to revoke PDF object URLs). To add a view, add a section and a `ROUTES` entry. To re-render the current view in place, dispatch a `hashchange` event.
- `js/config.js`: constants. `STORE_KEY`, `SCHEMA_VERSION`, `ATTACHMENT_NAME`, `PDF_TYPE`; `TAG_COLORS` (tint names); `DEFAULT_DURATION_SEC` (5 min, prefilled in the new-exercise form); `DELETED_EXERCISE` (placeholder text).
- `js/types.js`: JSDoc typedefs for SPEC §4. Import with `/** @typedef {import('./types.js').Exercise} Exercise */`.
- `js/storage.js`: the only persistence layer (top-level `await`).
  - `doc` and `persist()`. `await persist()` resolves to `true` once written and `false` if not.
  - `newId()`, `now()`, `emptyDocument()`.
  - `attachmentName()`, `isPdf()`, `uploadPdf()`, `pdfUrl()` (object URL), `deletePdf()` (a 404 counts as success).
  - Failed attachment calls show "hub offline". Only a successful `persist()` hides the notice again.
- `js/util.js`: `esc`, `fmtDuration` (330 → "5:30"), `fmtDate`, `byName`, `plural`, `list`.
- `js/tags.js`: `tagById`, `tagByName` (case-insensitive), `sortedTags` (skill tags first), `tagClass`, `tagChips`, and `createTag` (validates; not persisted). Also the tag management view `renderTags()`: create, rename, cycle colour, change kind, delete, with usage counts per tag (exercises and routines). Errors from adding a tag show in the "new tag" card; errors from renaming or deleting show in the list card.
- `js/filter.js`: TagFilter logic. `matchesFilter` (allOf/anyOf/noneOf), `emptyFilter`, `isEmptyFilter`, `pruneFilter`, and a chip editor (`filterChips`, `cycleTag`): each click cycles a tag through off → must have → any of → must not have. **Reuse it for routine filter slots in step 5.** Remember that a slot filter needs at least one allOf/anyOf tag; the library filter has no such rule.
- `js/library.js`: list view `renderLibrary()`. Free-text search (every word must appear in the name, description or a focus point), the tag filter, a show-archived toggle; rows show tags, duration and a PDF count. Filter state is in memory only.
- `js/exercise.js`: detail view `renderExercise(id)`. It shows description, then focus points, then duration and tempo, the embedded PDFs, and the history. Also archive/unarchive, the deletion rules (SPEC §5.3), and `exerciseById`.
- `js/exercise-form.js`: the create/edit form `openForm(id | null)`, a modal `<dialog>` over the current view.
  - It closes on cancel, a click on the backdrop (only when the press also started on the backdrop, so a text selection dragged out of the card doesn't close it), Escape, or navigation (back button). All of these discard unsaved changes.
  - Every way of closing runs `cleanup()` through the dialog's `close` event.
  - After a save it shows the exercise: it navigates to a new exercise, or re-renders the detail when an existing one was edited.
- `js/exercise-history.js`: per-exercise history (SPEC §8.2): a summary, a BPM-over-time SVG line chart with a hover crosshair and tooltip (`mountHistory()` draws it at the container width and redraws on resize), and the entry list. It reads `doc.log`, so it shows "not practised yet" until the player writes log entries. Step 4 can reuse it.
- `style.css`: all app styles. Colors come only from `../theme.css`.

The applet is listed in the hub launcher (`../index.html`, tint `rose`).

### How the form handles PDFs (SPEC §3.2, §3.4)

- A new exercise gets its id when the form opens. PDFs upload as soon as they're picked, named with `nextAttachmentNumber++` on the draft.
- Removing a PDF in the form only marks it. Its file is deleted after `await persist()` returns `true`, when the form is saved.
- Closing the form without saving, or closing the page, deletes the PDFs uploaded during this edit (best effort). The counter isn't saved then, so the next edit may use the same `n` again, which SPEC §3.2 allows. An upload that finishes after the form was closed deletes its own file.
- A hard delete of an exercise saves first, then deletes its files.

## Changes outside `practice/`

- `../base.js`:
  - All hub requests go through `hubRequest()`, which throws on network errors and non-2xx statuses, with `err.status` set.
  - `store()`'s save/persist function now returns a promise of `true`/`false`. Existing applets ignore it.
- `../theme.css`: new tokens, each for light and dark:
  - `--rose-ink`: error text
  - `--sky`, `--butter`: tag tints
  - `--chart-line`: chart line, validated with the dataviz skill's palette checker in both themes
  - `--backdrop`: the translucent modal backdrop
- `../base.css`: `.sky` and `.butter` tint classes.
- `CLAUDE.md` and SPEC §3.3 were updated to match these changes.

## Decisions (not fixed by SPEC; revisit if wanted)

- `Tag.color` stores a tint *name* from `TAG_COLORS` (e.g. `"sage"`), not a CSS colour, so tags follow the light/dark theme. Unknown values show as a neutral chip.
- Removing a deleted tag from exercises updates their `updatedAt`. Renaming a tag touches only the tag.
- Seconds above 59 are accepted in the duration input (0 min 90 s = 1:30). Only the total matters.
- An attachment label cleared to empty falls back to the file name.
- The edit form uses the same modal as the create form. Reloading or closing the page with unsaved changes asks first (`beforeunload`).
- A tag deletion that is blocked by a routine filter, and an exercise deletion that is blocked while the exercise is already archived, show an inline message. An exercise deletion that is blocked otherwise asks, with `confirm()`, whether to archive instead.

## Open questions (flag to the user, don't invent)


- If saving `data.json` fails after PDFs were removed in the form, the files are kept, as they should be. A later successful save then orphans them, which SPEC §3.4 tolerates. Nothing cleans up orphaned files yet.

## Testing without touching real data

The hub server on `127.0.0.1:8000` serves the real `data/`. Run a throwaway copy instead (the port is hard-coded, so patch it):

```sh
S=<scratch dir>; mkdir -p $S/hubdata
sed 's/8000), Handler/8001), Handler/' server.py > $S/test-server.py
HUB_SITE=$PWD/site HUB_DATA=$S/hubdata python3 -I $S/test-server.py
```

Then open `http://127.0.0.1:8001/practice/`. Notes:

- Seed data with `load()`/`save()` from the page console, then reload. Navigating to the same URL with a different hash does not reload, so `doc` stays stale.
- Stub `window.confirm` to test the deletion dialogs. Create PDFs with `new File(['%PDF-1.4\n%%EOF'], 'x.pdf', {type: 'application/pdf'})` and set them on `#fFile` via `DataTransfer`.
- Stub `window.fetch` to simulate failures.
- Check every view in both themes and at phone width (375px), with no horizontal scroll, including the open form dialog.
