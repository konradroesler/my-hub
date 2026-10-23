// Routine editor (SPEC §6.1), fixed slots only until step 5: name, description, the ordered slots
// with optional duration overrides, the total, and adding exercises. Every change is saved at once.
// Also start (via the session preview), duplicate and delete.
import {doc, persist, newId, now} from './storage.js';
import {exerciseById, routineById, slotProblem, routineDuration} from './session.js';
import {matchesSearch} from './library.js';
import {tagChips} from './tags.js';
import {esc, fmtDuration, fmtDate, parseDuration, byName} from './util.js';

/** @typedef {import('./types.js').Routine} Routine */

/** @type {Routine | null} */
let current = null;
let focusName = false;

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
	const r = current;
	$('rtCount').textContent = r.slots.length || '';
	$('rtTotal').innerHTML = r.slots.length ? `total <b class="dur">${fmtDuration(routineDuration(r))}</b>` : '';
}

function renderSlots() {
	const r = current;
	renderTotal();
	$('rtSlots').innerHTML = r.slots.map((s, i) => {
		const ex = s.kind === 'fixed' ? exerciseById(s.exerciseId) : null, problem = slotProblem(s);
		return `
		<div class="slotrow" data-slot="${i}">
			<span class="slotnum">${i + 1}</span>
			<span class="slotname">
				${ex ? `<a href="#exercise/${ex.id}">${esc(ex.name)}</a>` : `<span class="soft">${problem}</span>`}
				${problem ? `<span class="badge warn">${ex ? problem + ' · ' : ''}skipped</span>` : ''}
			</span>
			<span class="slotctl">
				<input type="text" class="slotdur" data-act="dur" value="${s.durationSec == null ? '' : fmtDuration(s.durationSec)}"
					placeholder="${ex ? fmtDuration(ex.defaultDurationSec) : 'm:ss'}" aria-label="Duration" title="duration (m:ss); empty: the exercise's default">
				<span class="slotbtns">
					<button class="icon" data-act="up" ${i ? '' : 'disabled'} title="Move up" aria-label="Move up">↑</button>
					<button class="icon" data-act="down" ${i < r.slots.length - 1 ? '' : 'disabled'} title="Move down" aria-label="Move down">↓</button>
					<button class="icon" data-act="remove" title="Remove" aria-label="Remove">×</button>
				</span>
			</span>
		</div>`;
	}).join('') || '<p class="empty">no exercises yet · add some below</p>';
	$('rtDurHint').hidden = !r.slots.length;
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
	const b = e.target.closest('button[data-act]');
	if (!b) return;
	const slots = current.slots, i = slotIndex(b), act = b.dataset.act;
	let focus = null;
	if (act === 'remove') slots.splice(i, 1);
	else {
		const j = act === 'up' ? i - 1 : i + 1;
		[slots[i], slots[j]] = [slots[j], slots[i]];
		focus = `[data-slot="${j}"] [data-act="${act}"]`;  // keep the focus on the moved slot
	}
	showError('');
	touch();
	renderSlots();
	if (focus) $('rtSlots').querySelector(focus)?.focus();
});

// --- adding exercises -------------------------------------------------------
// Archived exercises can't be added: they would never be played.
function renderPick() {
	const words = $('rtSearch').value.toLowerCase().split(/\s+/).filter(Boolean);
	const active = doc.exercises.filter(ex => !ex.archived);
	const shown = active.filter(ex => matchesSearch(ex, words)).sort(byName);
	$('rtPick').innerHTML = shown.map(ex => `
		<button type="button" class="pickrow" data-add="${ex.id}">
			<span class="exname">+ ${esc(ex.name)}</span>
			<span class="dur">${fmtDuration(ex.defaultDurationSec)}</span>
			<span class="tags">${tagChips(ex.tagIds)}</span>
		</button>`).join('')
		|| `<p class="empty">${active.length ? 'no exercises match' : 'no exercises yet · <a href="#library">add some in the library</a>'}</p>`;
}

$('rtSearch').addEventListener('input', renderPick);
$('rtPick').addEventListener('click', e => {
	const ex = exerciseById(e.target.closest('[data-add]')?.dataset.add);
	if (!ex || !current) return;
	current.slots.push({id: newId(), kind: 'fixed', exerciseId: ex.id, durationSec: null});
	$('rtAdded').textContent = `added “${ex.name}” as #${current.slots.length}`;
	showError('');
	touch();
	renderSlots();
});
