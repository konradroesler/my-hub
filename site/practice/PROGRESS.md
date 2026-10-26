# Practice app: implementation progress

Status of the work on [SPEC.md](SPEC.md), which is the source of truth. Update this file at the end of each session. Work happens on the `practice` branch.

## Status (by SPEC §9)

| Step | Scope | Status |
|---|---|---|
| 1 | Skeleton, `storage.js`, JSDoc types | **done** |
| 2 | Tags and exercise CRUD: library list, detail view, form, PDF attachments | **done** ("Practise this now" was added in step 3; PDFs later replaced by snippets) |
| 3 | Routines with fixed slots only, plus the player | **done** |
| 4 | Practice log, writes from the player, history views | **done** (the player's log writes were done in step 3) |
| 5 | Filter slots, session generation, review step (re-roll/swap), ad-hoc sessions (§6.3) | **done** |

All steps of SPEC §9 are implemented. Afterwards, the tagging scheme of SPEC §11 replaced the user-made tags, the exercise import of SPEC §12 was added, and an ABC snippet replaced the PDF attachments (see below). There are no open questions.

### Done after step 5: the fixed tagging scheme (SPEC §11)

- Tags are no longer stored or managed in the app: they come from `TAG_SCHEME` in `config.js` (skill area, material, level, instrument), with ids like `skill:time-rhythm`. The tags tab and view, inline tag creation in the exercise form, and the tag deletion rules are gone.
- `data.practice` is now `schemaVersion: 2` without `tags`. `storage.js` migrates version 1 on load (old tags → scheme tags of the same name, others dropped) and saves it.
- Chips are coloured by dimension. The exercise form picks tags grouped by dimension. The library filter and routine filter slots use a search-to-add filter editor: type part of a value or a dimension name ("level", "instrument"), pick a suggestion (Enter takes the first, arrow keys move through them), click a chip to switch + → ~ → −, × removes it.
- History: "time per skill area" uses the skill area tags.
- Tested against a throwaway server with a version 1 document (tone, technique, ear and a meta tag "book 1" in exercises and seven filter slots): migrated and saved, "book 1" dropped. Also the form picker, the library filter (search, Enter, arrow keys, switching, removing, the text search not resetting the tag search), a filter slot made by search (a filter with only "−" tags is rejected), the history chart; light and dark theme; 375px width without horizontal scroll.


### Done in step 3

- Routine list, routine editor (rename, description, duplicate, delete; add, reorder, remove fixed slots; per-slot duration override; total), session preview, player with pause/resume/stop, auto-advance and summary, "in progress" banner, "practise this now".
- Deleted exercises in sessions (SPEC §4.5, §7.6): played normally with `DELETED_EXERCISE` as the name (also under "up next" and in the summary), no focus points, tempo or PDFs, and a log entry is written.
- Tested against a throwaway server: routine editing, a full session with auto-advance and an unresolved (archived) slot, pause, reload (resumes paused), navigating away (pauses, banner), stop (player and banner), starting while another session is in progress, a deleted-exercise item, space key, `data.other` kept intact; light and dark theme; 375px width without horizontal scroll.

### Done in step 4

- History tab (SPEC §8.2): the session list (expand a session for its items, times, BPM and notes), time per skill tag (last 7 days / last 30 days / custom dates) as a bar chart, and the neglected list.
- Log entry editor (SPEC §8.3): note, BPM reached, duration, delete. Opened from a session in the history list and from the per-exercise history on the exercise page.
- Deleted exercises (SPEC §4.6, §8.2): their entries and items show `DELETED_EXERCISE`, count towards no skill tag (they're in the "without a skill tag" line), and can be edited and deleted. Recording them is the user's choice: an entry can always be deleted later.
- The session summary has "add notes / bpm", which opens the history with that session expanded.
- `fmtDuration` shows hours from 1 h on ("1:05:30"), and `parseDuration` accepts `h:mm:ss`.
- Tested against a throwaway server: editing (including validation), deleting a deleted exercise's entry, sums per period checked by hand (an exercise with two skill tags counts towards both), custom dates including a reversed range, "show all" in neglected (archived left out, never practised first), editing from the exercise page without losing the scroll position, the summary's notes button; light and dark theme; 375px width without horizontal scroll.

### Done in step 5

- Filter slots in the routine editor (SPEC §6.1): add with "+ add a tag filter slot" (the tag chip editor from `filter.js`, an optional label, at least one + or ~ tag), edit, fix to one of the candidates, reorder, remove, duration override. Each shows its candidate count, with a warning when there are none ("no matching exercises · skipped") or fewer than identical filter slots in the routine ("1 candidate for 2 identical slots"). The total is approximate (≈) when a filter slot has no override.
- Session generation (SPEC §6.2): fixed slots first, then filter slots in routine order, picked uniformly at random from unused candidates, else from all candidates except the neighbouring items, else unresolved.
- Review (SPEC §6.2): re-roll filter-derived items (disabled when there's no other choice), swap any item (also an unresolved one) for any exercise, edit planned durations, remove items, "generate again". Unresolved items are flagged and skipped.
- Ad-hoc sessions (SPEC §6.3): "build a session" on the routine list opens the builder: add, reorder, swap, durations, remove, "save as routine" (fixed slots), start.
- Unused PDFs (SPEC §3.4, the last open question, decided by the user): "delete unused PDFs…" under the library list (removed later, together with the PDFs).
- Tested against a throwaway server: the editor (invalid filter, labels, identical-filter warning, fix, edit), 700 generated sessions (no exercise twice in a row; filter slots prefer unused candidates), re-roll never repeating the current choice and keeping an edited duration, swap with search, an unresolved slot whose only candidate is its neighbour (flagged, then swapped), the ad-hoc builder (kept across navigation, saved as a routine with the edited duration as override, started with its name), starting a routine while a session is in progress, the cleanup (deletes only unreferenced `practice-…` files, not other applets' files or used PDFs), the tag deletion block for filters; light and dark theme; 375px width without horizontal scroll.

### Done after step 5: exercise import (SPEC §12)

- "import" next to "+ new exercise" opens a dialog to choose a `.json` file (the only input; no pasting). A preview lists every exercise as new, name exists (skipped unless opted in), or error, with its warnings; "import n exercises" adds them with one save. SPEC §10 was changed so this is in scope.
- The backdrop and navigation handling of the three modal dialogs is now shared in `modal.js`.
- Tested against a throwaway server: invalid JSON, wrong format and version, a file with every kind of error and warning, duplicates in the library and in the file, the opt-in for duplicates, the saved exercises' fields, a plain array as top level, choosing another file, cancel saving nothing, the other dialogs still closing on backdrop and navigation; light and dark theme; 375px width without horizontal scroll.

### Done after the import: snippets instead of PDFs (SPEC §4.3)

- Each exercise has one `snippet`: ABC notation stored as text in `data.json`, drawn as sheet music with abcjs in the exercise detail (with abcjs's warnings below it) and in the player, inside the main card below the focus points, centred. The form has a plain monospaced textarea for it; no preview.
- The PDF attachments are gone from the app: upload, viewer, the "delete unused PDFs…" cleanup and the attachment helpers in `storage.js`. The hub's `/api/attachments` and its `base.js` helpers are kept for later use.
- `schemaVersion: 3`. `storage.js` migrates step by step: 1 → 2 (tags), then 2 → 3 (drops `attachments` and `nextAttachmentNumber`, adds `snippet: ""`). Old PDF files are left in `data/attachments/`; the user's real data had none.
- The import (SPEC §12) accepts an optional `snippet` string; the library list shows ♪ for exercises with a snippet.
- abcjs 6.7.1 is vendored as `vendor/abcjs-basic-min.js` with its licenses, loaded by a deferred classic `<script>` in `index.html` (`window.ABCJS`). It draws in `currentColor`, so `.abc { color: var(--ink) }` makes the notes follow the theme without re-rendering. `selectTypes: false` keeps the notes from being clickable. Centring: abcjs lays music out on a 740-wide staff and centres the title over all of it, so `showSnippet` draws once, measures the music (`tune.engraver.staffgroups`), and draws again with `staffwidth` set to that width. It then gives the SVG a viewBox and removes the fixed height abcjs puts on the container, so CSS (`max-width: 100%; height: auto; margin: 0 auto`) centres it and scales it down on narrow screens.
- Tested against a throwaway server with a version 2 document (one exercise with a PDF attachment, `data.other` set): migrated and saved, `data.other` kept. Also the form (save, trimmed), the detail with valid and broken ABC (warnings listed), the fallback with `window.ABCJS` removed, the player and its summary, the import (snippet, and a non-string snippet as a warning), hard delete; light and dark theme (toggled live); 375px width without horizontal scroll, including the open form.

## Files

```
practice/
├── index.html       page shell and all static markup
├── style.css        app styles
├── SPEC.md          the specification
├── PROGRESS.md      this file
├── vendor/          abcjs (abcjs-basic-min.js) and its licenses; third-party, don't edit
└── js/              all JavaScript modules; js/script.js is the entry point
    ├── views/       one module per view (and its parts): library, exercise, exercise-history,
    │                routines, routine, review, player, history
    ├── dialogs/     the modal dialogs: modal (shared), exercise-form, log-entry, import
    ├── model/       data and logic, no UI: storage, session, types, config, tags
    ├── ui/          shared UI pieces: util, picker, snippet, filter
    └── tools/       the practice tools in the player (SPEC §13): audio, scheduler, tick-worker,
                     host, registry, metronome, drone
```

All modules are native ES modules under `js/`, grouped in the folders above (`js/script.js` stays at the top). They import each other with relative paths (`./name.js` in the same folder, `../model/storage.js` across folders). Put a new module in the folder that fits its role. Most render with HTML template strings (escape with `esc()`) plus event delegation on static containers in `index.html`.

- `index.html`: page shell. Tab nav, the "session in progress" banner (`#sessionBanner`), then one `<section class="view" id="view-<name>">` per view: `library`, `exercise` (detail), `routines`, `routine` (editor), `review` (session review and ad-hoc builder), `play` (player and summary), `history`. The three modal dialogs sit outside `<main>`: the exercise form `<dialog id="exDialog">`, the log entry editor `<dialog id="logDialog">` and the import `<dialog id="importDialog">`.
- Each view's cards are labelled with what they contain:
  - library: a "search" card (search, tags: the filter editor, archived toggle), then an "exercises <count>" card with the list and the "import" and "+ new exercise" buttons
  - exercise: the detail card (the snippet is in it, below the focus points), then "practice history"
  - play: the player card only (the snippet is in it, below the focus points)
  - routines: a "routines <count>" card with the list and the "build a session" and "+ new routine" buttons
  - routine: a card with name, description and actions, then an "exercises <count>" card with the slots, the total, "add an exercise" and "add a tag filter slot"
  - history: "sessions <count>", then "time per skill" (with the period switch), then "neglected"
- `js/script.js`: router. The URL hash picks the route: `#library`, `#exercise/<id>`, `#routines`, `#routine/<id>`, `#review/<routine-id>`, `#adhoc`, `#play/<session-id>`, `#history`. Each route names a view, the tab to highlight and a render function. A render function may return a `leave()` handler, which runs before the next route renders (used to pause the player). After each render the banner is updated. Views with an id in the route scroll to the top on every render. To add a view, add a section and a `ROUTES` entry. To re-render the current view in place, dispatch a `hashchange` event.
- `js/model/config.js`: constants. `STORE_KEY`, `SCHEMA_VERSION` (5); `TAG_SCHEME` (the tagging scheme: dimensions with id, name, chip tint and values; add values, don't rename them, since ids are derived from them); `DEFAULT_DURATION_SEC` (5 min, prefilled in the new-exercise form); `DELETED_EXERCISE` (placeholder text); `CHECKPOINT_SEC` (15 s, how often a running session is saved).
- `js/model/types.js`: JSDoc typedefs for SPEC §4. Import with `/** @typedef {import('../model/types.js').Exercise} Exercise */`.
- `js/model/storage.js`: the only persistence layer (top-level `await`).
  - `doc` and `persist()`. `await persist()` resolves to `true` once written and `false` if not.
  - `newId()`, `now(ms?)` (ISO timestamp of now, or of a `Date.now()` value), `emptyDocument()`.
  - `migrate()` on load: version 1 → 2 → 3 → 4 → 5, then saves.
- `js/ui/util.js`: `esc`, `fmtDuration` (330 → "5:30", 3930 → "1:05:30"), `parseDuration` ("5:30" → 330, "5" → 300, "1:05:30" → 3930, "" → null, else NaN), `fmtDate`, `fmtDateTime`, `fmtDayTime` ("Fri 14:57"), `startOfDay`, `daysBetween` (calendar days, local time), `byName`, `plural`, `list`, `isObject` (a plain object, not null or an array).
- `js/model/tags.js`: the tags of `TAG_SCHEME`: `TAGS` (all, in scheme order), `DIMENSIONS`, `tagById` (undefined for ids not in the scheme), `dimensionOf`, `tagClass` (the dimension's tint), `sortTags(ids)`, `tagChips(ids)`, `searchTags(query)` (every word in the value or dimension name), `findTag(text)` (a value, an id or "dimension: value", ignoring case; used by the import).
- `js/ui/filter.js`: TagFilter logic. `matchesFilter` (allOf/anyOf/noneOf), `emptyFilter`, `isEmptyFilter`, `isValidSlotFilter` (a routine slot's filter needs at least one allOf/anyOf tag; the library filter has no such rule), read-only chips of a filter's tags (`filterSummary`, e.g. "+tone −advanced"), and the filter editor: `filterEditor(f)` renders it, `bindFilterEditor(root, getFilter, onChange)` wires it once with delegated events (suggestions update while typing without re-rendering; after a change `onChange` re-renders and the search box gets the focus back). Used by the library filter and by routine filter slots.
- `js/views/library.js`: list view `renderLibrary()` = `renderFilter()` + `renderList()` (the text search and the archived toggle re-render only the list). Free-text search (`matchesSearch`: every word must appear in the name, description or a focus point; also used by the routine editor), the tag filter, a show-archived toggle; rows show tags, duration and ♪ if there is a snippet. Filter state is in memory only.
- `js/views/exercise.js`: detail view `renderExercise(id)`. It shows description, then focus points, the snippet, then duration, tempo and the default tools (`describeTools`); below that the history card. Also "practise this now", archive/unarchive and the deletion rules (SPEC §5.3).
- `js/ui/snippet.js`: `showSnippet(el, abc, {warnings?})` draws a snippet into `el` with `ABCJS.renderAbc`, centred and scaled to fit (see above); with `warnings` (the exercise detail) it lists abcjs's warnings as plain text. If abcjs is missing or throws, it shows the ABC text. Used by the exercise detail and the player.
- `js/model/session.js`: the session model, no UI.
  - Lookups `exerciseById`, `routineById`, `sessionById`, and `activeSession()` (the one `in_progress` session, if any).
  - Slots: `slotExercise(slot)` (a fixed slot's exercise if playable: exists and not archived), `candidates(filter)` (non-archived matches), `slotProblem(slot)` (why it can't be played, e.g. "archived", "no matching exercises"), `identicalFilters(routine, slot)`, `slotEstimate(slot)` (`{sec, approx}`; a filter slot without override uses its candidates' mean default), `routineDuration(routine)` (playable slots only) and `fmtEstimate` ("≈25:55").
  - Generation: `generateSession(routine)` builds a `planned` session (not stored yet) by SPEC §6.2. `choicesAt(session, i, filter, exclude)` is the rule for what a filter item may get; `assign(session, i, exercise | null, slot)` sets an item and its planned duration; `reroll(session, i, slot)`.
  - Ad hoc: `adHocSession(exercises)`, `addExercise(session, exercise)`, `nameAdHoc(session)` ("<exercise> · <date>" for one exercise, else "ad-hoc session · <date>").
  - `playable(session)` (all items but unresolved ones), `itemName(item)` (with the deleted placeholder).
  - `endItem(session, item, status, startedAt)` marks an item done/incomplete and writes its log entry if `actualDurationSec > 0`. `stopSession(session)` makes the active item incomplete and the session `stopped`. Neither persists; the caller does.
- `js/ui/picker.js`: `pickList(query, among?, mark?)`, the searchable exercise list (buttons with `data-pick`) used to add exercises, fix a slot and swap. Never offers archived exercises.
- `js/views/routines.js`: routine list `renderRoutines()`; "▶ start" opens the review, "build a session" the ad-hoc builder.
- `js/views/routine.js`: routine editor `renderRoutine(id)` and `newRoutine()`. Edits save immediately (no save button), like the tag view: name and description on `change`, slot durations on `change`, reorder (↑/↓), remove and add on click. Filter slots are edited in an inline panel (`panel`: the filter editor for a new or existing slot, or the candidate list to fix a slot); the panel works on a copy and saves on "add slot"/"apply". Any other slot change closes it.
- `js/views/review.js`: `renderReview(routineId)` generates a session and shows it for review; `renderAdHoc()` is the builder. Both edit the in-memory `planned` session; `edited` holds the items whose duration was changed by hand, which re-roll and swap keep. The routine's session is discarded when the view is left; the ad-hoc draft (`adhoc`) stays until it's started (exercises deleted or archived meanwhile are dropped from it).
- `js/views/player.js`: the player.
  - Practice tools: `renderPlayer()` creates a tool host (`tools/host.js`) once per player session. `renderItem()` (once per item start) calls `tools.load()` with the exercise's `tools` and moves the host's element into the `#plToolsSlot` placeholder, so re-rendering keeps it; `pause()`/`resume()` pass through; `teardown()` destroys it.
  - `startSession(session)` stores a planned session as `in_progress` (asking first, then stopping any other session in progress) and opens `#play/<id>` running. `renderPlayer(id)` shows an in-progress session (paused unless it was just started or resumed from the banner) or the summary of a finished one. `renderBanner(view)` is the "in progress" card with resume and stop.
  - State `P`: the current item's time is `elapsedMs` plus the time since `since` while running. `tick()` (every 250 ms) ends items whose time is up and carries any time past the end into the next item, so a throttled background tab doesn't lose time.
  - Saved: at start, when an item ends, on pause, on stop, every `CHECKPOINT_SEC` while running, and when the page is hidden. Leaving the view pauses (and so saves).
  - Display (SPEC §7.1): top row, name, countdown, the "tools" section, then `.plinfo` (description, focus points, snippet, suggested bpm), then pause/resume and stop (`.plcontrols`). Focus mode is the class `focusmode` on `#plMain`, which hides `.plinfo`; `renderItem()` sets it from `focusDefault()` at every item start, and the top row's "○ / ● focus" button (`data-act="focus"`) toggles it. `focusDefault()`/`setFocusDefault()` keep the setting in `localStorage` (`practice.focusMode`, display preference); the review's checkbox `#rvFocus` sets it.
  - Wake lock while a session is in progress, requested again when the page shows. Space toggles pause. The tabs are hidden while playing (`body.playing`).
- `js/dialogs/modal.js`: `closeOnBackdrop(dialog)`, shared by the three modal dialogs: a click on the backdrop (only when the press also started there) and navigation close it; Escape closes it natively.
- `js/dialogs/import.js`: the exercise import (SPEC §12), `openImport(done)`. `readImport` (the whole file, `JSON.parse`) and `checkExercise` (one exercise: errors skip it, warnings don't; `tools` is checked by `checkTools` from `tools/registry.js`) build the entries the preview shows; the submit adds the importable ones with one `persist()`.
- `js/dialogs/exercise-form.js`: the create/edit form `openForm(id | null)`, a modal `<dialog>` over the current view.
  - It closes on cancel, a click on the backdrop (only when the press also started on the backdrop, so a text selection dragged out of the card doesn't close it), Escape, or navigation (back button). All of these discard unsaved changes.
  - Every way of closing clears the form state `F` through the dialog's `close` event.
  - The "tools" row: a checkbox per tool of `TOOLS`, with the tool's own `formFields()` below it (hidden while unticked); on save each ticked tool's `readForm()` + `validate()` builds `tools`.
  - After a save it shows the exercise: it navigates to a new exercise, or re-renders the detail when an existing one was edited.
- `js/views/exercise-history.js`: per-exercise history (SPEC §8.2): a summary, a BPM-over-time SVG line chart with a hover crosshair and tooltip (`mountHistory()` draws it at the container width and redraws on resize), and the entry list. Each entry has an edit button (`[data-entry]`); `exercise.js` opens the editor and then re-renders only the history card.
- `js/dialogs/log-entry.js`: the log entry editor `openEntry(entry, onChange)`, a modal dialog like the exercise form (cancel, backdrop, Escape and navigation close it without saving). Saves or deletes the entry, persists, then calls `onChange` so the caller re-renders its part.
- `js/views/history.js`: the history view `renderHistory()`, and `showSession(id)` (opens it with that session expanded and scrolled into view). UI state (expanded sessions, page size, period, custom dates) is in memory only.
  - Sessions: newest first, 20 at a time ("show more"). Each is a `<details>`; its items are paired with their log entries by `sessionEntries()` (entries don't name their item, so they're matched in order by exercise; leftovers are listed at the end).
  - Time per skill: `periodRange()` gives the time range; bars are drawn with plain HTML (one series in `--chart-line`, value at the bar tip, 4px rounded end, hover tooltip per row). Every skill area tag is listed, also with 0:00.
  - Neglected: first 8, "show all".
- `js/tools/`: the practice tools (SPEC §13). Tool modules import only from `tools/` and `ui/util.js`, never from `model/`; the player passes them plain data. Interfaces in detail: TOOLS-PROGRESS.md.
  - `audio.js`: the one `AudioContext` (created lazily, resumed from a user gesture) and the master bus: tool channel → master gain → compressor as a limiter → speakers. `audioContext()`, `openChannel(gain)`, `closeChannel(g)` (fade, then disconnect), `ramp(param, value)` (every gain change), `releaseAudio()` (suspends once no channel is open), `loadSample(url)` (decoded, cached by URL).
  - `scheduler.js`: the lookahead beat clock `createScheduler(ac, onBeat, bpm)`; `tick-worker.js` is the Worker that ticks it every 25 ms.
  - `registry.js`: `TOOLS` in chip order, the typedefs `ToolDef`, `ToolContext`, `ToolInstance`, and the helpers for an exercise's default tools: `checkTools(raw)` (import validation) and `describeTools(tools)` ("metronome 3/bar"). Also imported by the exercise form, the import and the detail view.
  - `host.js`: `createToolHost()`: the chip row and the panels (name, the tool's controls, volume); per-tool volume in `localStorage`. The only module the player uses.
  - `metronome.js`: the metronome tool; synthesized clicks. Its only default setting is `beatsPerBar`.
  - `drone.js`: the drone tool; synthesized (detuned saws and a sine per note, a lowpass with a slow LFO), no samples. Its only default setting is `notes` (`["D3", "A3"]`). Note names: `parseNote()` and `noteName()` in the module; the tuning reference `A4` is a constant there (tools don't import `model/config.js`).
- `style.css`: all app styles. Colors come only from `../theme.css`.

The applet is listed in the hub launcher (`../index.html`, tint `rose`).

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
- `CLAUDE.md` and SPEC §3.3 (now §3.2) were updated to match these changes.

## Decisions (not fixed by SPEC; revisit if wanted)

- Seconds above 59 are accepted in the duration input (0 min 90 s = 1:30). Only the total matters.
- The edit form uses the same modal as the create form. Reloading or closing the page with unsaved changes asks first (`beforeunload`).
- An exercise deletion that is blocked while the exercise is already archived shows an inline message. An exercise deletion that is blocked otherwise asks, with `confirm()`, whether to archive instead.

Step 3:

- **Log entries are written by the player already** (SPEC §4.6, §7.5), although §9 lists "writes from the player" under step 4. Otherwise sessions practised now, while the app is already usable, would have no log once step 4 exists.
- **Planned sessions are not stored.** The review generates the session in memory; it is stored (as `in_progress`) only when started, which is the first save point in SPEC §7.5. Leaving the review leaves nothing behind (the ad-hoc builder's draft is kept in memory while the page stays open).
- Unresolved slots are flagged in the review ("archived · skipped", "exercise not found · skipped", "no matching exercises · skipped", "no other candidate · skipped").
- **Unresolved items stay in the stored session** with status `unresolved` and are skipped by the player. Progress ("2 / 3"), the remaining time, and the summary count only the played items.
- **One session in progress at a time.** Starting another asks, then stops the old one (its active item becomes incomplete, with a log entry if it has time).
- **Reload and leaving the player.** A session opened by reload or by navigating to it again opens paused; leaving the player view pauses it. The "in progress" banner above every other view offers resume and stop. The tabs are hidden while the player shows a session in progress, so pause and stop are the only controls (SPEC §7); the back button still works and pauses.
- **Extra save points** beyond the list in SPEC §7.5: every `CHECKPOINT_SEC` (15 s) while running and when the page is hidden. A save on `pagehide` doesn't get through before a reload (it needs a load and a save request), so without the periodic save a reload would lose the whole current item. Now it loses at most 15 s. No `localStorage` is used.
- Stop's confirm dialog: the time spent in it doesn't count. A paused session can still be stopped.
- The routine total and the routine list's duration count only playable slots (archived exercises are skipped when played). SPEC §6.1 only says "override, or else the exercise default".
- Routine names can't be empty (renaming to empty restores the old name with a message). A new routine is created as "new routine" and opens with the name selected. Duplicates are named "<name> (copy)" and get new slot ids. Names need not be unique.
- Slot duration override: one `m:ss` text field per slot (also plain minutes, "5"), empty = the exercise's default (shown as placeholder). Archived exercises can't be added to a routine.
- **"Practise this now"** (decided by the user): it generates a single-exercise session that behaves like any other: it is stored, can be resumed, and its log entry references it. So `LogEntry.sessionId` is never null; SPEC §4.6 and `types.js` were changed from `string | null` to `string`. It starts the player directly, without the review.
- Session names: "<routine name> · <date>"; "practise this now" uses "<exercise name> · <date>". The date is formatted in the browser's locale when the session is created.
- The summary (shown after completion and after stop) lists each played item with its time and status; "done" returns to the routine, else to the exercise of a single-exercise session, else to the routine list.
- No sound at item transitions (audio tools are out of scope, SPEC §10).

Step 4:

- **Times in the history come from the log entries**, so edited durations count: a session's total is the sum of its entries. The session's items keep the time the player recorded (the session is a snapshot), and the expanded session shows each item's entry time where it has one. Editing an entry's duration doesn't change the item.
- **Periods are rolling and include today**: "last 7 days" and "last 30 days" rather than calendar week and month (a calendar week would be nearly empty on a Monday). Custom: two dates, both inclusive, in local time. The period is chosen by when an entry started.
- Time per skill area uses each exercise's **current** tags. All skill area tags are shown, sorted by time, including those with no time (that shows what's being skipped). Time without any skill tag (untagged or deleted exercises) is one hint line under the bars, not a bar. The summary line shows the period's total; the bars can add up to more, since an exercise with several skill tags counts towards each.
- Sessions in the list are titled by their stored name (routine or exercise name plus the creation date), with weekday and start time, status counts ("2 done · 1 incomplete · 1 not played"), and a badge for stopped or in-progress sessions. Unresolved items aren't listed. An item gets "+ note / bpm" (or "edit") only if it has a log entry, i.e. it was played for more than 0 s.
- Neglected: "today", "yesterday", "n days ago" in calendar days; never practised ones ("never", in the error colour) first, then the longest ago; ties by name. Archived exercises are left out (SPEC §8.2).
- The log entry editor takes the duration as one `m:ss` (or `h:mm:ss`) field like the routine slots, not the exercise form's minutes and seconds fields. BPM reached doesn't change the exercise's `suggestedBpm`, which stays manual (SPEC §4.3).
- The summary's "add notes / bpm" button only appears if the session has log entries.

Step 5:

- **Uniform random pick** (decided by the user): the practice log isn't used for generation. SPEC §6.2 was changed accordingly ("The input is a Routine").
- **The relaxed rule excludes both neighbours**, not only the item before (SPEC §6.2 changed). Otherwise a re-roll in the middle, or a filter slot followed by a fixed slot, could put the same exercise twice in a row, which the rule is clearly meant to prevent.
- ~~Unused PDFs are deleted only by hand~~: obsolete since snippets replaced the PDFs.
- "Identical filters" means the same tags in each of allOf/anyOf/noneOf, in any order; labels don't matter. The candidate-count warning compares the candidates with the number of such slots in the routine.
- Fix slot keeps the slot's id and duration override and drops its filter and label.
- Filter slot labels are optional; without one the slot shows as "random exercise". In the review, a filter-derived item shows the exercise with the slot's label (or "from") and filter chips below it.
- Review: swap offers any non-archived exercise, not just the filter's candidates (SPEC: "a specific exercise"), and also fills unresolved items. Re-roll and swap reset the planned duration to the slot's rule unless it was edited in the review. An empty duration resets it too. "↻ generate again" regenerates everything and drops the changes. Items keep the slot order; reordering is only offered in the ad-hoc builder.
- Ad-hoc builder: reached from "build a session" on the routine list (`#adhoc`). Adding is only possible here, not in a routine's review (SPEC §6.2 lists only re-roll, swap, durations and remove). "Save as routine" asks for a name (`prompt()`), makes fixed slots in the session's order (a duration that differs from the exercise's default becomes an override) and leaves the draft as it is, still ad hoc (`routineId` stays null when started).

Tagging scheme:

- **Tag ids are readable strings** ("skill:tone"), derived from the scheme, instead of UUIDs: tags aren't stored entities any more, and readable ids keep `data.json` understandable. Adding values is safe; renaming one changes its id, and exercises lose it (unknown ids are ignored and dropped when the exercise is saved).
- **Migration by name only**: an old tag becomes the scheme tag with the same name, ignoring case; anything else is dropped (the user's real data had one test tag). A filter slot left without + or ~ tags shows "filter needs a + or ~ tag · skipped" (candidates of such a filter are none).
- **One colour per dimension** (skill area sage, material lavender, level peach, instrument sky) instead of per tag, so a chip's dimension is visible at a glance. Within a dimension, values keep the order of the scheme (beginner → advanced; "general" first among instruments).
- **Instruments**: general, flute, clarinet, saxophone, trumpet, trombone, violin, cello, piano, guitar, bass, drums, voice.
- **Search-based filter editor in routine filter slots too**, not only in the library (the user asked for the library): the same ~30 tags would otherwise clutter the slot panel, and both edit the same kind of filter. The exercise form keeps visible chips grouped by dimension, since there every tag is a choice to make.
- Suggestions: at most 14 (a whole dimension fits), with "n more · keep typing" beyond that. A tag added by search starts as "must have"; clicking it switches + → ~ → − and back to +; × removes it. In a slot panel, the filter's tags come first and the optional label after them, since the tags are what the slot needs.
- The old route `#tags` falls back to the library.

Snippets:

- **Snippets replace PDFs** (decided by the user): one ABC snippet per exercise, typed as text, no preview or interactive editor. The attachment API stays in the hub but this app no longer uses it.
- **abcjs is vendored**, not loaded from a CDN, so the hub works without internet access and loads nothing from third parties. It's the basic build (rendering only, no audio).
- **Warnings only in the detail view**: they help fix a snippet after saving; the player stays clean.
- **The snippet is not searched** by the library's free-text search: ABC text would make matches confusing.
- **The snippet is inside the main card** (decided by the user), in the detail and the player, below the focus points, so the focus points stay first (SPEC §7.1). The music is centred, with its title over it.

Exercise import:

- **A file is the only input** (decided by the user): no text box to paste into, and the file must be plain valid JSON.
- **Strict content**: the top level may be just the array, and `format` and `version` are optional. But a missing name or an invalid duration is an error (the exercise isn't imported), and unknown tags, invalid tempo values and unknown fields are warnings shown in the preview (the value is left out), so mistakes like a misnamed `focus` field are visible instead of silently lost.
- **A missing duration is a warning, not an error**: the default of new exercises (5:00) is used, as the form prefills it.
- **Duplicates by name** (ignoring case), against the library and earlier entries of the same input, are skipped unless "also import exercises whose name already exists" is ticked. Existing exercises are never changed (no update by name), since names aren't unique ids.
- A number for `duration` means seconds and must be whole; a string is parsed like the duration fields of the app ("5" is 5 minutes).
- After importing, the library shows "imported n exercises" until the next navigation.

## Open questions (flag to the user, don't invent)

None.

## Testing without touching real data

The hub server on `127.0.0.1:8000` serves the real `data/`. Run a throwaway copy instead (the port is the `PORT` constant, so patch it):

```sh
S=<scratch dir>; mkdir -p $S/hubdata
sed 's/^PORT = 8000/PORT = 8001/' server.py > $S/test-server.py
HUB_SITE=$PWD/site HUB_DATA=$S/hubdata python3 -I $S/test-server.py
```

Then open `http://127.0.0.1:8001/practice/`. Notes:

- The browser caches CSS and JS modules, so a plain reload may run old code. After editing, `fetch(url, {cache: 'reload'})` each changed file, then reload.
- Seed data with `load()`/`save()` from the page console, then reload. Navigating to the same URL with a different hash does not reload, so `doc` stays stale.
- Stub `window.confirm` to test the deletion dialogs. To test the import, create a `new File([json], 'x.json', {type: 'application/json'})` and set it on `#impFile` via `DataTransfer`.
- To test the snippet fallback, set `window.ABCJS = undefined` and re-render.
- Stub `window.fetch` to simulate failures.
- Check every view in both themes and at phone width (375px), with no horizontal scroll, including the open form dialog.

### Done: one suggested BPM (SPEC §4.3)

- Exercises have `suggestedBpm: number | null` instead of `tempo: {startBpm, targetBpm, currentBpm}`. The form has one "suggested bpm" field; the detail view and the player show "suggested bpm <n>".
- `schemaVersion: 4`. `storage.js` migrates 3 → 4 by taking the lowest of the old values (conservative: the start tempo, never the target).
- The import (SPEC §12) takes `"bpm": 60` instead of a `tempo` object; an old `tempo` field is reported as an unknown field.

### Done: player layout and focus mode (SPEC §7.1)

- The tools are a "tools" section below the countdown (chips left-aligned like the other sections); pause/resume and stop moved to the bottom of the card, further apart. "Up next", the "paused" indicator and the "space pause / resume" hint are gone (space still pauses and resumes). The focus points are 1rem in the player and the detail view.
- Focus mode (decided by the user): only the tools section shows; the top row, name, countdown and buttons stay. The setting "start every exercise in focus mode" is a checkbox in the review, kept in `localStorage` like the tool volumes (a display preference, not session data), so it needs no schema change and also covers "practise this now".
- Tested on the real data without writing it (an in-progress session opened paused): both themes, 380px width without horizontal scroll, the toggle, the review checkbox (the player then opens in focus mode).
