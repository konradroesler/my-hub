# Music Practice App — Specification

This document specifies a music practice app with two parts:

1. **Exercise library.** A collection of practice exercises, organised by tags.
2. **Practice routine planner and player.** You build routines from exercises, generate concrete sessions from them, and play those sessions with a timer.

It is written for implementing agents. Where it says **MUST**, the behaviour is required. **SHOULD** marks a strong default that may be revisited. Anything this document does not decide is listed under *Open questions*. Don't silently invent answers to those; flag them instead.

---

## 1. Glossary

| Term | Meaning |
|---|---|
| **Exercise** | A single practice item: what to play, how long, and what to focus on. |
| **Tag** | A label attached to exercises. It is either a *skill* tag (what the exercise trains) or a *meta* tag (other properties). |
| **Routine** | A reusable plan: an ordered list of *slots*. |
| **Slot** | One position in a routine. It holds either a fixed exercise or a tag filter, plus an optional duration. |
| **Template** | Informal name for a routine whose slots are all filters. It is not a separate type. |
| **Session** | A concrete, resolved list of exercises that is actually practised. It is generated from a routine, or built ad hoc. |
| **Log entry** | A record of one exercise actually practised, with the time spent and optional notes. |

---

## 2. Global conventions

- **IDs.** Every entity has an `id`, which is a UUID v4 string. IDs never change and are never reused.
- **Timestamps.** Timestamps are ISO 8601 strings in UTC, e.g. `"2026-10-20T14:57:00Z"`.
- **Durations.** Durations are integers in **seconds**.
- **Tempo.** Tempo is an integer in BPM.
- **Persistence.** Structured data is stored as JSON. Attachments are stored as plain files, and JSON only holds references (relative paths) to them, never file contents. The concrete storage layout is decided separately. Implementations MUST access storage through a thin storage interface (load/save per collection, read/write attachment file) so the backend can be swapped later.
- **Schema versioning.** Each persisted JSON document MUST include a top-level `schemaVersion` integer, starting at `1`.

---

## 3. Data model

The shapes below are shown in TypeScript-like notation. `?` means optional, and `| null` means the field is present but may be null.

### 3.1 Tag

```ts
type Tag = {
  id: string;
  name: string;            // unique, case-insensitive
  kind: "skill" | "meta";  // skill = what is trained (tone, technique, intonation, tempo, time, ear…)
                           // meta  = other properties (difficulty, key, source book, style…)
  color?: string;          // optional display colour, e.g. "#3b82f6"
  createdAt: string;
  updatedAt: string;
};
```

- Exercises reference tags **by id**. Renaming a tag therefore MUST NOT require touching exercises or routines.
- Routine filters MAY use tags of either kind. The UI SHOULD put skill tags first when building filters.

### 3.2 Exercise

```ts
type Exercise = {
  id: string;
  name: string;
  description: string;            // free text / markdown: what to play and how
  focusOn: string[];              // short bullet points shown large during practice; ideally 1–5
  tagIds: string[];               // references Tag.id; may be empty
  attachments: Attachment[];      // 0..n
  defaultDurationSec: number;     // > 0; used when a routine slot doesn't override it
  tempo: TempoInfo | null;        // null for exercises where BPM is not meaningful
  archived: boolean;              // archived exercises are hidden by default and never randomly selected
  createdAt: string;
  updatedAt: string;
};

type TempoInfo = {
  startBpm: number | null;
  targetBpm: number | null;
  currentBpm: number | null;      // updated from practice (see §7.4)
};

type Attachment = {
  id: string;
  kind: "pdf" | "audio" | "image" | "other";
  path: string;                   // relative path to the stored file
  label: string;                  // e.g. "Written out", "Example recording"
  mimeType: string;
};
```

### 3.3 Routine and Slot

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
- Duplicate filters are allowed and meaningful. Three `tone` slots means three different tone exercises (see §5).
- Converting a filter slot into a fixed slot is how you assign exercises to a template by hand. The UI MUST support this per slot.

### 3.4 Session

```ts
type Session = {
  id: string;
  routineId: string | null;       // null for ad-hoc sessions
  name: string;                   // defaults to routine name + date
  status: "planned" | "in_progress" | "completed" | "abandoned";
  items: SessionItem[];
  createdAt: string;
  startedAt: string | null;
  endedAt: string | null;
};

type SessionItem = {
  id: string;
  slotId: string | null;          // slot it was resolved from, if any
  exerciseId: string | null;      // null only if the slot could not be resolved (see §5)
  plannedDurationSec: number;
  actualDurationSec: number;      // time actually spent; 0 until played
  status: "pending" | "active" | "done" | "skipped" | "unresolved";
};
```

A session is a **snapshot**. Later edits to the routine MUST NOT change existing sessions.

### 3.5 LogEntry

