# Music Practice App — Specification

This document specifies a music practice app with two parts:

1. **Exercise library.** A collection of practice exercises, organised by tags.
2. **Practice routine planner and player.** You build routines from exercises, generate concrete sessions from them, and play those sessions with a timer.

It is written for implementing agents. Where it says **MUST**, the behaviour is required. **SHOULD** marks a strong default that may be revisited. Anything this document does not decide is listed under *Open questions*. Don't silently invent answers to those; flag them instead.

The app has a single user, and there are no accounts.

---

## 1. Tech stack

- **Frontend:** vanilla HTML, CSS and JavaScript. There is **no build step**: no bundler, no transpiler, no framework, no npm dependencies in the browser code. Use native ES modules (`<script type="module">`).
- **Types:** document data shapes with JSDoc `@typedef` comments, not TypeScript files.
- **Server:** a small local HTTP server. It serves the static frontend and exposes a minimal storage API (§3.3). It runs on `localhost` only.
- **Browser features** that may be relied on: `crypto.randomUUID()` (available because `localhost` is a secure context), `fetch`, `FormData`/`File`, the Screen Wake Lock API (optional; degrade gracefully), and the browser's built-in PDF viewer.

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
| **Attachment** | A PDF file belonging to one exercise. |

---

## 3. Storage

Storage is provided by the hub's existing server (`server.py`, Python standard library). The app does not ship its own server; it is an applet in `site/practice/` and uses the hub's shared storage API as-is.

### 3.1 Layout on disk

```
data/
├── data.json                       # shared by all hub applets
└── attachments/                    # shared by all hub applets
    ├── practice-3f2a…-1.pdf
    ├── practice-3f2a…-2.pdf
    └── practice-9bc0…-1.pdf
```

- **`data.json`** is one JSON object shared by every applet in the hub. Each applet owns one top-level key. This app's whole document (§4.1) lives under **`data.practice`**. The app MUST NOT read or write any other key.
- **`attachments/`** sits next to `data.json` and is also shared by all applets. The server creates it at startup.

### 3.2 Attachment file naming

- The file name is `practice-<exercise-id>-<n>.pdf`. The `practice-` prefix is required because the folder is shared with other applets. `<exercise-id>` is the owning exercise's UUID, and `<n>` is a positive integer, ascending per exercise and starting at 1.
- **Choosing `n`:** a new attachment gets `n = 1 + the highest n ever used for that exercise`. To make that possible, each exercise stores a counter, `nextAttachmentNumber` (§4.3). Numbers that were ever saved in `data.json` are never reused. If attachment 2 is removed, the next upload is still 3, not 2. This way a stale reference can never point at the wrong file.
- **Cancelled edits:** the counter is saved only together with the exercise. If an edit is cancelled after uploading, those uploads are deleted (§3.4) and the counter stays as it was, so the next edit may use the same `n` again. This is allowed, because that `n` was never referenced in `data.json`.
- Only PDF files are accepted (MIME type `application/pdf`, extension `.pdf`). The server accepts any file, so the **client** MUST enforce this before uploading.
- Exercises store only the file name. They never store an absolute path or the file contents.

### 3.3 Server storage API

The server is the only component that touches the disk. Browser code MUST NOT call `fetch` on these endpoints directly; it uses the shared helpers in `site/base.js` (loaded by every applet via `template.html`). A small `storage.js` module in the app MAY wrap these helpers (e.g. to read and write `data.practice`), but MUST NOT add other ways of storing data. `localStorage` is allowed only for throwaway UI state, not for app data.

| Method & path | Body | Behaviour |
|---|---|---|
| `GET /api/data` | — | Returns the whole shared `data.json`. If the file doesn't exist yet, returns `{}`. |
| `POST /api/data` | JSON | Replaces the **whole** shared `data.json`. Must be valid JSON, otherwise `400`. The write is atomic (temporary file, then rename). |
| `GET /api/attachments` | — | JSON array of all file names in `attachments/` (all applets), sorted. |
| `GET /api/attachments/<file-name>` | — | Returns the file, with `Content-Type` guessed from the extension (`application/pdf` for `.pdf`). `404` if missing. |
| `POST /api/attachments/<file-name>` | raw bytes | Saves the body as that file, replacing it if it exists. The write is atomic. |
| `DELETE /api/attachments/<file-name>` | — | Deletes the file. **`404` if it doesn't exist.** |

`<file-name>` is URL-encoded. The server rejects with `400` only names that are empty, start with `.`, or contain `/` or `\`. It does not check the `practice-…` pattern, the file type, or the size; there is no upload size limit.

Client helpers (`base.js`):

```js
const data = await load();          // whole data.json; {} if empty
await save(data);                   // POST /api/data, replaces the whole file
const [S, persist] = await store('practice', defaults);
                                    // S = data.practice (or defaults); persist() does
                                    // load → set data.practice = S → save, queued;
                                    // await persist() → true once written, false if not

