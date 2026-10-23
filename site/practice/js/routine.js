// Routine editor (SPEC §6.1): name, description, and the ordered slots, each either a fixed
// exercise or a tag filter, with an optional duration override; the estimated total; adding
// exercises and filter slots; editing a filter slot and fixing it to one of its candidates.
// Every change is saved at once. Also start (via the session review), duplicate and delete.
import {doc, persist, newId, now} from './storage.js';
import {exerciseById, routineById, slotProblem, slotEstimate, routineDuration, fmtEstimate, candidates, identicalFilters} from './session.js';
import {emptyFilter, filterEditor, bindFilterEditor, filterSummary, isValidSlotFilter} from './filter.js';
import {pickList} from './picker.js';
import {esc, fmtDuration, fmtDate, parseDuration, plural} from './util.js';

/** @typedef {import('./types.js').Routine} Routine */

/** @typedef {import('./types.js').Slot} Slot */

/** @type {Routine | null} */
let current = null;
let focusName = false;
// The open slot panel: editing the tags and label of a filter slot (slotId null: a new one), or
// fixing a filter slot to one of its candidates. One at a time; closed by any other slot change.
/** @type {{mode: 'filter', slotId: string | null, filter: import('./types.js').TagFilter, label: string, error: string} | {mode: 'fix', slotId: string} | null} */
let panel = null;

/** Creates an empty routine and opens it with its name selected for typing. */
export function newRoutine() {
	const t = now();
	const r = {id: newId(), name: 'new routine', description: '', slots: [], createdAt: t, updatedAt: t};
	doc.routines.push(r);
	persist();
	focusName = true;
	location.hash = '#routine/' + r.id;
}

export function renderRoutine(id) {
	const r = current = routineById(id) ?? null;
	$('rtSlotsCard').hidden = !r;
	if (!r) {
		$('rtDetail').innerHTML = '<p class="empty">routine not found · <a href="#routines">back to routines</a></p>';
		return;
	}
	$('rtDetail').innerHTML = `
		<input type="text" class="title" id="rtName" value="${esc(r.name)}" aria-label="Routine name">
		<textarea id="rtDesc" rows="2" placeholder="description" aria-label="Description">${esc(r.description)}</textarea>
		<p class="stamp" id="rtStamp"></p>
		<p class="error" id="rtDetailError" hidden></p>
		<div class="controls">
			<button class="pill sage" data-act="start">▶ start</button>
			<button class="pill" data-act="duplicate">duplicate</button>
			<button class="pill rose" data-act="delete">delete</button>
		</div>`;
	stamp();
	panel = null;
	$('rtSearch').value = '';
	$('rtAdded').textContent = '';
	showError('');
	renderSlots();
	renderPick();
	if (focusName) {
		focusName = false;
		$('rtName').select();
	}
}

const stamp = () => $('rtStamp').textContent = `created ${fmtDate(current.createdAt)} · updated ${fmtDate(current.updatedAt)}`;

function touch() {
	current.updatedAt = now();
	persist();
	stamp();
}

function showError(message, id = 'rtError') {
	for (const el of ['rtError', 'rtDetailError']) Object.assign($(el), {textContent: el === id ? message : '', hidden: el !== id || !message});
}

$('rtDetail').addEventListener('change', e => {
	const r = current;
	if (!r) return;
	if (e.target.id === 'rtName') {
		const name = e.target.value.trim();
		if (!name) {
			e.target.value = r.name;
			return showError('a routine needs a name', 'rtDetailError');
		}
		r.name = e.target.value = name;
	}
	if (e.target.id === 'rtDesc') r.description = e.target.value.trim();
	showError('');
	touch();
});

$('rtDetail').addEventListener('click', e => {
	const act = e.target.closest('button[data-act]')?.dataset.act, r = current;
	if (!act || !r) return;
	if (act === 'start') location.hash = '#review/' + r.id;
	if (act === 'duplicate') {
		const t = now();
		const copy = {...structuredClone(r), id: newId(), name: r.name + ' (copy)', createdAt: t, updatedAt: t};
		for (const slot of copy.slots) slot.id = newId();
		doc.routines.push(copy);
		persist();
		location.hash = '#routine/' + copy.id;
	}
	// Past sessions keep their now dangling routineId (SPEC §6.1).
	if (act === 'delete' && confirm(`Delete routine "${r.name}"? Past sessions are kept.`)) {
		doc.routines.splice(doc.routines.indexOf(r), 1);
		persist();
		location.replace('#routines');
	}
});

// --- slots ------------------------------------------------------------------
// The total counts the slots that will be played; the others are flagged and skipped (SPEC §6.2).
function renderTotal() {
	const r = current, total = routineDuration(r);
	$('rtCount').textContent = r.slots.length || '';
	$('rtTotal').innerHTML = r.slots.length ? `total <b class="dur">${fmtEstimate(total)}</b>` : '';
	$('rtTotal').title = total.approx ? 'filter slots without a duration count with the mean default duration of their candidates' : '';
}

