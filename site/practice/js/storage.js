// The app's only way to persist anything: a thin wrapper over the hub helpers in base.js
// (store, load, saveAttachment, loadAttachment, deleteAttachment, listAttachments, hubOffline).
// See SPEC §3. Never call fetch on /api/* directly and never keep app data in localStorage.
import {STORE_KEY, SCHEMA_VERSION, ATTACHMENT_NAME, PDF_TYPE} from './config.js';
import {TAGS} from './tags.js';

/** @typedef {import('./types.js').DataDocument} DataDocument */

/** @returns {DataDocument} */
export const emptyDocument = () => ({schemaVersion: SCHEMA_VERSION, exercises: [], routines: [], sessions: [], log: []});

// doc is data.practice (or the empty document on first run); change it in place, then call persist().
// persist() loads data.json, sets data.practice = doc and saves the whole file, queued. If the hub
// was offline on page load it refuses to write (doc holds defaults then) and shows "hub offline".
/** @type {[DataDocument, () => void]} */
export const [doc, persist] = await store(STORE_KEY, emptyDocument());

// Version 1 kept user-made tags in doc.tags; version 2 uses the fixed scheme (SPEC §11). Each old tag
// becomes the scheme tag of the same name (ignoring case), if there is one; the others are dropped
// from exercises and routine filters. A filter slot left without + or ~ tags is flagged in the editor.
function migrate() {
	if (doc.schemaVersion >= SCHEMA_VERSION) return false;
	const byName = new Map(TAGS.map(t => [t.name.toLowerCase(), t.id]));
	const toScheme = new Map((doc.tags ?? []).map(t => [t.id, byName.get(t.name.trim().toLowerCase())]));
	const convert = ids => [...new Set(ids.map(id => toScheme.get(id)).filter(Boolean))];
	for (const ex of doc.exercises) ex.tagIds = convert(ex.tagIds);
	for (const r of doc.routines) {
		for (const s of r.slots) if (s.kind === 'filter') for (const k of ['allOf', 'anyOf', 'noneOf']) s.filter[k] = convert(s.filter[k]);
	}
	delete doc.tags;
	doc.schemaVersion = SCHEMA_VERSION;
	return true;
}
if (migrate()) persist();

export const newId = () => crypto.randomUUID();
// ISO 8601 UTC without milliseconds, e.g. "2026-10-20T14:57:00Z"; of `ms` (a Date.now() value) if given
export const now = (ms = Date.now()) => new Date(ms).toISOString().replace(/\.\d+Z$/, 'Z');

// --- attachments ------------------------------------------------------------
// Write order (SPEC §3.4): upload files before saving doc; save doc before deleting files.

export const attachmentName = (exerciseId, n) => `practice-${exerciseId}-${n}.pdf`;
export const isPdf = file => file.type === PDF_TYPE && /\.pdf$/i.test(file.name);

function checkName(name) {
	if (!ATTACHMENT_NAME.test(name)) throw new Error(`invalid attachment name: ${name}`);
}

// Runs a hub request; on failure shows the "hub offline" notice and rethrows. Only a successful
// persist() hides the notice again: a working attachment request doesn't mean unsaved data got saved.
async function hub(request) {
	try {return await request();}
	catch (e) {hubOffline(true); throw e;}
}

/** Uploads a PDF as `name`, replacing any existing file. @param {string} name @param {File} file */
export async function uploadPdf(name, file) {
	checkName(name);
	if (!isPdf(file)) throw new Error(`not a PDF: ${file.name}`);
	await hub(() => saveAttachment(name, file));
}

/** Object URL for showing a PDF in an <iframe>; revoke it with URL.revokeObjectURL when done. */
export async function pdfUrl(name) {
	checkName(name);
	return URL.createObjectURL(await hub(() => loadAttachment(name)));
}

/** Deletes a PDF. A file that is already gone counts as success (SPEC §3.4). */
export async function deletePdf(name) {
	checkName(name);
	await hub(async () => {
		try {await deleteAttachment(name);}
		catch (e) {if (e.status !== 404) throw e;}
	});
}

/**
 * This app's attachment files that no exercise refers to, neither in data.json as it is now on the
 * hub nor in this page's `doc`. SPEC §3.4 tolerates them; they're deleted only by hand.
 */
export async function unusedPdfs() {
	const [data, names] = await hub(() => Promise.all([load(), listAttachments()]));
	const used = new Set([...(data[STORE_KEY]?.exercises ?? []), ...doc.exercises].flatMap(ex => ex.attachments.map(a => a.fileName)));
	return names.filter(name => ATTACHMENT_NAME.test(name) && !used.has(name));
}