await listAttachments();            // ["practice-3f2a…-1.pdf", ...]
await loadAttachment(name);         // Blob
await saveAttachment(name, file);   // file: Blob, File or string
await deleteAttachment(name);       // throws on 404
```

All helpers above except `store()` throw on any failure (network error or non-2xx status). For a non-2xx status, the error's `status` property holds the HTTP status, e.g. `404`.

Client rules:
- **Never save a fresh object.** `POST /api/data` replaces the whole shared file, so always `load()` first, change only `data.practice`, then `save()` the full object. `store()` does this for you and is the preferred way.
- **Empty document.** `data.practice` is missing on first run (and `GET /api/data` may return `{}`). The app MUST then start from the empty document of §4.1.
- **File names:** before any attachment call, the client MUST validate names against `^practice-[0-9a-f-]{36}-[1-9][0-9]*\.pdf$`, since the server doesn't.
- **Offline:** if a request fails, show the hub's "hub offline" notice (`hubOffline(true)` in `base.js`) instead of silently losing changes. `store()` does this automatically.
- **Concurrency:** single user, last write wins. No locking beyond the server's atomic writes.

### 3.4 Write ordering (consistency)

Data and files are written separately, so the order matters. The rule is that `data.practice` must never reference a file that doesn't exist. Orphaned files with no reference are tolerated.

- **Adding attachments:** upload the files first, then save `data.json`.
- **Removing attachments** (including hard-deleting an exercise): save `data.json` first, then delete the files. A `404` from the delete (file already gone) MUST be treated as success.
- **Cancelling** an edit form after uploading files: delete those just-uploaded files on a best-effort basis (ignore errors).
- **Cleanup.** Orphaned files are never deleted automatically, because an edit form open in another tab may hold uploads that aren't saved yet. A manual action in the library lists the `practice-…` files that no exercise references (in `data.json` on the hub or in the open page), asks for confirmation, and deletes them.

---

## 4. Data model

The shapes below are written as JSDoc-style types in TypeScript notation for readability. `?` means optional, and `| null` means the field is present but may be null.

### 4.1 Document root (`data.practice` in `data.json`)

```ts
type DataDocument = {
  schemaVersion: 2;
  exercises: Exercise[];
  routines: Routine[];
  sessions: Session[];
  log: LogEntry[];
};
```

An empty document has `schemaVersion: 2` and empty arrays.

**Version 1** also had `tags: Tag[]`, user-made tags with UUIDs. On load, a version 1 document is migrated and saved: each old tag id in exercises and routine filters is replaced by the id of the scheme tag (§11) with the same name, ignoring case, and dropped if there is none; `tags` is removed. A filter slot left without an `allOf`/`anyOf` tag can't be played until it is edited (§6.1).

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
  attachments: Attachment[];      // 0..n, PDF only
  nextAttachmentNumber: number;   // starts at 1; see §3.2
  defaultDurationSec: number;     // > 0; used when a routine slot doesn't override it
  tempo: TempoInfo | null;        // null for exercises where BPM is not meaningful
  archived: boolean;              // archived exercises are hidden by default and never randomly selected
  createdAt: string;
  updatedAt: string;
};

type TempoInfo = {
  startBpm: number | null;
  targetBpm: number | null;
  currentBpm: number | null;      // edited manually in the exercise form
};

type Attachment = {
  fileName: string;               // "practice-<exercise-id>-<n>.pdf"; unique, acts as the attachment's id
  label: string;                  // e.g. "Written out"; defaults to the original upload's file name
};
```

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
- **List view.** Show name, tags (as chips coloured by dimension), default duration, and whether a PDF is attached. Archived exercises are hidden unless a toggle is on.
- **Filter and search.** Free-text search over name, description, and focusOn. A tag filter uses the same `allOf/anyOf/noneOf` semantics as routine slots. Tags are added to the filter by searching (by value or dimension name), not picked from a list of all tags, so they don't clutter the page; the filter shows only the tags it uses. Routine filter slots (§6.1) use the same editor.
- **Detail view.** Show all fields, the attached PDFs (embedded with the browser's PDF viewer, e.g. via `<iframe>` or `<embed>`), the tempo info, and a per-exercise practice history (§8).
- **Create and edit form.** Fields:
  - name (required)
  - description
  - focusOn (an editable list)
  - tags (multi-select from the scheme, grouped by dimension; several per dimension)
  - default duration (required; input as minutes and seconds)
  - tempo (optional group of three BPM fields)
  - PDF attachments (`<input type="file" accept="application/pdf" multiple>`; set a label for each; remove)

  The form (create and edit) is a modal dialog over the current page, which is dimmed behind a translucent backdrop. Cancel, a click outside the dialog, or Escape closes it and discards unsaved changes; the backdrop makes leaving the form a deliberate action. A new exercise's `id` is generated when the form opens, so that uploaded files can be named before the first save. Persistence follows §3.4.
- **Practise this now.** Generates an ad-hoc session with just this exercise and starts the player with it. From then on it behaves like any other session: it is stored, can be resumed, and its log entry references it.
- **Archive / unarchive.**

### 5.2 Validation
- `name` must be non-empty.
- `defaultDurationSec` must be greater than 0.
- BPM values must be positive integers or null.
- `focusOn` entries are trimmed, and empty entries are dropped.
- Only PDF files are accepted.

### 5.3 Deletion rules
- **Exercise.** Hard deletion is allowed only if no routine slot and no log entry references it. Otherwise the UI MUST offer **archive** instead and list the referencing routines. A hard delete also deletes the exercise's attachment files, following the order in §3.4. Sessions don't block deletion; their items keep the id and show a placeholder (§4.5).
- **Attachment.** Removing an attachment from an exercise deletes its file, following the order in §3.4.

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

### 6.3 Ad-hoc sessions
A user can build a session directly by picking exercises, without a routine. They can optionally save it as a new routine made of fixed slots.

---

## 7. Practice player

The player runs a session item by item. **Once a session has started, the only interactions are pausing/resuming and stopping.** There is no skipping, going back, extending time, rating, or entering notes during a session. Notes and BPM can be added to the log afterwards (§8.3).

### 7.1 Display during an item
- **Exercise name**, plus a progress indicator (e.g. "3 / 6") and a session time remaining estimate.
- **Countdown** for the current item, large and readable from a distance.
- **Focus-on bullets**, shown prominently. This is the main content of the screen.
- **Tempo:** the target and current BPM, if present.
- **PDF:** the exercise's PDF attachments, displayed embedded. Viewing or scrolling a PDF does not count as interacting with the session.
- **Up next:** the name of the following item.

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
- The player shows the placeholder "This exercise has been deleted." in place of the exercise name, also under *Up next*. There are no focus-on bullets, tempo or PDFs to show.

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

1. The applet skeleton from `site/template.html`, an optional `storage.js` wrapper over the `base.js` helpers (§3.3), and the JSDoc data types. The server already exists.
2. Tags and exercise CRUD: library list, detail view, form, PDF attachments.
3. Routines with fixed slots only, plus the player (timer, pause/stop, transitions, focus and PDF display). At this point the app is usable.
4. Practice log, with writes from the player and the history views.
5. Filter slots, session generation, the review step (re-roll/swap), and ad-hoc sessions (§6.3).

---

## 10. Out of scope

- User accounts, multi-user, sync
- Attachment types other than PDF (no audio or images)
- Recording audio
- Metronome, tuner, drone, or any other audio tools
- Repetitions within an item (e.g. "3 × 2 min")
- Export formats, and import formats other than the native `data.json` and the exercise import of §12
- Importing PDF attachments, sessions, routines or log entries
- Settings UI (defaults are constants in a config module)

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
      "tempo": {"start": 60, "target": 80}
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
| `tempo` | no | Object with any of `start`, `target`, `current`: positive whole BPM numbers. |

- `format` and `version` are optional; if present they must be `"practice-exercises"` and `1`.
- The top level may also be just the array of exercises.
- Everything else is generated as for a new exercise: `id`, timestamps, no attachments, `nextAttachmentNumber: 1`, not archived. Ids or other fields in the file are ignored.

### 12.2 Reading the file
- The only input is a `.json` file chosen in the import dialog; choosing another file replaces it.
- The file must contain valid JSON; otherwise the import shows an error and imports nothing.

### 12.3 Validation and preview
Each exercise is checked by the rules of §5.2 and gets one of three outcomes, shown in the preview:
- **Error, not imported:** no name, a `duration` that isn't valid or not longer than 0, or an entry that isn't an object.
- **Imported with warnings:** an unknown tag (left out), an invalid tempo value (left out), a missing duration (default used), or an unknown field (ignored, so a misnamed field like `focus` is noticed).
- **Duplicate:** an exercise with the same name (ignoring case) already exists, or comes earlier in the same file. Duplicates are not imported unless the user opts in.

The preview lists every exercise with its name, tags, duration and outcome, and a summary of how many will be imported. Nothing is saved until the user confirms.

### 12.4 Saving
- The imported exercises are added to `data.practice.exercises` with a single save (`store()`, §3.3). Existing exercises are never changed.
- PDFs are attached afterwards in the exercise form.
