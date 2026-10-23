# Practice app: implementation progress

Status of the work on [SPEC.md](SPEC.md), which is the source of truth. Update this file at the end of each session. Work happens on the `practice` branch.

## Status (by SPEC §9)

| Step | Scope | Status |
|---|---|---|
| 1 | Skeleton, `storage.js`, JSDoc types | **done** |
| 2 | Tags and exercise CRUD: library list, detail view, form, PDF attachments | **done** ("Practise this now" was added in step 3) |
| 3 | Routines with fixed slots only, plus the player | **done** |
| 4 | Practice log, writes from the player, history views | **done** (the player's log writes were done in step 3) |
| 5 | Filter slots, session generation, review step (re-roll/swap), ad-hoc sessions (§6.3) | next. Fixed-slot generation, a read-only review and single-exercise ad-hoc sessions exist |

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

### To do in step 5

- Filter slots in the routine editor (reuse `filter.js`; a slot filter needs at least one allOf/anyOf tag), candidate counts and warnings, "fix slot", the ≈ estimate for filter slots (SPEC §6.1). `routineDuration()` and `slotProblem()` in `session.js` treat filter slots as unplayable until then.
- Filter-slot resolution in `generateSession()` (SPEC §6.2 steps 2–4). It currently resolves fixed slots only.
- Make the review (`review.js`) editable: re-roll, swap, durations, remove (SPEC §6.2). Once it is random, the generated session must be kept while the review is open (now it's regenerated on every render, which is fine only because fixed slots are deterministic).
- The ad-hoc session builder (SPEC §6.3): pick exercises without a routine, optionally save them as a routine of fixed slots. `adHocSession(exercises)` in `session.js` already builds the session from any list; it can share the exercise picking with "swap" in the review. (Added to step 5 by the user.)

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

- `index.html`: page shell. Tab nav, the "session in progress" banner (`#sessionBanner`), then one `<section class="view" id="view-<name>">` per view: `library`, `exercise` (detail), `routines`, `routine` (editor), `review` (session preview), `play` (player and summary), `history`, `tags`. The two modal dialogs sit outside `<main>`: the exercise form `<dialog id="exDialog">` and the log entry editor `<dialog id="logDialog">`.
- Each view's cards are labelled with what they contain:
  - library: a "search" card (search, tag filter, archived toggle), then an "exercises <count>" card with the list and the "+ new exercise" button
  - routines: a "routines <count>" card with the list and the "+ new routine" button
  - routine: a card with name, description and actions, then an "exercises <count>" card with the slots, the total and "add an exercise"
  - tags: a "new tag" card, then a "tags <count>" card
  - history: "sessions <count>", then "time per skill" (with the period switch), then "neglected"
- `js/script.js`: router. The URL hash picks the route: `#library`, `#exercise/<id>`, `#routines`, `#routine/<id>`, `#review/<routine-id>`, `#play/<session-id>`, `#history`, `#tags`. Each route names a view, the tab to highlight and a render function. A render function may return a `leave()` handler, which runs before the next route renders (used to revoke PDF object URLs and to pause the player). After each render the banner is updated. Views with an id in the route scroll to the top on every render. To add a view, add a section and a `ROUTES` entry. To re-render the current view in place, dispatch a `hashchange` event.
- `js/config.js`: constants. `STORE_KEY`, `SCHEMA_VERSION`, `ATTACHMENT_NAME`, `PDF_TYPE`; `TAG_COLORS` (tint names); `DEFAULT_DURATION_SEC` (5 min, prefilled in the new-exercise form); `DELETED_EXERCISE` (placeholder text); `CHECKPOINT_SEC` (15 s, how often a running session is saved).
- `js/types.js`: JSDoc typedefs for SPEC §4. Import with `/** @typedef {import('./types.js').Exercise} Exercise */`.
- `js/storage.js`: the only persistence layer (top-level `await`).
  - `doc` and `persist()`. `await persist()` resolves to `true` once written and `false` if not.
  - `newId()`, `now(ms?)` (ISO timestamp of now, or of a `Date.now()` value), `emptyDocument()`.
  - `attachmentName()`, `isPdf()`, `uploadPdf()`, `pdfUrl()` (object URL), `deletePdf()` (a 404 counts as success).
  - Failed attachment calls show "hub offline". Only a successful `persist()` hides the notice again.
- `js/util.js`: `esc`, `fmtDuration` (330 → "5:30", 3930 → "1:05:30"), `parseDuration` ("5:30" → 330, "5" → 300, "1:05:30" → 3930, "" → null, else NaN), `fmtDate`, `fmtDateTime`, `fmtDayTime` ("Fri 14:57"), `startOfDay`, `daysBetween` (calendar days, local time), `byName`, `plural`, `list`.
- `js/tags.js`: `tagById`, `tagByName` (case-insensitive), `sortedTags` (skill tags first), `tagClass`, `tagChips`, and `createTag` (validates; not persisted). Also the tag management view `renderTags()`: create, rename, cycle colour, change kind, delete, with usage counts per tag (exercises and routines). Errors from adding a tag show in the "new tag" card; errors from renaming or deleting show in the list card.
- `js/filter.js`: TagFilter logic. `matchesFilter` (allOf/anyOf/noneOf), `emptyFilter`, `isEmptyFilter`, `pruneFilter`, and a chip editor (`filterChips`, `cycleTag`): each click cycles a tag through off → must have → any of → must not have. **Reuse it for routine filter slots in step 5.** Remember that a slot filter needs at least one allOf/anyOf tag; the library filter has no such rule.
- `js/library.js`: list view `renderLibrary()`. Free-text search (`matchesSearch`: every word must appear in the name, description or a focus point; also used by the routine editor), the tag filter, a show-archived toggle; rows show tags, duration and a PDF count. Filter state is in memory only.
- `js/exercise.js`: detail view `renderExercise(id)`. It shows description, then focus points, then duration and tempo, the embedded PDFs, and the history. Also "practise this now", archive/unarchive and the deletion rules (SPEC §5.3).
- `js/pdfs.js`: `showPdfs(el, attachments)` fills `el` with embedded PDF viewers and returns a function that revokes their object URLs. Used by the exercise detail and the player.
- `js/session.js`: the session model, no UI.
  - Lookups `exerciseById`, `routineById`, `sessionById`, and `activeSession()` (the one `in_progress` session, if any).
  - Slots: `slotExercise(slot)` (the exercise if playable: exists and not archived), `slotProblem(slot)` (why not, e.g. "archived"), `slotDuration(slot)`, `routineDuration(routine)` (playable slots only).
  - Sessions: `generateSession(routine)` and `adHocSession(exercises)` build a `planned` session that is not stored yet. `playable(session)` (all items but unresolved ones), `itemName(item)` (with the deleted placeholder).
  - `endItem(session, item, status, startedAt)` marks an item done/incomplete and writes its log entry if `actualDurationSec > 0`. `stopSession(session)` makes the active item incomplete and the session `stopped`. Neither persists; the caller does.
- `js/routines.js`: routine list `renderRoutines()`; "▶ start" opens the preview.
- `js/routine.js`: routine editor `renderRoutine(id)` and `newRoutine()`. Edits save immediately (no save button), like the tag view: name and description on `change`, slot durations on `change`, reorder (↑/↓), remove and add on click. Adding picks from non-archived exercises with the library search.
- `js/review.js`: session preview `renderReview(routineId)`. Generates the session, lists its items with unresolved ones flagged, and starts it. Read-only for now.
- `js/player.js`: the player.
  - `startSession(session)` stores a planned session as `in_progress` (asking first, then stopping any other session in progress) and opens `#play/<id>` running. `renderPlayer(id)` shows an in-progress session (paused unless it was just started or resumed from the banner) or the summary of a finished one. `renderBanner(view)` is the "in progress" card with resume and stop.
  - State `P`: the current item's time is `elapsedMs` plus the time since `since` while running. `tick()` (every 250 ms) ends items whose time is up and carries any time past the end into the next item, so a throttled background tab doesn't lose time.
  - Saved: at start, when an item ends, on pause, on stop, every `CHECKPOINT_SEC` while running, and when the page is hidden. Leaving the view pauses (and so saves).
  - Wake lock while a session is in progress, requested again when the page shows. Space toggles pause. The tabs are hidden while playing (`body.playing`).
- `js/exercise-form.js`: the create/edit form `openForm(id | null)`, a modal `<dialog>` over the current view.
  - It closes on cancel, a click on the backdrop (only when the press also started on the backdrop, so a text selection dragged out of the card doesn't close it), Escape, or navigation (back button). All of these discard unsaved changes.
  - Every way of closing runs `cleanup()` through the dialog's `close` event.
  - After a save it shows the exercise: it navigates to a new exercise, or re-renders the detail when an existing one was edited.
- `js/exercise-history.js`: per-exercise history (SPEC §8.2): a summary, a BPM-over-time SVG line chart with a hover crosshair and tooltip (`mountHistory()` draws it at the container width and redraws on resize), and the entry list. Each entry has an edit button (`[data-entry]`); `exercise.js` opens the editor and then re-renders only the history card.
- `js/log-entry.js`: the log entry editor `openEntry(entry, onChange)`, a modal dialog like the exercise form (cancel, backdrop, Escape and navigation close it without saving). Saves or deletes the entry, persists, then calls `onChange` so the caller re-renders its part.
- `js/history.js`: the history view `renderHistory()`, and `showSession(id)` (opens it with that session expanded and scrolled into view). UI state (expanded sessions, page size, period, custom dates) is in memory only.
  - Sessions: newest first, 20 at a time ("show more"). Each is a `<details>`; its items are paired with their log entries by `sessionEntries()` (entries don't name their item, so they're matched in order by exercise; leftovers are listed at the end).
  - Time per skill: `periodRange()` gives the time range; bars are drawn with plain HTML (one series in `--chart-line`, value at the bar tip, 4px rounded end, hover tooltip per row). Every skill tag is listed, also with 0:00.
  - Neglected: first 8, "show all".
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

Step 3:

- **Log entries are written by the player already** (SPEC §4.6, §7.5), although §9 lists "writes from the player" under step 4. Otherwise sessions practised now, while the app is already usable, would have no log once step 4 exists.
- **Planned sessions are not stored.** The preview generates the session in memory; it is stored (as `in_progress`) only when started, which is the first save point in SPEC §7.5. Leaving the preview leaves nothing behind.
- **Step 3's review is read-only**: it shows the generated session with unresolved slots flagged ("archived · skipped", "exercise not found · skipped") and starts it. Editing it is step 5.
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
- Time per skill tag uses each exercise's **current** tags. All skill tags are shown, sorted by time, including those with no time (that shows what's being skipped). Time without any skill tag (untagged or deleted exercises) is one hint line under the bars, not a bar. The summary line shows the period's total; the bars can add up to more, since an exercise with several skill tags counts towards each.
- Sessions in the list are titled by their stored name (routine or exercise name plus the creation date), with weekday and start time, status counts ("2 done · 1 incomplete · 1 not played"), and a badge for stopped or in-progress sessions. Unresolved items aren't listed. An item gets "+ note / bpm" (or "edit") only if it has a log entry, i.e. it was played for more than 0 s.
- Neglected: "today", "yesterday", "n days ago" in calendar days; never practised ones ("never", in the error colour) first, then the longest ago; ties by name. Archived exercises are left out (SPEC §8.2).
- The log entry editor takes the duration as one `m:ss` (or `h:mm:ss`) field like the routine slots, not the exercise form's minutes and seconds fields. BPM reached doesn't change the exercise's `currentBpm`, which stays manual (SPEC §4.3).
- The summary's "add notes / bpm" button only appears if the session has log entries.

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
