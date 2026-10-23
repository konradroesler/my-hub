// Data shapes of the practice app (SPEC §4), as JSDoc typedefs only; this module exports nothing.
// Use from other modules with e.g. /** @typedef {import('./types.js').Exercise} Exercise */
// Conventions: ids are UUID v4 from crypto.randomUUID(), never changed or reused (except tag ids,
// which are fixed by the tagging scheme); timestamps are
// ISO 8601 UTC strings ("2026-10-20T14:57:00Z"); durations are integer seconds; tempo is integer BPM.

/**
 * Root of the app's data, stored as data.practice in the hub's data.json.
 * @typedef {object} DataDocument
 * @property {2} schemaVersion  1 had a `tags` array of user-made tags (migrated in storage.js)
 * @property {Exercise[]} exercises
 * @property {Routine[]} routines
 * @property {Session[]} sessions
 * @property {LogEntry[]} log
 */

/**
 * A tag of the fixed tagging scheme (SPEC §11, TAG_SCHEME in config.js). Not stored; built in tags.js.
 * @typedef {object} Tag
 * @property {string} id  "<dimension>:<value slug>", e.g. "skill:time-rhythm"; stored in Exercise.tagIds and TagFilter
 * @property {string} name  e.g. "time/rhythm"
 * @property {'skill' | 'material' | 'level' | 'instrument'} dimension
 */

/**
 * @typedef {object} Exercise
 * @property {string} id
 * @property {string} name
 * @property {string} description  free text: what to play and how
 * @property {string[]} focusOn  short bullet points shown large during practice; ideally 1–5
 * @property {string[]} tagIds  Tag ids, any number per dimension; may be empty
 * @property {Attachment[]} attachments  PDF only
 * @property {number} nextAttachmentNumber  starts at 1, never reused (SPEC §3.2)
 * @property {number} defaultDurationSec  > 0; used when a routine slot doesn't override it
 * @property {TempoInfo | null} tempo  null when BPM is not meaningful
 * @property {boolean} archived  hidden by default and never randomly selected
 * @property {string} createdAt
 * @property {string} updatedAt
 */

/**
 * @typedef {object} TempoInfo
 * @property {number | null} startBpm
 * @property {number | null} targetBpm
 * @property {number | null} currentBpm  edited manually in the exercise form
 */

/**
 * @typedef {object} Attachment
 * @property {string} fileName  "practice-<exercise-id>-<n>.pdf" (SPEC §3.2); unique, acts as the attachment's id
 * @property {string} label  e.g. "Written out"; defaults to the original upload's file name
 */

/**
 * An ordered list of slots. A routine of only filter slots is informally a "template".
 * @typedef {object} Routine
 * @property {string} id
 * @property {string} name
 * @property {string} description
 * @property {Slot[]} slots  ordered; may be empty while editing
 * @property {string} createdAt
 * @property {string} updatedAt
 */

/** @typedef {FixedSlot | FilterSlot} Slot */

/**
 * @typedef {object} FixedSlot
 * @property {string} id
 * @property {'fixed'} kind
 * @property {string} exerciseId
 * @property {number | null} durationSec  null → exercise.defaultDurationSec
 */

/**
 * @typedef {object} FilterSlot
 * @property {string} id
 * @property {'filter'} kind
 * @property {TagFilter} filter
 * @property {number | null} durationSec  null → the selected exercise's defaultDurationSec
 * @property {string} [label]  optional display name, e.g. "Tone warm-up"
 */

/**
 * At least one of allOf/anyOf must be non-empty.
 * @typedef {object} TagFilter
 * @property {string[]} allOf  exercise must have every tag
 * @property {string[]} anyOf  exercise must have at least one (ignored if empty)
 * @property {string[]} noneOf  exercise must have none
 */

/**
 * A resolved snapshot of exercises to practise; later routine edits never change it.
 * @typedef {object} Session
 * @property {string} id
 * @property {string | null} routineId  null for ad-hoc sessions; may dangle after the routine is deleted
 * @property {string} name  defaults to routine name + date
 * @property {'planned' | 'in_progress' | 'completed' | 'stopped'} status
 * @property {SessionItem[]} items
 * @property {string} createdAt
 * @property {string | null} startedAt
 * @property {string | null} endedAt
 */

/**
 * @typedef {object} SessionItem
 * @property {string} id
 * @property {string | null} slotId  slot it was resolved from, if any
 * @property {string | null} exerciseId  null only if the slot could not be resolved
 * @property {number} plannedDurationSec
 * @property {number} actualDurationSec  practised time excluding pauses; 0 until played
 * @property {'pending' | 'active' | 'done' | 'incomplete' | 'unresolved'} status
 */

/**
 * One exercise actually practised. Written whenever an item ends with actualDurationSec > 0.
 * @typedef {object} LogEntry
 * @property {string} id
 * @property {string} exerciseId
 * @property {string} sessionId  the session it was practised in ("practise this now" creates one too)
 * @property {string} startedAt
 * @property {number} durationSec  actual time spent, > 0
 * @property {number | null} bpmReached  added afterwards, in the log view
 * @property {string} note  added afterwards, in the log view; may be empty
 */

export { };