/** @param {Slot} s @param {number} i */
function slotRow(s, i) {
	const r = current, problem = slotProblem(s), est = slotEstimate(s);
	const ex = s.kind === 'fixed' ? exerciseById(s.exerciseId) : null;
	let name, info = '';
	if (s.kind === 'fixed') {
		name = ex ? `<a href="#exercise/${ex.id}">${esc(ex.name)}</a>` : `<span class="soft">${problem}</span>`;
		if (problem) info = `<span class="badge warn">${ex ? problem + ' · ' : ''}skipped</span>`;
	} else {
		// Candidate count, with a warning if there are none, or fewer than identical filters in the routine (SPEC §6.1).
		const n = candidates(s.filter).length, same = identicalFilters(r, s);
		name = `<span class="slotlabel">${s.label ? esc(s.label) : 'random exercise'}</span> <span class="tags inline-tags">${filterSummary(s.filter)}</span>`;
		info = !n ? `<span class="badge warn">${problem} · skipped</span>`
			: n < same ? `<span class="badge warn">${plural(n, 'candidate')} for ${same} identical slots</span>`
			: `<span class="badge">${plural(n, 'candidate')}</span>`;
	}
	const placeholder = s.kind === 'fixed' ? (ex ? fmtDuration(ex.defaultDurationSec) : 'm:ss') : est ? fmtEstimate({...est, approx: true}) : 'm:ss';
	return `
		<div class="slotrow${s.kind === 'filter' ? ' filter' : ''}" data-slot="${i}">
			<span class="slotnum">${i + 1}</span>
			<span class="slotname">${name} ${info}</span>
			<span class="slotctl">
				${s.kind === 'filter' ? `
				<button type="button" class="chip" data-act="filter" aria-expanded="${panel?.slotId === s.id && panel.mode === 'filter'}">edit</button>
				<button type="button" class="chip" data-act="fix" aria-expanded="${panel?.slotId === s.id && panel.mode === 'fix'}" ${candidates(s.filter).length ? '' : 'disabled'} title="Choose one of the candidates for this slot">fix</button>` : ''}
				<input type="text" class="slotdur" data-act="dur" value="${s.durationSec == null ? '' : fmtDuration(s.durationSec)}"
					placeholder="${placeholder}" aria-label="Duration" title="duration (m:ss); empty: the exercise's default">
				<span class="slotbtns">
					<button class="icon" data-act="up" ${i ? '' : 'disabled'} title="Move up" aria-label="Move up">↑</button>
					<button class="icon" data-act="down" ${i < r.slots.length - 1 ? '' : 'disabled'} title="Move down" aria-label="Move down">↓</button>
					<button class="icon" data-act="remove" title="Remove" aria-label="Remove">×</button>
				</span>
			</span>
		</div>
		${panel?.slotId === s.id ? panelHtml() : ''}`;
}

// Filter editor (a new or existing slot), or the candidates to fix a slot to.
function panelHtml() {
	if (panel.mode === 'fix') {
		const slot = current.slots.find(s => s.id === panel.slotId);
		return `
		<div class="slotpanel" data-panel-box>
			<div class="group">fix this slot to</div>
			<div class="picklist">${pickList('', candidates(slot.filter), '→')}</div>
			<div class="controls"><button type="button" class="pill" data-panel="cancel">cancel</button></div>
		</div>`;
	}
	const n = candidates(panel.filter).length;
	return `
		<div class="slotpanel" data-panel-box>
			<div class="group">${panel.slotId ? 'edit tag filter' : 'new tag filter slot'}</div>
			${filterEditor(panel.filter)}
			<p class="hint">${isValidSlotFilter(panel.filter) ? `${plural(n, 'matching exercise')} (not archived)` : 'choose at least one <b>+</b> or <b>~</b> tag'}</p>
			${panel.error ? `<p class="error">${esc(panel.error)}</p>` : ''}
			<input type="text" data-panel="label" value="${esc(panel.label)}" placeholder="label (optional), e.g. Tone warm-up" aria-label="Slot label">
			<div class="controls">
				<button type="button" class="pill" data-panel="cancel">cancel</button>
				<button type="button" class="pill lav" data-panel="apply">${panel.slotId ? 'apply' : 'add slot'}</button>
			</div>
		</div>`;
}

function renderSlots() {
	const r = current;
	renderTotal();
	$('rtSlots').innerHTML = r.slots.map(slotRow).join('') || '<p class="empty">no exercises yet · add some below</p>';
	$('rtDurHint').hidden = !r.slots.length;
	const adding = panel?.mode === 'filter' && !panel.slotId;
	$('rtFilterNew').innerHTML = adding ? panelHtml() : '<button type="button" class="chip" data-panel="new">+ add a tag filter slot</button>';
}

