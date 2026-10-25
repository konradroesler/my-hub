// The app's only way to persist anything: a thin wrapper over store() in base.js. See SPEC §3.
// Never call fetch on /api/* directly and never keep app data in localStorage.
import {STORE_KEY, SCHEMA_VERSION} from './config.js';
import {TAGS} from './tags.js';

/** @typedef {import('./types.js').DataDocument} DataDocument */

/** @returns {DataDocument} */
export const emptyDocument = () => ({schemaVersion: SCHEMA_VERSION, exercises: [], routines: [], sessions: [], log: []});

// doc is data.practice (or the empty document on first run); change it in place, then call persist().
// persist() loads data.json, sets data.practice = doc and saves the whole file, queued. If the hub
// was offline on page load it refuses to write (doc holds defaults then) and shows "hub offline".
/** @type {[DataDocument, () => void]} */
export const [doc, persist] = await store(STORE_KEY, emptyDocument());

// Migrates older documents step by step (SPEC §4.1).
// 1 → 2: version 1 kept user-made tags in doc.tags; version 2 uses the fixed scheme (SPEC §11). Each
// old tag becomes the scheme tag of the same name (ignoring case), if there is one; the others are
// dropped from exercises and routine filters. A filter slot left without + or ~ tags is flagged in the editor.
// 2 → 3: PDF attachments are replaced by an empty snippet. Their files stay in the hub's attachments
// folder, untouched.
// 3 → 4: tempo {startBpm, targetBpm, currentBpm} becomes suggestedBpm, the lowest of them (conservative).
// 4 → 5: every exercise gets tools: {} (no tools open by default).
function migrate() {
	if (doc.schemaVersion >= SCHEMA_VERSION) return false;
	if (doc.schemaVersion < 2) {
		const byName = new Map(TAGS.map(t => [t.name.toLowerCase(), t.id]));
		const toScheme = new Map((doc.tags ?? []).map(t => [t.id, byName.get(t.name.trim().toLowerCase())]));
		const convert = ids => [...new Set(ids.map(id => toScheme.get(id)).filter(Boolean))];
		for (const ex of doc.exercises) ex.tagIds = convert(ex.tagIds);
		for (const r of doc.routines) {
			for (const s of r.slots) if (s.kind === 'filter') for (const k of ['allOf', 'anyOf', 'noneOf']) s.filter[k] = convert(s.filter[k]);
		}
		delete doc.tags;
	}
	if (doc.schemaVersion < 3) {
		for (const ex of doc.exercises) {
			delete ex.attachments;
			delete ex.nextAttachmentNumber;
			ex.snippet = '';
		}
	}
	if (doc.schemaVersion < 4) {
		for (const ex of doc.exercises) {
			const bpms = Object.values(ex.tempo ?? {}).filter(v => v != null);
			ex.suggestedBpm = bpms.length ? Math.min(...bpms) : null;
			delete ex.tempo;
		}
	}
	if (doc.schemaVersion < 5) {
		for (const ex of doc.exercises) ex.tools ??= {};
	}
	doc.schemaVersion = SCHEMA_VERSION;
	return true;
}
if (migrate()) persist();

export const newId = () => crypto.randomUUID();
// ISO 8601 UTC without milliseconds, e.g. "2026-10-20T14:57:00Z"; of `ms` (a Date.now() value) if given
export const now = (ms = Date.now()) => new Date(ms).toISOString().replace(/\.\d+Z$/, 'Z');
