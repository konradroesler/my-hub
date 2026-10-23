// Exercise import (SPEC §12): a JSON file of exercises, checked, previewed, and saved in one go.
// A modal dialog like the exercise form; closing it imports nothing.
import {doc, persist, newId, now} from './storage.js';
import {DEFAULT_DURATION_SEC} from './config.js';
import {findTag, tagChips} from './tags.js';
import {closeOnBackdrop} from './modal.js';
import {esc, fmtDuration, parseDuration, plural} from './util.js';

const FORMAT = 'practice-exercises', VERSION = 1;
const FIELDS = ['name', 'description', 'focusOn', 'tags', 'duration', 'tempo', 'snippet'];
const TEMPO_FIELDS = {start: 'startBpm', target: 'targetBpm', current: 'currentBpm'};

/**
 * One exercise of the input: `exercise` holds the checked fields if it can be imported.
 * @typedef {{label: string, errors: string[], warnings: string[], duplicate?: boolean,
 *   exercise?: {name: string, description: string, focusOn: string[], tagIds: string[], defaultDurationSec: number, tempo: import('./types.js').TempoInfo | null, snippet: string}}} Entry
 */

// The checked input: an error for the whole input, or one entry per exercise; null while empty.
/** @type {{error: string} | {entries: Entry[]} | null} */
let parsed = null;
let onImported = null;
const dialog = $('importDialog');

/** Opens the import dialog; `done(count)` runs after exercises were imported. */
export function openImport(done) {
	onImported = done;
	parsed = null;
	$('impFileName').textContent = '';
	$('impDuplicates').checked = false;
	render();
	dialog.showModal();
}

closeOnBackdrop(dialog);
$('impCancel').addEventListener('click', () => dialog.close());

// --- reading ------------------------------------------------------------------

/** Checks the file's text (SPEC §12.1, §12.3). */
function readImport(text) {
	let data;
	try {data = JSON.parse(text);}
	catch {return {error: "the file isn't valid JSON"};}
	if (!Array.isArray(data)) {
		if (data?.format != null && data.format !== FORMAT) return {error: `"format" must be "${FORMAT}"`};
		if (data?.version != null && data.version !== VERSION) return {error: `version ${data.version} isn't supported, only ${VERSION}`};
		data = data?.exercises;
		if (!Array.isArray(data)) return {error: 'no "exercises" list found'};
	}
	// Duplicates: the name of an existing exercise, or of one earlier in the input (ignoring case).
	const names = new Set(doc.exercises.map(ex => ex.name.toLowerCase()));
	return {entries: data.map((raw, i) => {
		const entry = checkExercise(raw, i);
		if (entry.exercise) {
			const key = entry.exercise.name.toLowerCase();
			entry.duplicate = names.has(key);
			names.add(key);
		}
		return entry;
	})};
}

/** @returns {Entry} */
function checkExercise(raw, i) {
	const errors = [], warnings = [];
	const isObject = v => v != null && typeof v === 'object' && !Array.isArray(v);
	const name = typeof raw?.name === 'string' ? raw.name.trim() : '';
	const label = name || `exercise ${i + 1}`;
	if (!isObject(raw)) return {label, errors: ['not an object'], warnings};
	if (!name) errors.push('no name');

	let description = '';
	if (typeof raw.description === 'string') description = raw.description.trim();
	else if (raw.description != null) warnings.push("description isn't text; left out");

	const focus = typeof raw.focusOn === 'string' ? [raw.focusOn] : Array.isArray(raw.focusOn) ? raw.focusOn : [];
	if (raw.focusOn != null && !focus.length && !Array.isArray(raw.focusOn)) warnings.push("focusOn isn't a list of points; left out");
	const focusOn = focus.filter(f => typeof f === 'string').map(f => f.trim()).filter(Boolean);

	const tagIds = [], unknown = [];
	for (const t of Array.isArray(raw.tags) ? raw.tags : raw.tags == null ? [] : [raw.tags]) {
		const tag = typeof t === 'string' ? findTag(t) : undefined;
		if (!tag) unknown.push(typeof t === 'string' ? `"${t}"` : JSON.stringify(t));
		else if (!tagIds.includes(tag.id)) tagIds.push(tag.id);
	}
	if (unknown.length) warnings.push(`unknown ${unknown.length > 1 ? 'tags' : 'tag'} left out: ${unknown.join(', ')}`);

	let sec = DEFAULT_DURATION_SEC;
	if (raw.duration == null) warnings.push(`no duration; ${fmtDuration(sec)} used`);
	else {
		sec = typeof raw.duration === 'number' ? raw.duration : typeof raw.duration === 'string' ? parseDuration(raw.duration) : NaN;
		if (!(Number.isInteger(sec) && sec > 0)) errors.push(`duration ${JSON.stringify(raw.duration)} isn't valid: use "m:ss" or a number of seconds, longer than 0`);
	}

	let tempo = null;
	if (isObject(raw.tempo)) {
		tempo = {startBpm: null, targetBpm: null, currentBpm: null};
		for (const [k, v] of Object.entries(raw.tempo)) {
			if (!TEMPO_FIELDS[k]) warnings.push(`unknown tempo field ignored: ${k}`);
			else if (Number.isInteger(v) && v > 0) tempo[TEMPO_FIELDS[k]] = v;
			else if (v != null) warnings.push(`tempo ${k} ${JSON.stringify(v)} isn't a positive whole number; left out`);
		}
		if (Object.values(tempo).every(v => v === null)) tempo = null;
	} else if (raw.tempo != null) warnings.push("tempo isn't an object like {\"start\": 60}; left out");

	let snippet = '';
	if (typeof raw.snippet === 'string') snippet = raw.snippet.trim();
	else if (raw.snippet != null) warnings.push("snippet isn't text; left out");

	const extra = Object.keys(raw).filter(k => !FIELDS.includes(k));
	if (extra.length) warnings.push(`unknown ${extra.length > 1 ? 'fields' : 'field'} ignored: ${extra.join(', ')}`);

	if (errors.length) return {label, errors, warnings};
	return {label, errors, warnings, exercise: {name, description, focusOn, tagIds, defaultDurationSec: sec, tempo, snippet}};
}

