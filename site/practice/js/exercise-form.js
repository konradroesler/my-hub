// Exercise create/edit form (SPEC §5.1, §5.2) with PDF attachments (SPEC §3.2, §3.4), shown as a
// modal dialog over the current view. Cancel, a click on the backdrop, Escape and navigation
// (back button) all close the dialog without saving.
// PDFs are uploaded as soon as they're picked, so a new exercise gets its id when the form opens.
// Save: data.json is written after the uploads, then removed PDFs are deleted. Closing the form
// without saving deletes the PDFs uploaded during this edit (best effort).
import {doc, persist, newId, now, attachmentName, isPdf, uploadPdf, deletePdf} from './storage.js';
import {DEFAULT_DURATION_SEC} from './config.js';
import {sortedTags, tagClass, tagById, tagByName, createTag} from './tags.js';
import {esc} from './util.js';

/** @typedef {import('./types.js').Exercise} Exercise */

// The open form; a new object each time it opens, so late uploads can tell it was closed.
/** @type {{isNew: boolean, draft: Exercise, uploaded: string[], removed: string[], uploading: number, dirty: boolean, saved: boolean, closed: boolean} | null} */
let F = null;
const dialog = $('exDialog');

/** Opens the form for exercise `id`, or for a new exercise. */
export function openForm(id) {
	const ex = id && doc.exercises.find(e => e.id === id);
	if (id && !ex) return;
	F = {
		isNew: !ex,
		draft: ex ? structuredClone(ex) : {
			id: newId(), name: '', description: '', focusOn: [''], tagIds: [], attachments: [], nextAttachmentNumber: 1,
			defaultDurationSec: DEFAULT_DURATION_SEC, tempo: null, archived: false, createdAt: '', updatedAt: '',
		},
		uploaded: [], removed: [], uploading: 0, dirty: false, saved: false, closed: false,
	};
	const d = F.draft;
	$('fTitle').textContent = F.isNew ? 'new exercise' : 'edit exercise';
	$('fName').value = d.name;
	$('fDesc').value = d.description;
	$('fMin').value = Math.floor(d.defaultDurationSec / 60);
	$('fSec').value = d.defaultDurationSec % 60;
	$('fStart').value = d.tempo?.startBpm ?? '';
	$('fTarget').value = d.tempo?.targetBpm ?? '';
	$('fCurrent').value = d.tempo?.currentBpm ?? '';
	$('fTagName').value = '';
	renderFocus();
	renderTagPicker();
	renderAtts();
	showErrors([]);
	dialog.showModal();
	dialog.scrollTop = 0;
	$('fName').focus();
}

// Runs once whenever the form closes, however that happened.
function cleanup() {
	const f = F;
	if (!f) return;
	f.closed = true;
	F = null;
	if (!f.saved) for (const name of f.uploaded) deletePdf(name).catch(() => { });
}

dialog.addEventListener('close', cleanup);
// A click on the backdrop lands on the <dialog> itself (the form fills it). Requiring the press to
// start there too keeps a text selection dragged out of the form from closing it.
let pressedBackdrop = false;
dialog.addEventListener('pointerdown', e => pressedBackdrop = e.target === dialog);
dialog.addEventListener('click', e => {
	if (pressedBackdrop && e.target === dialog) dialog.close();
});
addEventListener('hashchange', () => {if (dialog.open) dialog.close();});

function showErrors(errors) {
	$('fErrors').innerHTML = errors.map(e => `<li>${esc(e)}</li>`).join('');
	$('fErrors').hidden = !errors.length;
}

$('exForm').addEventListener('input', () => {if (F) F.dirty = true;});
addEventListener('beforeunload', e => {if (F?.dirty) e.preventDefault();});
addEventListener('pagehide', cleanup);

// --- focus points -----------------------------------------------------------
function renderFocus(focusIndex) {
	$('fFocus').innerHTML = F.draft.focusOn.map((s, i) => `
		<div class="listrow">
			<input type="text" value="${esc(s)}" data-focus="${i}" aria-label="Focus point ${i + 1}" placeholder="e.g. relaxed shoulders">
			<button type="button" class="icon" data-remove-focus="${i}" title="Remove point" aria-label="Remove point">×</button>
		</div>`).join('');
	if (focusIndex != null) $('fFocus').querySelector(`[data-focus="${focusIndex}"]`)?.focus();
}

$('fFocus').addEventListener('input', e => {
	const i = e.target.dataset.focus;
	if (i != null) F.draft.focusOn[i] = e.target.value;
});
// Enter adds a new point below instead of submitting the form.
$('fFocus').addEventListener('keydown', e => {
	const i = e.target.dataset.focus;
	if (e.key !== 'Enter' || i == null) return;
	e.preventDefault();
	F.draft.focusOn.splice(+i + 1, 0, '');
	renderFocus(+i + 1);
});
$('fFocus').addEventListener('click', e => {
	const i = e.target.closest('[data-remove-focus]')?.dataset.removeFocus;
	if (i == null) return;
	F.draft.focusOn.splice(i, 1);
	F.dirty = true;
	renderFocus();
});
$('fFocusAdd').addEventListener('click', () => {
	F.draft.focusOn.push('');
	renderFocus(F.draft.focusOn.length - 1);
});

// --- tags -------------------------------------------------------------------
function renderTagPicker() {
	$('fTags').innerHTML = sortedTags().map(t => `
		<button type="button" class="tag pick ${tagClass(t)}" data-tag="${t.id}" aria-pressed="${F.draft.tagIds.includes(t.id)}" title="${t.kind}">${esc(t.name)}</button>`).join('')
		|| '<span class="hint">no tags yet</span>';
}

