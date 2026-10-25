// App constants. There is no settings UI (SPEC §10); change defaults here.

// Top-level key of this app in the hub's data.json. No other key is ever read or written.
export const STORE_KEY = 'practice';
// 2: tags come from TAG_SCHEME instead of being stored; 3: an ABC snippet instead of PDF
// attachments; 4: one suggested bpm instead of start/target/current; 5: each exercise has its default
// practice tools (storage.js migrates older versions).
export const SCHEMA_VERSION = 5;

// The tagging scheme (SPEC §11): fixed dimensions and their values, in display order. Tags can't be
// created or edited in the app. A tag's id is "<dimension>:<value as a slug>" (e.g. "skill:time-rhythm")
// and is stored in exercises and routine filters, so renaming a value drops it from them: add values,
// but don't rename them. `tint` is the chip colour of the dimension, a tint name from site/theme.css.
export const TAG_SCHEME = [
	{id: 'skill', name: 'skill area', tint: 'sage', values: ['technique', 'tone', 'intonation', 'time/rhythm', 'harmony', 'ear', 'vocabulary', 'improvisation', 'reading']},
	{id: 'material', name: 'material', tint: 'lav', values: ['scale', 'arpeggio', 'guide tones', 'enclosure', 'digital pattern', 'approach notes', 'interval study', 'long tones', 'rhythmic figure']},
	{id: 'level', name: 'level', tint: 'peach', values: ['beginner', 'intermediate', 'advanced']},
	{id: 'instrument', name: 'instrument', tint: 'sky', values: ['general', 'flute', 'clarinet', 'saxophone', 'trumpet', 'trombone', 'violin', 'cello', 'piano', 'guitar', 'bass', 'drums', 'voice']},
];

// Prefilled default duration in the new-exercise form.
export const DEFAULT_DURATION_SEC = 15 * 60;

// Shown instead of a session item's exercise when that exercise was hard-deleted later (SPEC §4.5).
export const DELETED_EXERCISE = 'This exercise has been deleted.';

// While a session runs, its progress is saved this often, so a page reload loses at most this much (SPEC §7.4).
export const CHECKPOINT_SEC = 15;