```ts
type LogEntry = {
  id: string;
  exerciseId: string;
  sessionId: string | null;       // null if practised standalone from the library
  startedAt: string;
  durationSec: number;            // actual time spent, > 0
  bpmReached: number | null;
  note: string;                   // may be empty
};
```

A log entry MUST be written when an exercise is finished with `actualDurationSec > 0`. That covers both a completed exercise and a skipped one that was partly practised. Skipped items with 0 seconds produce no entry.

---

## 4. Exercise library

### 4.1 Features
- **List view.** Show name, tags (as coloured chips), default duration, and whether attachments exist. Archived exercises are hidden unless a toggle is on.
- **Filter and search.** Free-text search over name, description, and focusOn. A tag filter uses the same `allOf/anyOf/noneOf` semantics as routine slots.
- **Detail view.** Show all fields, render attachments (PDF viewer, audio player, image), the tempo info, and a per-exercise practice history (see §8).
- **Create and edit form.** Fields:
  - name (required)
  - description
  - focusOn (an editable list)
  - tags (multi-select, with "create new tag" inline)
  - default duration (required; input as minutes and seconds)
  - tempo (optional group of three BPM fields)
  - attachments (upload, label, remove)
- **Practise this now.** Starts the player with an ad-hoc single-item session.
- **Archive / unarchive.**

### 4.2 Validation
- `name` must be non-empty.
- `defaultDurationSec` must be greater than 0.
- BPM values must be positive integers or null.
- `focusOn` entries are trimmed, and empty entries are dropped.

### 4.3 Deletion rules
- **Exercise.** Hard deletion is allowed only if no routine slot and no log entry references it. Otherwise the UI MUST offer **archive** instead and list the referencing routines.
- **Tag.** Deleting a tag removes it from all exercises. If any routine filter references the tag, deletion MUST be blocked and the referencing routines listed.
- **Attachment.** Removing an attachment deletes its file, unless another exercise references the same path.

### 4.4 Tag management
- A screen to create, rename, recolour, change the kind of, and delete tags.
- It shows each tag's usage count.

---

## 5. Routine planner

### 5.1 Editing
- Create, rename, duplicate, and delete routines. Deleting a routine does not delete its past sessions; they keep `routineId` as a dangling reference.
- Add a slot as either fixed (pick an exercise) or filter (build a TagFilter). Slots can be reordered and removed.
- Each slot has an optional duration override.
- The editor shows the **estimated total duration**:
  - Fixed slots use their override, or else the exercise default.
  - Filter slots use their override, or else the mean `defaultDurationSec` of the matching candidates, shown as approximate.
- Each filter slot shows a **candidate count** (non-archived matching exercises). If the count is 0, or lower than the number of identical filters in the routine, it shows a warning.
- **Fix slot:** converts a filter slot into a fixed slot by choosing from its candidates.

### 5.2 Generating a session from a routine

The input is a Routine plus the practice log. The output is a Session with status `planned`.

1. **Resolve fixed slots first, in order.**
   - If the exercise exists and is not archived, create an item with it.
   - Otherwise, create an item with `exerciseId: null` and `status: "unresolved"`.
2. **Resolve filter slots, in routine order.**
   - Candidates are non-archived exercises that match the filter **and** are not already used in this session. "Already used" includes the fixed slots from step 1.
   - If no candidates remain, relax the rule: allow exercises already in the session, but still never the item directly before this one.
   - If there are still no candidates, create an `unresolved` item.
   - Otherwise, pick one by **weighted random selection** (§5.3).
3. **Planned duration.** `plannedDurationSec = slot.durationSec ?? exercise.defaultDurationSec`.
4. **Ordering.** Items keep the routine's slot order. Resolution order only affects which exercises get chosen.

Before starting, the UI MUST show the generated session. The user can then:
- **Re-roll** any filter-derived item. This picks a different candidate under the same rules and excludes the current choice.
- **Swap** any item for a specific exercise.
- Edit planned durations.
- Remove items.

Unresolved items MUST be visibly flagged. Starting the session skips them.

### 5.3 Weighted random selection

```
daysSince(e) = whole days since the most recent LogEntry for e
               (exercises never practised: treat as CAP)
weight(e)    = 1 + min(daysSince(e), CAP)       // CAP default: 30
```

Select with probability proportional to weight. `CAP` is a setting. A setting for "uniform random", where all weights are 1, SHOULD exist. The selection function MUST accept an injectable random source so tests can be deterministic.

### 5.4 Ad-hoc sessions
A user can build a session directly by picking exercises, without a routine. They can optionally save it as a new routine made of fixed slots.

---

## 6. Practice player

The player runs a session item by item.

### 6.1 Display during an item
- **Exercise name**, plus a progress indicator (e.g. "3 / 6") and a session time remaining estimate.
- **Countdown** for the current item, large and readable from a distance.
- **Focus-on bullets**, shown prominently. This is the main content of the screen.
- **Tempo:** the target and current BPM, if present.
- **Attachments**, one tap away: an inline PDF/image viewer and an audio player. Audio playback MUST NOT stop the timer.
- **Up next:** the name of the following item.