// Choosing another file replaces the previous one.
$('impFile').addEventListener('change', async () => {
	const file = $('impFile').files[0];
	$('impFile').value = '';
	if (!file) return;
	$('impFileName').textContent = file.name;
	try {parsed = readImport(await file.text());}
	catch {parsed = {error: "the file couldn't be read"};}
	render();
});

// --- preview and saving -------------------------------------------------------

const willImport = e => !!e.exercise && (!e.duplicate || $('impDuplicates').checked);

function render() {
	const p = parsed;
	Object.assign($('impError'), {textContent: p?.error ?? '', hidden: !p?.error});
	const entries = p?.entries ?? [];
	const count = entries.filter(willImport).length;
	const failed = entries.filter(e => !e.exercise).length, dups = entries.filter(e => e.exercise && e.duplicate).length;
	const warned = entries.filter(e => willImport(e) && e.warnings.length).length;
	$('impSummary').textContent = !p?.entries ? '' : [
		`${plural(count, 'exercise')} to import`,
		failed && `${failed} with errors`,
		dups && `${dups} already ${dups > 1 ? 'exist' : 'exists'}`,
		warned && `${warned} with warnings`,
	].filter(Boolean).join(' · ');
	$('impDupRow').hidden = !dups;
	$('impPreview').innerHTML = p?.entries && !entries.length ? '<p class="empty">no exercises in the list</p>' : entries.map(e => {
		const status = !e.exercise ? '<span class="badge warn">error · not imported</span>'
			: e.duplicate ? `<span class="badge">${willImport(e) ? 'name exists · imported anyway' : 'name exists · skipped'}</span>`
			: '<span class="badge">new</span>';
		const notes = [...e.errors.map(m => `<li class="error">${esc(m)}</li>`), ...e.warnings.map(m => `<li>${esc(m)}</li>`)].join('');
		return `
		<div class="improw${willImport(e) ? '' : ' skip'}">
			<span class="exname">${esc(e.label)}</span>
			<span class="exmeta">${status}${e.exercise ? `<span class="dur">${fmtDuration(e.exercise.defaultDurationSec)}</span>` : ''}</span>
			${e.exercise?.tagIds.length ? `<span class="tags">${tagChips(e.exercise.tagIds)}</span>` : ''}
			${notes ? `<ul class="impnotes">${notes}</ul>` : ''}
		</div>`;
	}).join('');
	$('impGo').disabled = !count;
	$('impGo').textContent = count ? `import ${plural(count, 'exercise')}` : 'import';
}

$('impDuplicates').addEventListener('change', render);

// Adds the exercises with one save (SPEC §12.4); existing exercises are never changed.
$('impForm').addEventListener('submit', e => {
	e.preventDefault();
	const entries = parsed?.entries?.filter(willImport) ?? [];
	if (!entries.length) return;
	const t = now();
	for (const {exercise: x} of entries) {
		doc.exercises.push({
			id: newId(), name: x.name, description: x.description, focusOn: x.focusOn, tagIds: x.tagIds, snippet: x.snippet,
			defaultDurationSec: x.defaultDurationSec, tempo: x.tempo, archived: false, createdAt: t, updatedAt: t,
		});
	}
	persist();
	dialog.close();
	onImported?.(entries.length);
});
