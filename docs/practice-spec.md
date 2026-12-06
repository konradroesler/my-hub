# Music Practice App — Specification

This document specifies a music practice app with two parts:

1. **Exercise library.** A collection of practice exercises, organised by tags.
2. **Practice routine planner and player.** You build routines from exercises, generate concrete sessions from them, and play those sessions with a timer.

It is the implementation contract for the app. Where it says **MUST**, the behaviour is required. **SHOULD** marks a strong default that may be revisited. Anything this document does not decide is listed under *Open questions*. Don't silently invent answers to those; flag them instead.

The app has a single user, and there are no accounts.

---

## 1. Tech stack

- **Frontend:** vanilla HTML, CSS and JavaScript. There is **no build step**: no bundler, no transpiler, no framework, no npm dependencies in the browser code. Use native ES modules (`<script type="module">`). The one third-party library is abcjs (below).
- **Types:** document data shapes with JSDoc `@typedef` comments, not TypeScript files.
- **Sheet music:** [abcjs](https://abcjs.net) (MIT) draws snippets (§4.3) as SVG. It is vendored as a single file, `vendor/abcjs-basic-min.js`, next to its license, and loaded with a classic `<script>` tag, which defines `window.ABCJS`. It is never loaded from a CDN, so the app works without internet access. To update it, replace that file with the same file from a newer release.
- **Server:** a small local HTTP server. It serves the static frontend and exposes a minimal storage API (§3.2). It runs on `localhost` only.
- **Browser features** that may be relied on: `crypto.randomUUID()` (available because `localhost` is a secure context), `fetch`, `File` (for the import, §12), the Screen Wake Lock API (optional; degrade gracefully), and the Web Audio API and Web Workers (for the practice tools, §13).

---

## 2. Glossary

| Term | Meaning |
|---|---|
| **Exercise** | A single practice item: what to play, how long, and what to focus on. |
| **Tag** | A label attached to exercises: one value of one dimension of the fixed tagging scheme (§11), e.g. *skill area: tone* or *instrument: flute*. |
| **Routine** | A reusable plan: an ordered list of *slots*. |
| **Slot** | One position in a routine. It holds either a fixed exercise or a tag filter, plus an optional duration. |
| **Template** | Informal name for a routine whose slots are all filters. It is not a separate type. |
| **Session** | A concrete, resolved list of exercises that is actually practised. It is generated from a routine, or built ad hoc. |
| **Log entry** | A record of one exercise actually practised, with the time spent and optional notes. |
| **Snippet** | A short piece of music belonging to one exercise, written in ABC notation and shown as sheet music. |

---

## 3. Storage

Storage is provided by the hub's existing server (`server.py`, Python standard library). The app does not ship its own server; it is an applet in `site/practice/` and uses the hub's shared storage API as-is.

### 3.1 Layout on disk

```
data/
├── data.json                       # shared by all hub applets
└── attachments/                    # shared by all hub applets; not used by this app
```

- **`data.json`** is one JSON object shared by every applet in the hub. Each applet owns one top-level key. This app's whole document (§4.1) lives under **`data.practice`**. The app MUST NOT read or write any other key. Everything the app stores, snippets included, is in this document.
- **`attachments/`** holds files of other applets. This app stores no files. (Versions 1 and 2 kept PDF attachments there as `practice-<exercise-id>-<n>.pdf`; such files are left in place and nothing refers to them any more, §4.1.)

### 3.2 Server storage API

The server is the only component that touches the disk. Browser code MUST NOT call `fetch` on these endpoints directly; it uses the shared helpers in `site/base.js` (loaded by every applet via `template.html`). A small `storage.js` module in the app MAY wrap these helpers (e.g. to read and write `data.practice`), but MUST NOT add other ways of storing data. `localStorage` is allowed only for throwaway UI state, not for app data.

| Method & path | Body | Behaviour |
|---|---|---|
| `GET /api/data` | — | Returns the whole shared `data.json`. If the file doesn't exist yet, returns `{}`. |
| `POST /api/data` | JSON | Replaces the **whole** shared `data.json`. Must be valid JSON, otherwise `400`. The write is atomic (temporary file, then rename). |

The hub also has `/api/attachments` endpoints and helpers for files (see the hub's `CLAUDE.md`). This app doesn't use them; they stay in the hub for other applets and later use.

Client helpers (`base.js`):

```js
const data = await load();          // whole data.json; {} if empty
await save(data);                   // POST /api/data, replaces the whole file
const [S, persist] = await store('practice', defaults);
                                    // S = data.practice (or defaults); persist() does
                                    // load → set data.practice = S → save, queued;
                                    // await persist() → true once written, false if not
```

`load()` and `save()` throw on any failure (network error or non-2xx status). For a non-2xx status, the error's `status` property holds the HTTP status, e.g. `404`.

Client rules:
- **Never save a fresh object.** `POST /api/data` replaces the whole shared file, so always `load()` first, change only `data.practice`, then `save()` the full object. `store()` does this for you and is the preferred way.
- **Empty document.** `data.practice` is missing on first run (and `GET /api/data` may return `{}`). The app MUST then start from the empty document of §4.1.
- **Offline:** if a request fails, show the hub's "hub offline" notice (`hubOffline(true)` in `base.js`) instead of silently losing changes. `store()` does this automatically.
- **Concurrency:** single user, last write wins. No locking beyond the server's atomic writes.

---

## 4. Data model

The shapes below are written as JSDoc-style types in TypeScript notation for readability. `?` means optional, and `| null` means the field is present but may be null.

### 4.1 Document root (`data.practice` in `data.json`)

```ts
type DataDocument = {
  schemaVersion: 5;
  exercises: Exercise[];
  routines: Routine[];
  sessions: Session[];
  log: LogEntry[];
};
```

An empty document has `schemaVersion: 5` and empty arrays.

Older documents are migrated on load, one version after the other, and saved.

**Version 1** also had `tags: Tag[]`, user-made tags with UUIDs. On load, a version 1 document is migrated and saved: each old tag id in exercises and routine filters is replaced by the id of the scheme tag (§11) with the same name, ignoring case, and dropped if there is none; `tags` is removed. A filter slot left without an `allOf`/`anyOf` tag can't be played until it is edited (§6.1).

**Version 2** (and 1) gave each exercise PDF attachments (`attachments: {fileName, label}[]` and a counter `nextAttachmentNumber`) instead of a snippet. On load, both fields are removed and each exercise gets `snippet: ""`. The PDF files are not deleted and not converted; they stay in `attachments/` (§3.1).

**Version 3** (and older) gave each exercise `tempo: {startBpm, targetBpm, currentBpm} | null` instead of `suggestedBpm`. On load, `suggestedBpm` becomes the lowest of the three values that are set, or `null` if none is, and `tempo` is removed.

**Version 4** (and older) had no `tools` in exercises. On load, every exercise gets `tools: {}`.

**Conventions:**
- **IDs:** every entity has an `id`, which is a UUID v4 string from `crypto.randomUUID()`. IDs never change and are never reused. Tags are the exception (§4.2).
- **Timestamps:** ISO 8601 strings in UTC, e.g. `"2026-10-20T14:57:00Z"`.
- **Durations:** integers in **seconds**.
- **Tempo:** integers in BPM.

### 4.2 Tag

Tags are **not stored**. They are fixed by the tagging scheme (§11), which the app defines as constants (`TAG_SCHEME` in `config.js`). There is no way to create, rename or delete tags in the app.

```ts
type Tag = {
  id: string;              // "<dimension>:<value as a slug>", e.g. "skill:time-rhythm", "instrument:flute"
  name: string;            // the value, e.g. "time/rhythm"
  dimension: "skill" | "material" | "level" | "instrument";
};
```

- Exercises and routine filters reference tags **by id**. An id never changes, so a value of the scheme may be added but not renamed.
- An id that isn't in the scheme is ignored wherever tags are shown or matched, and dropped when the exercise is next saved.
- Tags are listed in scheme order: by dimension (skill area first), then as listed in §11. Routine filters MAY use tags of any dimension.

### 4.3 Exercise

```ts
type Exercise = {
  id: string;
  name: string;
  description: string;            // free text: what to play and how
  focusOn: string[];              // short bullet points shown large during practice; ideally 1–5
  tagIds: string[];               // references Tag.id; any number per dimension; may be empty
  snippet: string;                // ABC notation; "" for none
  defaultDurationSec: number;     // > 0; used when a routine slot doesn't override it
  suggestedBpm: number | null;    // a conservative practice tempo; null where BPM is not meaningful
  archived: boolean;              // archived exercises are hidden by default and never randomly selected
  tools: {[toolId: string]: object}; // practice tools opened at item start, with their default settings; {} for none
  createdAt: string;
  updatedAt: string;
};

```

**Snippet.** A short piece of music to play, e.g. a lick, a pattern or a few bars of a study, written in [ABC notation](https://abcnotation.com/wiki/abc:standard:v2.1) and stored as text in `data.json`. It may be a complete tune with header fields (`X:`, `T:`, `M:`, `L:`, `K:`) or just a line of notes. It is drawn as sheet music with abcjs (§1) wherever it is shown (§5.1, §7.1):
- The music is drawn in the theme's text colour, in both light and dark theme. It is centred in its card, with its title (`T:`) centred over the music itself, and scales down to the width of the card, so it never scrolls sideways.
- It is part of the exercise's main card, below the focus-on points, under the label "snippet"; never a separate card.
- Notes are not interactive: clicking them does nothing.
- If abcjs isn't available or throws, the ABC text is shown instead, with the hint "couldn't draw this snippet".

**Tools.** The practice tools (§13) that open in the player when the exercise's item starts, keyed by tool id (`"metronome"`, `"drone"`). A key present means "open at item start"; its value holds the tool's default settings, only the fields that differ from the tool's own defaults, so `{}` is valid. The settings of each tool are listed in its section of §13. Example: `{"metronome": {"beatsPerBar": 3}, "drone": {"notes": ["D3", "A3"]}}`. The metronome's tempo is never stored here: it is always `suggestedBpm`. A tool id the app doesn't know is ignored and dropped when the exercise is next saved.

### 4.4 Routine and Slot

```ts
type Routine = {
  id: string;
  name: string;
  description: string;
  slots: Slot[];                  // ordered; may be empty while editing
  createdAt: string;
  updatedAt: string;
};

type Slot = FixedSlot | FilterSlot;

type FixedSlot = {
  id: string;
  kind: "fixed";
  exerciseId: string;
  durationSec: number | null;     // null → use exercise.defaultDurationSec
};

type FilterSlot = {
  id: string;
  kind: "filter";
  filter: TagFilter;
  durationSec: number | null;     // null → use the selected exercise's defaultDurationSec
  label?: string;                 // optional display name, e.g. "Tone warm-up"
};

type TagFilter = {
  allOf: string[];                // exercise must have every tag
  anyOf: string[];                // exercise must have at least one (ignored if empty)
  noneOf: string[];               // exercise must have none
};                                // at least one of allOf/anyOf MUST be non-empty
```

**Unified model.** There are not three kinds of routine:
- A plain list of exercises is a routine with only fixed slots.
- A template is a routine with only filter slots.
- Mixed routines are allowed and expected, e.g. a fixed warm-up followed by random technique slots.
- Duplicate filters are allowed and meaningful. Three `tone` slots means three different tone exercises (see §6.2).
- Converting a filter slot into a fixed slot is how you assign exercises to a template by hand. The UI MUST support this per slot.
- Each exercise has a single duration. There are no repetitions (no "3 × 2 min").

### 4.5 Session

```ts
type Session = {
  id: string;
  routineId: string | null;       // null for ad-hoc sessions
  name: string;                   // defaults to routine name + date
  status: "planned" | "in_progress" | "completed" | "stopped";
  items: SessionItem[];
  createdAt: string;
  startedAt: string | null;
  endedAt: string | null;
};

type SessionItem = {
  id: string;
  slotId: string | null;          // slot it was resolved from, if any
  exerciseId: string | null;      // null only if the slot could not be resolved (see §6.2)
  plannedDurationSec: number;
  actualDurationSec: number;      // practised time, excluding pauses; 0 until played
  status: "pending" | "active" | "done" | "incomplete" | "unresolved";
};
```

- An item is `done` when its countdown reaches 0. It is `incomplete` when the session is stopped while the item is active.
- A session is a **snapshot**. Later edits to the routine MUST NOT change existing sessions.
- An item's `exerciseId` may refer to an exercise that was hard-deleted after the session was created (§5.3). Wherever such an item is shown, show the placeholder "This exercise has been deleted." instead of the exercise. Such an item is still played (§7.6).

### 4.6 LogEntry

```ts
type LogEntry = {
  id: string;
  exerciseId: string;
  sessionId: string;              // the session it was practised in ("practise this now" creates one too, §5.1)
  startedAt: string;
  durationSec: number;            // actual time spent, > 0
  bpmReached: number | null;      // can only be added afterwards, in the log view
  note: string;                   // can only be added afterwards, in the log view; may be empty
};
```

A log entry MUST be written whenever an item ends with `actualDurationSec > 0`, whether it ended as `done` or as `incomplete`. This includes items whose exercise was deleted (§4.5, §7.6). Their entry keeps the now dangling `exerciseId`, and it can be deleted by hand in the log view (§8.3).

---

## 5. Exercise library

### 5.1 Features
- **List view.** Show name, tags (as chips coloured by dimension), default duration, and whether the exercise has a snippet. Archived exercises are hidden unless a toggle is on.
- **Filter and search.** Free-text search over name, description, and focusOn. A tag filter uses the same `allOf/anyOf/noneOf` semantics as routine slots. Tags are added to the filter by searching (by value or dimension name), not picked from a list of all tags, so they don't clutter the page; the filter shows only the tags it uses. Routine filter slots (§6.1) use the same editor.
- **Detail view.** Show all fields, the snippet drawn as sheet music (§4.3) in the main card, the suggested BPM, the default tools with their non-default settings (e.g. "tools metronome 3/bar"), and a per-exercise practice history (§8). Below the snippet, the detail view lists what abcjs couldn't read in it (abcjs's warnings, as plain text), so mistakes can be found and fixed in the form.
- **Create and edit form.** Fields:
  - name (required)
  - description
  - focusOn (an editable list)
  - tags (multi-select from the scheme, grouped by dimension; several per dimension)
  - default duration (required; input as minutes and seconds)
  - suggested BPM (optional)
  - snippet (a plain, monospaced `<textarea>` for ABC text). There is no preview and no interactive editor; the result is seen in the detail view after saving.
  - tools: one checkbox per practice tool (§13), meaning "open by default". A ticked tool shows its default settings below it (the metronome: beats per bar; the drone: its notes as text, e.g. "D3 A3"). Unticking hides them; they are not saved.

  The form (create and edit) is a modal dialog over the current page, which is dimmed behind a translucent backdrop. Cancel, a click outside the dialog, or Escape closes it and discards unsaved changes; the backdrop makes leaving the form a deliberate action. Saving writes `data.json` once (§3.2).
- **Practise this now.** Generates an ad-hoc session with just this exercise and starts the player with it. From then on it behaves like any other session: it is stored, can be resumed, and its log entry references it.
- **Archive / unarchive.**

### 5.2 Validation
- `name` must be non-empty.
- `defaultDurationSec` must be greater than 0.
- `suggestedBpm` must be a positive integer or null.
- `focusOn` entries are trimmed, and empty entries are dropped.
- `tools` holds only known tools, each with settings that are valid for that tool (§13); settings equal to the tool's defaults are left out.
- `snippet` is trimmed; empty means no snippet. It is not validated: abcjs draws what it can read, and the detail view shows its warnings (§5.1).

### 5.3 Deletion rules
- **Exercise.** Hard deletion is allowed only if no routine slot and no log entry references it. Otherwise the UI MUST offer **archive** instead and list the referencing routines. Sessions don't block deletion; their items keep the id and show a placeholder (§4.5).

### 5.4 Tags
There is no tag management screen: the tags are fixed by the tagging scheme (§11).

---

## 6. Routine planner

### 6.1 Editing
- Create, rename, duplicate, and delete routines. Deleting a routine does not delete its past sessions; they keep `routineId` as a dangling reference.
- Add a slot as either fixed (pick an exercise) or filter (build a TagFilter). Slots can be reordered and removed.
- Each slot has an optional duration override.
- The editor shows the **estimated total duration**:
  - Fixed slots use their override, or else the exercise default.
  - Filter slots use their override, or else the mean `defaultDurationSec` of the matching candidates, shown as approximate.
- Each filter slot shows a **candidate count** (non-archived matching exercises). If the count is 0, or lower than the number of identical filters in the routine, it shows a warning.
- **Fix slot:** converts a filter slot into a fixed slot by choosing from its candidates.

### 6.2 Generating a session from a routine

The input is a Routine. The output is a Session with status `planned`.

1. **Resolve fixed slots first, in order.**
   - If the exercise exists and is not archived, create an item with it.
   - Otherwise, create an item with `exerciseId: null` and `status: "unresolved"`.
2. **Resolve filter slots, in routine order.**
   - Candidates are non-archived exercises that match the filter **and** are not already used in this session. "Already used" includes the fixed slots from step 1.
   - If no candidates remain, relax the rule: allow exercises already in the session, but still never the items directly before or after this one, so that the same exercise never comes twice in a row.
   - If there are still no candidates, create an `unresolved` item.
   - Otherwise, pick at random, with every candidate equally likely.
3. **Planned duration.** `plannedDurationSec = slot.durationSec ?? exercise.defaultDurationSec`.
4. **Ordering.** Items keep the routine's slot order. Resolution order only affects which exercises get chosen.

**Review before starting.** Before the session starts, the UI MUST show the generated session. This is the only point at which the session's contents can be changed. The user can:
- **Re-roll** any filter-derived item. This picks a different candidate under the same rules and excludes the current choice.
- **Swap** any item for a specific exercise.
- Edit planned durations.
- Remove items.

Unresolved items MUST be visibly flagged. Starting the session skips them.

Above the start button is the checkbox "start every exercise in focus mode" (§7.1). It is not part of the session.

### 6.3 Ad-hoc sessions
A user can build a session directly by picking exercises, without a routine. They can optionally save it as a new routine made of fixed slots.

---

## 7. Practice player

The player runs a session item by item. **Once a session has started, the only interactions with the session are pausing/resuming and stopping.** There is no skipping, going back, extending time, rating, or entering notes during a session. Notes and BPM can be added to the log afterwards (§8.3). The practice tools (§13) can be used freely alongside; they don't change the session.

### 7.1 Display during an item
In this order, top to bottom:
- **Top row:** a progress indicator (e.g. "3 / 6"), the focus mode toggle (§7.2) and a session time remaining estimate, all in small plain text. There is no "paused" indicator; the dimmed countdown and the resume button show it.
- **Exercise name.**
- **Countdown** for the current item, large and readable from a distance.
- **Tools:** the practice tools (§13), a section labelled "tools" like the ones below.
- **Description** of the exercise, if present.
- **Focus-on bullets**, the main content of the screen, at the normal text size (1rem, as in the exercise detail).
- **Snippet:** the exercise's snippet drawn as sheet music (§4.3), if the exercise has one. abcjs warnings are not shown here.
- **Suggested BPM**, if present, labelled "suggested bpm".
- **Pause / resume and stop** buttons (§7.2) at the bottom of the card, set well apart.

The name of the following item is not shown.

**Focus mode** shows only the tools section of the item: description, focus-on bullets, snippet and suggested BPM are hidden. The top row, name, countdown and buttons stay. Each item starts in focus mode or not according to the setting "start every exercise in focus mode", a checkbox in the review before starting (§6.2); the toggle in the top row changes it for the current item only. The setting is a display preference of the device (browser storage), off by default, and also applies to "practise this now" (§5.1), which has no review.

### 7.2 Controls
- **Pause / resume.** Pauses the countdown. Paused time does not count towards `actualDurationSec`.
- **Stop.** Ends the session immediately. The active item becomes `incomplete`, and the session's status becomes `stopped`. Stop asks for confirmation.

### 7.3 Transitions
- When an item's countdown reaches 0, mark the item `done`.
- The player then **auto-advances** without a transition buffer.
- After the last item the session status becomes `completed`, and a summary is shown (total time, items done).

### 7.4 Device behaviour
- Keep the screen awake while a session is in progress, if the Screen Wake Lock API is available.
- The state of an in-progress session (current item and elapsed time) SHOULD survive a page reload, so the session can be resumed.

### 7.5 Persistence during a session
The session record and its log entries are saved (`POST /api/data`, via `store()`) at the start of the session, when each item ends, and when the session is paused or stopped. This way a crash loses at most the progress on the current item.

### 7.6 Items whose exercise was deleted
An item whose exercise was hard-deleted after the session was created (§4.5) is played like any other item. It is not skipped like an unresolved item:
- Its countdown runs for `plannedDurationSec`. It becomes `done` or `incomplete` as usual, and a log entry is written (§4.6).
- The player shows the placeholder "This exercise has been deleted." in place of the exercise name. There are no focus-on bullets, tempo or snippet to show.

---

## 8. Practice log and history

### 8.1 Recording
Log entries are written as described in §4.6 and §7.5.

### 8.2 Views
- **History list:** past sessions with date, routine name, total time, and completed/incomplete counts. A session can be expanded to show its items and notes.
- **Per-exercise history:** dates, durations, BPM over time (a simple line chart drawn with SVG or canvas when BPM data exists), and notes.
- **Time per skill area** (the *skill area* tags of §11) over a selectable period (week / month / custom). If an exercise has several skill area tags, its time counts towards each of them.
- **Neglected:** non-archived exercises sorted by days since last practised. Never-practised exercises come first.
- **Deleted exercises:** log entries and session items whose exercise no longer exists are shown with the placeholder "This exercise has been deleted." Their time counts towards no skill area.

### 8.3 Editing
Log entries can be edited (note, BPM reached, duration) and deleted. This is where notes and BPM get added after a session.

---

## 9. Suggested implementation order

1. The applet skeleton from `site/template.html`, an optional `storage.js` wrapper over the `base.js` helpers (§3.2), and the JSDoc data types. The server already exists.
2. Tags and exercise CRUD: library list, detail view, form, snippets.
3. Routines with fixed slots only, plus the player (timer, pause/stop, transitions, focus and snippet display). At this point the app is usable.
4. Practice log, with writes from the player and the history views.
5. Filter slots, session generation, the review step (re-roll/swap), and ad-hoc sessions (§6.3).

---

## 10. Out of scope

- User accounts, multi-user, sync
- File attachments of any kind (PDF, audio, images); an exercise's only music is its snippet
- Playing a snippet back as audio, and a preview or interactive editor for snippets
- Recording audio
- Tuner, or any other audio tools besides the metronome and the drone (§13)
- Repetitions within an item (e.g. "3 × 2 min")
- Export formats, and import formats other than the native `data.json` and the exercise import of §12
- Importing sessions, routines or log entries
- Settings UI (defaults are constants in a config module), except the focus mode setting in the review (§7.1)

---

## 11. Tagging scheme
 
An exercise can carry several tags per dimension.
 
| Dimension | Values |
|---|---|
| **Skill area** | technique, tone, intonation, time/rhythm, harmony, ear, vocabulary, improvisation, reading |
| **Material** | scale, arpeggio, guide tones, enclosure, digital pattern, approach notes, interval study, long tones, rhythmic figure |
| **Level** | beginner, intermediate, advanced |
| **Instrument** | general, or specific (e.g. flute, saxophone, piano, guitar, bass) |

- The dimension ids are `skill`, `material`, `level` and `instrument`; a tag's id is the dimension id plus the value as a slug (§4.2).
- Instruments in the app: general, flute, clarinet, saxophone, trumpet, trombone, violin, cello, piano, guitar, bass, drums, voice. More can be added in `config.js`.
- Each dimension has one chip colour: skill area sage, material lavender, level peach, instrument sky.

---

## 12. Exercise import

Exercises can be imported in bulk from a JSON file. The import checks every exercise and always shows a preview before anything is saved.

### 12.1 Format

```json
{
  "format": "practice-exercises",
  "version": 1,
  "exercises": [
    {
      "name": "Long tones in all registers",
      "description": "Hold each note 8 beats, low to high.",
      "focusOn": ["relaxed embouchure", "steady air"],
      "tags": ["tone", "long tones", "beginner", "flute"],
      "duration": "5:00",
      "bpm": 60,
      "snippet": "X:1\nL:1/1\nK:C\nC | G | c |]",
      "tools": {"metronome": {"beatsPerBar": 3}, "drone": {"notes": ["D3"]}}
    }
  ]
}
```

| Field | Required | Meaning |
|---|---|---|
| `name` | yes | Non-empty string. |
| `description` | no | String. |
| `focusOn` | no | Array of strings; trimmed, empty ones dropped. A single string counts as one point. |
| `tags` | no | Array of strings, each a tag of the scheme (§11): its value (`"flute"`), its id (`"instrument:flute"`) or `"<dimension>: <value>"` (`"instrument: flute"`), ignoring case. |
| `duration` | no | `"m:ss"`, `"h:mm:ss"` or a number of seconds; must be longer than 0. Without it, the default duration of new exercises is used. |
| `bpm` | no | The suggested BPM: a positive whole number. |
| `snippet` | no | String in ABC notation (§4.3), with lines separated by `\n`; trimmed. |
| `tools` | no | Object of the tools that open by default, as `Exercise.tools` (§4.3): tool id → settings object (`{}` for the defaults). |

- `format` and `version` are optional; if present they must be `"practice-exercises"` and `1`.
- The top level may also be just the array of exercises.
- Everything else is generated as for a new exercise: `id`, timestamps, not archived. Ids or other fields in the file are ignored.

### 12.2 Reading the file
- The only input is a `.json` file chosen in the import dialog; choosing another file replaces it.
- The file must contain valid JSON; otherwise the import shows an error and imports nothing.

### 12.3 Validation and preview
Each exercise is checked by the rules of §5.2 and gets one of three outcomes, shown in the preview:
- **Error, not imported:** no name, a `duration` that isn't valid or not longer than 0, an entry that isn't an object, or `tools` that isn't an object, names an unknown tool, or has invalid settings for a tool (a wrong value or an unknown setting).
- **Imported with warnings:** an unknown tag (left out), an invalid `bpm` (left out), a snippet that isn't a string (left out), a missing duration (default used), or an unknown field (ignored, so a misnamed field like `focus` is noticed).
- **Duplicate:** an exercise with the same name (ignoring case) already exists, or comes earlier in the same file. Duplicates are not imported unless the user opts in.

The preview lists every exercise with its name, tags, duration, default tools and outcome, and a summary of how many will be imported. Nothing is saved until the user confirms.

### 12.4 Saving
- The imported exercises are added to `data.practice.exercises` with a single save (`store()`, §3.2). Existing exercises are never changed.

---

## 13. Practice tools

Audio tools in the player that help while practising: for now the metronome and the drone. They're built so more can be added (planned: playback for transcription and a chord progression player).

### 13.1 Where they appear
- Only in the player while a session is in progress (§7.1), in the "tools" section below the countdown, above the description. Not on the summary or in other views.
- A row of chips, one per tool, in a fixed order (metronome, drone). Pressing a chip opens or closes that tool; the chip of an open tool shows as pressed. With no tool open, only this row shows.
- Each open tool is a compact panel below the chips, in chip order (not the order they were opened): the tool's name, its controls and a volume slider. At most one of each tool is open; a drone with several notes is one drone. Closing a tool stops its sound and removes its panel.
- At desktop width a panel takes about one line. At phone width the row wraps and nothing scrolls sideways; a panel is a header line (name, volume and small status items such as the metronome's beat dots) over its controls, about two lines (a drone with 3–4 notes takes three).

### 13.2 Behaviour during a session
- **Item start:** every tool closes, then the exercise's default tools (§4.3) open with its settings. Nothing sounds until the user presses play in a tool (decided: default tools don't start by themselves).
- **Item change** (auto-advance, §7.3): every tool stops and closes; changes made during the item are not kept.
- **Pause:** every tool that is sounding stops. **Resume** restarts exactly those tools. A tool may also be started and stopped while the session is paused; one started then keeps sounding on resume.
- **Stop, completion, or leaving the player:** every tool stops and closes. Coming back (the banner's resume, or a reload, §7.4) opens the player with the exercise's default tools open, silent.
- The space key stays pause/resume for the session; tools have no keyboard shortcuts of their own.
- Settings changed in a tool (e.g. the bpm) are never saved to the exercise.
- **Volume:** one slider per tool, from silent to full, default 70 %. It is perceptual (the gain is the slider value squared), changes are smooth, and the value is remembered per tool on the device (browser storage, UI state only).

### 13.3 Metronome
- **Controls:** play/stop, the tempo in bpm (a number field with − and +, which step by 1), beats per bar (a select, 1–12) and a row of dots, one per beat, the first marked as the accent when there are 2 or more.
- **Default settings** (`Exercise.tools.metronome`, §4.3): `beatsPerBar`, a whole number 1–12 (default 4). Anything else is invalid; the tempo isn't a setting, and a `bpm` key in an import is an error that points to the exercise's own `bpm` (§12.1). In the exercise form it is a select, with the hint that the tempo is the suggested bpm, else 80.
- **Tempo:** starts at the exercise's suggested BPM (§4.3), else 80, limited to 20–300. A typed value is rounded and limited to 20–300; an empty or invalid one keeps the previous tempo. A change while it plays applies from the next beat, with no gap and no double beat. Changing the beats per bar applies from the next beat too.
- **Beat dots:** the dot of the current beat lights up when that beat is heard (following the audio clock, corrected for the output latency), so the light never drifts from the sound.
- **Start and stop:** the first beat comes right after play (about 50 ms) and is the accent. Stop cancels the beats already queued; a click that is sounding rings out (it is only 80 ms long).
- **Sound:** a short woodblock-like click (a few damped partials of a struck bar plus a very short noise burst for the strike, synthesized once when first played); the first beat of each bar is accented (a fifth higher and louder) when there are 2 or more beats per bar.

### 13.4 Drone
- **Controls:** play/stop, and per note a pitch (C to B, shown with ♯/♭) and an octave (1–5), with × to remove it (shown only while there are several notes); + adds a note (hidden at 4 notes): the first of fifth, octave, major third, minor third, fourth, sixth, … above the first note that isn't there yet, an octave lower if it would be above B5. The same note may be chosen twice in the panel.
- **Default settings** (`Exercise.tools.drone`, §4.3): `notes`, a list of 1–4 different notes such as `["D3", "A3"]` (default `["C3"]`, stored as `{}`). A note is a letter, an optional sharp or flat (`#`/`b` or `♯`/`♭`) and an optional octave from 1 to 5 (C1 to B5); without an octave it is placed between A2 and G♯3. Notes are stored as written by the app, with one fixed spelling per pitch (`C C# D Eb E F F# G Ab A Bb B`, e.g. `"Bb2"`, `"F#3"`). Anything else is invalid, as is a note listed twice. In the exercise form the notes are a text field ("D3 A3", separated by spaces or commas; empty means the default).
- **Tuning:** equal temperament, A4 = 440 Hz (a constant in the drone module).
- **Sound:** a warm synthesized tone: per note three slightly detuned sawtooth voices (about −7, 0 and +7 cents) spread across the stereo field and a sine for body, all notes through one lowpass filter (about 1.3 kHz) whose cutoff drifts slowly (about 0.1 Hz). It fades in (about 0.3 s) and out (about 0.5 s). Changing, adding or removing a note while it sounds crossfades (about 0.2 s), with no click and no gap. The notes share one level, so several together are as loud as one and never clip.

### 13.5 Audio and timing
These rules hold for every tool, also for future ones.
- **One audio context** for the whole app, created on the first play press and resumed from that press (browsers, iOS Safari above all, keep audio silent unless it starts from a user gesture). Opening a tool, also an exercise's default tools at item start, makes no sound and needs no audio yet.
- **Signal path:** each open tool has its own channel (a gain, set by its volume slider) → a master gain → a limiter (a compressor at about −6 dB with a high ratio) → the speakers. So tools together never clip.
- **No clicks:** every start, stop, volume change and note change is a short fade (at least about 10 ms), never an abrupt jump. Closing a tool fades its channel out before it is disconnected.
- **Timing:** anything rhythmic is scheduled at exact times on the audio clock, never played from a timer. A timer in a Web Worker (which isn't throttled in a background tab) ticks every 25 ms and each tick schedules the beats of the next ~120 ms. Beats missed while the page was stalled are skipped, not played late. So the beat stays steady in a background tab or on a busy page.
- **Releasing audio:** after the player is left and every channel has faded out, the audio context is suspended, so it doesn't keep the audio hardware busy; the next play press resumes it.
- **Sounds:** synthesized in the browser; nothing is loaded at runtime, from the internet or otherwise. A tool may use a sample file instead, vendored under `vendor/` with its license, like abcjs (§1); no audio libraries.

### 13.6 Adding a tool
A tool is a self-contained module listed once, in chip order, in the tool registry. It provides its id (also its key in `Exercise.tools`), its label, its panel controls, and for its default settings: the exercise form fields, validation (used by the form and the import, §12), and a short description for the exercise detail (e.g. "3/bar"). Tools get plain data from the player (the exercise's suggested BPM and default settings) and never read or write stored data themselves. The player, form, import and detail view need no change for a new tool; its SPEC section goes here, and §10 is updated.