$('fTags').addEventListener('click', e => {
	const id = e.target.closest('[data-tag]')?.dataset.tag;
	if (!id) return;
	const ids = F.draft.tagIds;
	if (ids.includes(id)) ids.splice(ids.indexOf(id), 1);
	else ids.push(id);
	F.dirty = true;
	renderTagPicker();
});

// Inline "create new tag": picks the existing tag if the name is taken (case-insensitive).
function addTag() {
	let tag = tagByName($('fTagName').value);
	if (!tag) {
		try {tag = createTag($('fTagName').value, $('fTagKind').value);}
		catch (err) {return showErrors([err.message]);}
		persist();
	}
	if (!F.draft.tagIds.includes(tag.id)) F.draft.tagIds.push(tag.id);
	$('fTagName').value = '';
	F.dirty = true;
	showErrors([]);
	renderTagPicker();
}

$('fTagAdd').addEventListener('click', addTag);
$('fTagName').addEventListener('keydown', e => {
	if (e.key !== 'Enter') return;
	e.preventDefault();
	addTag();
});

// --- attachments ------------------------------------------------------------
function renderAtts() {
	$('fAtts').innerHTML = F.draft.attachments.map(a => `
		<div class="listrow" data-file="${a.fileName}">
			<span aria-hidden="true">📄</span>
			<input type="text" value="${esc(a.label)}" data-label aria-label="PDF label">
			<button type="button" class="icon" data-remove-file title="Remove PDF" aria-label="Remove PDF">×</button>
		</div>`).join('');
	$('fUploading').textContent = F.uploading ? `uploading ${F.uploading}…` : '';
	$('fSave').disabled = F.uploading > 0;
}

const attachmentOf = el => F.draft.attachments.find(a => a.fileName === el.closest('[data-file]').dataset.file);

$('fAtts').addEventListener('input', e => {
	if (e.target.matches('[data-label]')) attachmentOf(e.target).label = e.target.value;
});
// The file itself is deleted only after the next successful save (SPEC §3.4).
$('fAtts').addEventListener('click', e => {
	if (!e.target.closest('[data-remove-file]')) return;
	const a = attachmentOf(e.target);
	F.draft.attachments.splice(F.draft.attachments.indexOf(a), 1);
	F.removed.push(a.fileName);
	F.dirty = true;
	renderAtts();
});

$('fFile').addEventListener('change', async () => {
	const files = [...$('fFile').files];
	$('fFile').value = '';
	const f = F, errors = [];
	const rejected = files.filter(file => !isPdf(file));
	if (rejected.length) errors.push(`only PDF files can be attached: ${rejected.map(file => file.name).join(', ')}`);
	const pdfs = files.filter(isPdf);
	f.uploading += pdfs.length;
	f.dirty = true;
	showErrors(errors);
	renderAtts();
	for (const file of pdfs) {
		if (f.closed) break;
		// Numbers are never reused (SPEC §3.2); the counter is saved with the exercise.
		const name = attachmentName(f.draft.id, f.draft.nextAttachmentNumber++);
		try {
			await uploadPdf(name, file);
			if (f.closed) deletePdf(name).catch(() => { });  // form was left meanwhile
			else {
				f.uploaded.push(name);
				f.draft.attachments.push({fileName: name, label: file.name});
			}
		} catch {errors.push(`couldn't upload ${file.name}`);}
		f.uploading--;
		if (!f.closed) {
			showErrors(errors);
			renderAtts();
		}
	}
});

// --- save / cancel ----------------------------------------------------------
// Empty → null; anything else must be a whole number (checked by the caller).
const numberOrNull = el => el.validity.badInput ? NaN : el.value.trim() === '' ? null : Number(el.value);
const isWhole = v => Number.isInteger(v) && v >= 0;

$('exForm').addEventListener('submit', async e => {
	e.preventDefault();
	const f = F;
	if (!f || f.uploading) return;
	const errors = [];

	const name = $('fName').value.trim();
	if (!name) errors.push('name is required');

	const min = numberOrNull($('fMin')) ?? 0, sec = numberOrNull($('fSec')) ?? 0;
	if (!isWhole(min) || !isWhole(sec)) errors.push('duration: minutes and seconds must be whole numbers');
	else if (min * 60 + sec <= 0) errors.push('duration must be longer than 0');

	const bpm = {};
	for (const [key, id, label] of [['startBpm', 'fStart', 'start'], ['targetBpm', 'fTarget', 'target'], ['currentBpm', 'fCurrent', 'current']]) {
		bpm[key] = numberOrNull($(id));
		if (bpm[key] !== null && !(isWhole(bpm[key]) && bpm[key] > 0)) errors.push(`${label} bpm must be a positive whole number`);
	}

	showErrors(errors);
	if (errors.length) return;

	const d = f.draft, t = now();
	Object.assign(d, {
		name,
		description: $('fDesc').value.trim(),
		focusOn: d.focusOn.map(s => s.trim()).filter(Boolean),
		tagIds: d.tagIds.filter(tagById),
		defaultDurationSec: min * 60 + sec,
		tempo: Object.values(bpm).every(v => v === null) ? null : bpm,
		updatedAt: t,
	});
	for (const a of d.attachments) a.label = a.label.trim() || a.fileName;
	const i = doc.exercises.findIndex(ex => ex.id === d.id);
	if (i < 0) {
		d.createdAt = t;
		doc.exercises.push(d);
	} else doc.exercises[i] = d;

	f.saved = true;
	dialog.close();
	// show the saved exercise: navigate to it, or re-render it if it's already the current view
	const target = '#exercise/' + d.id;
	if (location.hash === target) dispatchEvent(new HashChangeEvent('hashchange'));
	else location.hash = target;
	if (await persist()) for (const name of f.removed) deletePdf(name).catch(() => { });
});

$('fCancel').addEventListener('click', () => dialog.close());
