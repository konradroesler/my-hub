// App constants. There is no settings UI (SPEC §10); change defaults here.

// Top-level key of this app in the hub's data.json. No other key is ever read or written.
export const STORE_KEY = 'practice';
export const SCHEMA_VERSION = 1;

// Attachment file names: practice-<exercise-id>-<n>.pdf (SPEC §3.2). The server doesn't check
// this, so every attachment call is validated against it first (SPEC §3.3).
export const ATTACHMENT_NAME = /^practice-[0-9a-f-]{36}-[1-9][0-9]*\.pdf$/;
export const PDF_TYPE = 'application/pdf';

// Tag colours are names of tints in site/theme.css (and classes in site/base.css), never raw colours,
// so they follow the light/dark theme. Stored in Tag.color; no colour = neutral chip.
export const TAG_COLORS = ['lav', 'sage', 'peach', 'rose', 'sky', 'butter'];

// Prefilled default duration in the new-exercise form.
export const DEFAULT_DURATION_SEC = 5 * 60;

// Shown instead of a session item's exercise when that exercise was hard-deleted later (SPEC §4.5).
export const DELETED_EXERCISE = 'This exercise has been deleted.';

// While a session runs, its progress is saved this often, so a page reload loses at most this much (SPEC §7.4).
export const CHECKPOINT_SEC = 15;
