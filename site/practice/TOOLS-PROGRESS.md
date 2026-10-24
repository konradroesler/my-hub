# Practice tools: implementation progress

Work log for [TODO.md](TODO.md). Newest step last. File descriptions are in PROGRESS.md → Files.

## Status

| Step | Scope | Status |
|---|---|---|
| 1 | Restructure js/ | done |
| 2 | Audio core, tools host and metronome | not started |
| 3 | Tool defaults per exercise | not started |
| 4 | Drone | not started |
| 5 | Playback for transcription | not started |
| 6 | Chord progression player | not started |

## Step 1: restructure js/

- **Built:** no behaviour change. Modules moved with `git mv` into the layout from TODO.md:
  - `js/script.js` (unchanged place; `index.html` still loads `js/script.js`)
  - `js/views/`: library, exercise, exercise-history, routines, routine, review, player, history
  - `js/dialogs/`: modal, exercise-form, log-entry, import
  - `js/model/`: storage, session, types, config, tags
  - `js/ui/`: util, picker, snippet, filter
- **Interfaces:** unchanged. Imports are relative: `./x.js` within a folder, `../model/x.js` across. JSDoc types: `import('../model/types.js').Exercise` (from `script.js`: `./model/types.js`).
- **Data:** none.
- **Decisions:**
  - Kept the planned layout as is. `ui/picker.js` imports `matchesSearch` from `views/library.js` (a ui → views import); left alone since the step is purely mechanical. Move `matchesSearch` to `ui/` or `model/` if it gets in the way.
  - `js/tools/` not created yet (step 2).
  - Fixed stale facts in PROGRESS.md while updating Files: `SCHEMA_VERSION` is 4 (said 3), migrate runs 1 → 4, and the test-server recipe now patches `PORT = 8000` (server.py has a `PORT` constant now).
- **Tested:** on the throwaway server (port 8001) with seeded data: library (search), exercise detail (snippet, history chart), new/edit form, import dialog (preview), log entry editor, routines, routine editor, review, ad-hoc builder, player running (snippet, `body.playing`), pause, leave → banner → resume, stop → summary, history. Data saved as expected. Console: no errors (only the favicon 404). Dark theme at 375 px: no horizontal scroll.
- **Not done / known issues:** auto-advance and a completed (not stopped) summary weren't clicked through; no code in them changed besides import paths, which all resolve (checked with a script).

## Open questions

None.