const slotIndex = el => +el.closest('[data-slot]').dataset.slot;

// Duration override: m:ss, or empty for the exercise's default (null).
$('rtSlots').addEventListener('change', e => {
	if (e.target.dataset.act !== 'dur') return;
	const slot = current.slots[slotIndex(e.target)];
	const sec = parseDuration(e.target.value);
	if (Number.isNaN(sec) || sec === 0) {
		e.target.value = slot.durationSec == null ? '' : fmtDuration(slot.durationSec);
		return showError('duration: minutes:seconds longer than 0, e.g. 4:30, or empty for the exercise\'s default');
	}
	slot.durationSec = sec;
	e.target.value = sec == null ? '' : fmtDuration(sec);
	showError('');
	renderTotal();
	touch();
});

$('rtSlots').addEventListener('click', e => {
	const b = e.target.closest('.slotrow button[data-act]');
	if (!b) return;
	const slots = current.slots, i = slotIndex(b), act = b.dataset.act, slot = slots[i];
	if (act === 'filter' || act === 'fix') {
		const open = panel?.slotId === slot.id && panel.mode === act;
		panel = open ? null : act === 'fix' ? {mode: 'fix', slotId: slot.id} : {mode: 'filter', slotId: slot.id, filter: structuredClone(slot.filter), label: slot.label ?? '', error: ''};
		showError('');
		return renderSlots();
	}
	let focus = null;
	if (act === 'remove') slots.splice(i, 1);
	else {
		const j = act === 'up' ? i - 1 : i + 1;
		[slots[i], slots[j]] = [slots[j], slots[i]];
		focus = `[data-slot="${j}"] [data-act="${act}"]`;  // keep the focus on the moved slot
	}
	panel = null;
	showError('');
	touch();
	renderSlots();
	if (focus) $('rtSlots').querySelector(focus)?.focus();
});

// --- slot panel -------------------------------------------------------------
$('rtSlotsCard').addEventListener('input', e => {
	if (e.target.dataset.panel === 'label' && panel?.mode === 'filter') panel.label = e.target.value;
});

$('rtSlotsCard').addEventListener('click', e => {
	if (!current) return;
	if (e.target.closest('[data-panel="new"]')) {
		panel = {mode: 'filter', slotId: null, filter: emptyFilter(), label: '', error: ''};
		showError('');
		renderSlots();
		return $('rtFilterNew').querySelector('[data-filter-search]').focus();
	}
	if (!e.target.closest('[data-panel-box]') || !panel) return;
	const pickId = e.target.closest('[data-pick]')?.dataset.pick;
	const act = e.target.closest('[data-panel]')?.dataset.panel;
	// Fix slot: the filter slot becomes a fixed slot with the chosen exercise (SPEC §6.1, §4.4).
	if (pickId && panel.mode === 'fix') {
		const i = current.slots.findIndex(s => s.id === panel.slotId);
		const {id, durationSec} = current.slots[i];
		current.slots[i] = {id, kind: 'fixed', exerciseId: pickId, durationSec};
		panel = null;
		touch();
		return renderSlots();
	}
	if (act === 'cancel') {
		panel = null;
		return renderSlots();
	}
	if (act === 'apply') applyFilter();
});

// The panel's tag editor; changes stay in the panel until "add slot" or "apply".
bindFilterEditor($('rtSlotsCard'), () => panel?.mode === 'filter' ? panel.filter : null, () => {
	panel.error = '';
	renderSlots();
});

function applyFilter() {
	const {filter, slotId} = panel, label = panel.label.trim();
	if (!isValidSlotFilter(filter)) {
		panel.error = 'a filter slot needs at least one "must have" (+) or "any of" (~) tag';
		return renderSlots();
	}
	if (slotId) {
		const slot = current.slots.find(s => s.id === slotId);
		slot.filter = filter;
		if (label) slot.label = label;
		else delete slot.label;
	} else {
		current.slots.push({id: newId(), kind: 'filter', filter, durationSec: null, ...(label && {label})});
		$('rtAdded').textContent = `added a tag filter slot as #${current.slots.length}`;
	}
	panel = null;
	touch();
	renderSlots();
}

// --- adding exercises -------------------------------------------------------
const renderPick = () => $('rtPick').innerHTML = pickList($('rtSearch').value);

$('rtSearch').addEventListener('input', renderPick);
$('rtPick').addEventListener('click', e => {
	const ex = exerciseById(e.target.closest('[data-pick]')?.dataset.pick);
	if (!ex || !current) return;
	current.slots.push({id: newId(), kind: 'fixed', exerciseId: ex.id, durationSec: null});
	$('rtAdded').textContent = `added “${ex.name}” as #${current.slots.length}`;
	panel = null;
	showError('');
	touch();
	renderSlots();
});