### 6.2 Controls
- Pause / resume
- Skip to the next item. This marks the current item `skipped` and records the time spent so far.
- Previous item
- **Extend**, which adds time to the current item. The default is +2 min, configurable.
- End session early. This sets status `abandoned` if any items are pending, otherwise `completed`.

### 6.3 Transitions
- When the countdown reaches 0, play an audible cue and mark the item `done`.
- **Auto-advance** (default on) starts a **transition buffer**: a short countdown before the next item (default 10 s, configurable, 0 allowed) that shows the next exercise. Turning auto-advance off means the player waits for the user to press "Next".
- Planned durations are targets. `actualDurationSec` records real time and excludes paused time.

### 6.4 Tools available in the player
- **Metronome.** BPM is adjustable and prefilled from `currentBpm`, or else `startBpm`, or else 80. Start/stop, an accent on beat 1, and a selectable beats-per-bar.
- **Drone.** A sustained reference pitch. Selectable pitch class and octave, volume, and a reference A configurable (default 440 Hz).
- The metronome and drone are independent of the timer and can run together. Audio timing MUST use a scheduling approach that doesn't drift, e.g. look-ahead scheduling on an audio clock rather than plain interval timers.

### 6.5 Device behaviour
- Keep the screen awake while a session is in progress, if the platform allows it.
- The state of an in-progress session (current item and elapsed time) SHOULD survive a reload, so the session can be resumed.

### 6.6 After each item (optional prompt)
After an item is done or skipped with time spent, show a quick, skippable prompt:
- **BPM reached**, if the exercise has tempo info. It is prefilled with the metronome's last BPM.
- **Note** (one line)
- If a BPM is entered, offer to update the exercise's `currentBpm`. Don't update it silently.

The prompt MUST NOT block auto-advance. If it is ignored, the log entry is still written without BPM or note.

---

## 7. Practice log and history

### 7.1 Recording
Log entries are written as described in §3.5. The session record and its log entries are saved when each item ends, not only when the session ends, so that crashes lose at most the current item.

### 7.2 Views
- **History list:** past sessions with date, routine name, total time, and completed/skipped counts. A session can be expanded to show its items and notes.
- **Per-exercise history:** dates, durations, BPM over time (a simple line chart when BPM data exists), and notes.
- **Time per skill tag** over a selectable period (week / month / custom). If an exercise has several skill tags, its time counts towards each of them.
- **Neglected:** non-archived exercises sorted by days since last practised. Never-practised exercises come first.

### 7.3 Editing
Log entries can be edited (note, BPM, duration) and deleted.

---

## 8. Settings

| Setting | Default |
|---|---|
| Random selection mode | weighted |
| Weight cap (`CAP`) | 30 days |
| Auto-advance | on |
| Transition buffer | 10 s |
| Extend amount | 120 s |
| Show post-item prompt | on |
| Reference pitch A | 440 Hz |
| Cue sound volume | medium |

Settings are persisted as JSON like everything else.

---

## 9. Core logic to unit-test

These functions SHOULD be pure, with storage and randomness injected:
- `matchesFilter(exercise, filter)`
- `candidatesFor(slot, exercises, usedIds)`
- `weight(exercise, log, now, cap)`
- `generateSession(routine, exercises, log, now, rng)`, covering:
  - no duplicate exercises when enough candidates exist
  - relaxation when they don't
  - unresolved items
  - fixed slots resolved before filter slots
  - slot order preserved
- `rerollItem(session, itemId, …)`, which never returns the current exercise if an alternative exists
- `estimatedRoutineDuration(routine, exercises)`
- Player timer state machine: pause, extend, skip, previous, auto-advance, buffer, resume after reload
- Deletion guards (§4.3)

---

## 10. Suggested implementation order

1. Data model, storage interface, and tags with exercise CRUD (library list, detail, form, attachments).
2. Routines with fixed slots only, plus the player (timer, controls, transitions, focus display). At this point the app is usable.
3. Practice log, with writes from the player and the history views.
4. Filter slots, session generation, weighted random selection, and re-roll/swap.
5. Tempo tracking, the post-item prompt, the metronome, and the drone.

---

## 11. Out of scope (for now)
- Concrete storage backend and file layout (decided separately; see §2)
- User accounts, sync, multi-user
- Recording yourself or analysing audio
- Importing or exporting formats other than the native JSON

## 12. Open questions
- Target platform and tech stack (browser-only vs. a local server; framework vs. vanilla).
- Whether sessions should support per-item repetitions (e.g. "3 × 2 min") in addition to a single duration.
- Whether the drone needs instrument transposition (written vs. concert pitch).
