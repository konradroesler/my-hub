// Exercise create/edit form (SPEC §5.1, §5.2), shown as a modal dialog over the current view.
// Cancel, a click on the backdrop, Escape and navigation (back button) all close the dialog
// without saving. The snippet is typed as ABC text; there is no preview.
import {doc, persist, newId, now} from '../model/storage.js';
import {DEFAULT_DURATION_SEC} from '../model/config.js';
import {TAGS, DIMENSIONS, tagClass, tagById} from '../model/tags.js';
import {TOOLS} from '../tools/registry.js';
import {closeOnBackdrop} from './modal.js';
import {esc} from '../ui/util.js';

/** @typedef {import('../model/types.js').Exercise} Exercise */

// The open form.
/** @type {{isNew: boolean, draft: Exercise, dirty: boolean} | null} */
let F = null;
const dialog = $('exDialog');

/** Opens the form for exercise `id`, or for a new exercise. */
export function openForm(id) {
	const ex = id && doc.exercises.find(e => e.id === id);
	if (id && !ex) return;
	F = {
		isNew: !ex,
		draft: ex ? structuredClone(ex) : {
			id: newId(), name: '', description: '', focusOn: [''], tagIds: [], snippet: '', tools: {},
			defaultDurationSec: DEFAULT_DURATION_SEC, suggestedBpm: null, archived: false, createdAt: '', updatedAt: '',
		},
		dirty: false,
	};
	const d = F.draft;
	$('fTitle').textContent = F.isNew ? 'new exercise' : 'edit exercise';
	$('fName').value = d.name;
	$('fDesc').value = d.description;
	$('fMin').value = Math.floor(d.defaultDurationSec / 60);
	$('fSec').value = d.defaultDurationSec % 60;
	$('fBpm').value = d.suggestedBpm ?? '';
	$('fSnippet').value = d.snippet;
	renderFocus();
	renderTagPicker();
	renderTools();
	showErrors([]);
	dialog.showModal();
	dialog.scrollTop = 0;
	$('fName').focus();
}

dialog.addEventListener('close', () => F = null);
closeOnBackdrop(dialog);

function showErrors(errors) {
	$('fErrors').innerHTML = errors.map(e => `<li>${esc(e)}</li>`).join('');
	$('fErrors').hidden = !errors.length;
}

$('exForm').addEventListener('input', () => {if (F) F.dirty = true;});
addEventListener('beforeunload', e => {if (F?.dirty) e.preventDefault();});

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
// The tags of the fixed scheme (SPEC §11), one group per dimension; several per dimension are fine.
function renderTagPicker() {
	$('fTags').innerHTML = DIMENSIONS.map(d => `
		<div class="tagdim">
			<span class="group">${d.name}</span>
			<div class="tags">${TAGS.filter(t => t.dimension === d.id).map(t => `
				<button type="button" class="tag pick ${tagClass(t)}" data-tag="${t.id}" aria-pressed="${F.draft.tagIds.includes(t.id)}">${esc(t.name)}</button>`).join('')}
			</div>
		</div>`).join('');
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

// --- tools ------------------------------------------------------------------
// One checkbox per practice tool (SPEC §13): checked tools open at item start, with the settings
// below the checkbox. An unchecked tool's fields are only hidden, so unticking and ticking keeps them.
function renderTools() {
	$('fTools').innerHTML = TOOLS.map(t => {
		const on = t.id in F.draft.tools;
		return `
		<div class="tooldefault" data-tooldef="${t.id}">
			<label class="check"><input type="checkbox" data-tool-on${on ? ' checked' : ''}> ${esc(t.label)}</label>
			<div class="toolfields" ${on ? '' : 'hidden'}>${t.formFields(F.draft.tools[t.id] ?? {})}</div>
		</div>`;
	}).join('');
}

$('fTools').addEventListener('change', e => {
	const box = e.target.closest('[data-tool-on]');
	if (box) box.closest('[data-tooldef]').querySelector('.toolfields').hidden = !box.checked;
});

// The checked tools' settings, read and validated by each tool.
function readTools(errors) {
	const tools = {};
	for (const t of TOOLS) {
		const el = $('fTools').querySelector(`[data-tooldef="${t.id}"]`);
		if (!el.querySelector('[data-tool-on]').checked) continue;
		const r = t.validate(t.readForm(el.querySelector('.toolfields')));
		errors.push(...r.errors.map(e => `${t.label}: ${e}`));
		if (r.settings) tools[t.id] = r.settings;
	}
	return tools;
}

// --- save / cancel ----------------------------------------------------------
// Empty → null; anything else must be a whole number (checked by the caller).
const numberOrNull = el => el.validity.badInput ? NaN : el.value.trim() === '' ? null : Number(el.value);
const isWhole = v => Number.isInteger(v) && v >= 0;

$('exForm').addEventListener('submit', e => {
	e.preventDefault();
	const f = F;
	if (!f) return;
	const errors = [];

	const name = $('fName').value.trim();
	if (!name) errors.push('name is required');

	const min = numberOrNull($('fMin')) ?? 0, sec = numberOrNull($('fSec')) ?? 0;
	if (!isWhole(min) || !isWhole(sec)) errors.push('duration: minutes and seconds must be whole numbers');
	else if (min * 60 + sec <= 0) errors.push('duration must be longer than 0');

	const bpm = numberOrNull($('fBpm'));
	if (bpm !== null && !(isWhole(bpm) && bpm > 0)) errors.push('bpm must be a positive whole number');

	const tools = readTools(errors);

	showErrors(errors);
	if (errors.length) return;

	const d = f.draft, t = now();
	Object.assign(d, {
		name,
		description: $('fDesc').value.trim(),
		focusOn: d.focusOn.map(s => s.trim()).filter(Boolean),
		tagIds: d.tagIds.filter(tagById),  // drops ids that are no longer in the scheme
		defaultDurationSec: min * 60 + sec,
		suggestedBpm: bpm,
		snippet: $('fSnippet').value.trim(),
		tools,  // only known tools; ids of removed tools are dropped
		updatedAt: t,
	});
	const i = doc.exercises.findIndex(ex => ex.id === d.id);
	if (i < 0) {
		d.createdAt = t;
		doc.exercises.push(d);
	} else doc.exercises[i] = d;

	dialog.close();
	// show the saved exercise: navigate to it, or re-render it if it's already the current view
	const target = '#exercise/' + d.id;
	if (location.hash === target) dispatchEvent(new HashChangeEvent('hashchange'));
	else location.hash = target;
	persist();
});

$('fCancel').addEventListener('click', () => dialog.close());
