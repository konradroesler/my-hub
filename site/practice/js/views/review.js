// Session review (SPEC §6.2 "review before starting") and the ad-hoc session builder (SPEC §6.3).
// The review shows the session generated from a routine, the only place where its contents can
// change: re-roll a filter-derived item, swap any item for a chosen exercise, edit planned
// durations, remove items. Unresolved items are flagged and skipped when it starts.
// The builder (#adhoc) is the same screen for a session without a routine: add exercises, reorder,
// swap, durations, remove, and optionally save it as a routine of fixed slots.
// Neither is stored until started. A routine's review is generated each time it opens; the ad-hoc
// draft is kept while the page stays open.
import {doc, persist, newId, now} from '../model/storage.js';
import {DELETED_EXERCISE} from '../model/config.js';
import {exerciseById, routineById, generateSession, adHocSession, addExercise, nameAdHoc, playable, slotProblem, choicesAt, reroll, assign} from '../model/session.js';
import {filterSummary} from '../ui/filter.js';
import {startSession, focusDefault, setFocusDefault} from './player.js';
import {pickList} from '../ui/picker.js';
import {esc, fmtDuration, parseDuration, plural} from '../ui/util.js';

/** @typedef {import('../model/types.js').Session} Session */

/** @type {Session | null} */
let planned = null, adhoc = null;
/** @type {import('../model/types.js').Routine | null} */
let routine = null;
// Items whose planned duration was edited here: re-roll and swap keep it.
const edited = new Set();
// The item whose swap list is open, and the search texts of the swap and add lists.
let swapping = null, swapQuery = '', addQuery = '', message = '';

export function renderReview(routineId) {
	routine = routineById(routineId) ?? null;
	planned = routine && generateSession(routine);
	reset();
	if (!routine) {
		$('rvMain').innerHTML = '<p class="empty">routine not found · <a href="#routines">back to routines</a></p>';
		return;
	}
	render();
	return () => planned = null;  // leaving discards the generated session
}

export function renderAdHoc() {
	routine = null;
	adhoc ??= adHocSession([]);
	// exercises deleted or archived since they were added can't be played any more
	adhoc.items = adhoc.items.filter(i => exerciseById(i.exerciseId) && !exerciseById(i.exerciseId).archived);
	planned = adhoc;
	reset();
	render();
}

function reset() {
	if (routine) edited.clear();
	swapping = null;
	swapQuery = message = '';
}

const slotOf = it => routine?.slots.find(s => s.id === it.slotId) ?? null;

function row(it, i) {
	const s = planned, slot = slotOf(it), fromFilter = slot?.kind === 'filter';
	const unresolved = it.status === 'unresolved';
	let name, flag = '';
	if (!unresolved) name = esc(exerciseById(it.exerciseId)?.name ?? DELETED_EXERCISE);
	else {
		name = fromFilter ? esc(slot.label || 'random exercise') : esc(exerciseById(slot?.exerciseId)?.name ?? '');
		flag = `<span class="badge warn">${(slot && slotProblem(slot)) || 'no other candidate'} · skipped</span>`;
	}
	const source = fromFilter ? `<span class="from"><span class="soft">${slot.label && !unresolved ? esc(slot.label) : 'from'}</span> <span class="tags inline-tags">${filterSummary(slot.filter)}</span></span>` : '';
	const canReroll = fromFilter && choicesAt(s, i, slot.filter, it.exerciseId).length > 0;
	const order = !routine ? `
					<button class="icon" data-act="up" ${i ? '' : 'disabled'} title="Move up" aria-label="Move up">↑</button>
					<button class="icon" data-act="down" ${i < s.items.length - 1 ? '' : 'disabled'} title="Move down" aria-label="Move down">↓</button>` : '';
	return `
		<div class="slotrow${unresolved ? ' unresolved' : ''}" data-item="${i}">
			<span class="slotnum">${i + 1}</span>
			<span class="slotname">${name} ${flag}${source}</span>
			<span class="slotctl">
				${fromFilter ? `<button type="button" class="chip" data-act="reroll" ${canReroll ? '' : 'disabled'} title="${canReroll ? 'Pick another matching exercise' : 'No other matching exercise'}">↻ re-roll</button>` : ''}
				<button type="button" class="chip" data-act="swap" aria-expanded="${swapping === it.id}" title="Choose the exercise yourself">swap</button>
				${unresolved ? '<span class="slotdur soft">–</span>' : `<input type="text" class="slotdur" data-act="dur" value="${fmtDuration(it.plannedDurationSec)}" aria-label="Planned duration" title="planned duration (m:ss)">`}
				<span class="slotbtns">${order}
					<button class="icon" data-act="remove" title="Remove from this session" aria-label="Remove">×</button>
				</span>
			</span>
		</div>
		${swapping === it.id ? `
		<div class="slotpanel">
			<div class="group">swap for</div>
			<input type="search" id="rvSwapSearch" value="${esc(swapQuery)}" placeholder="name, description, focus…" aria-label="Search exercises">
			<div class="picklist" id="rvSwapPick">${pickList(swapQuery, null, '→')}</div>
			<div class="controls"><button type="button" class="pill" data-act="swapcancel">cancel</button></div>
		</div>` : ''}`;
}

function render() {
	const s = planned, items = playable(s), skipped = s.items.length - items.length;
	const total = items.reduce((sum, i) => sum + i.plannedDurationSec, 0);
	$('rvMain').innerHTML = `
		<div class="titlerow">
			<h2>${routine ? esc(routine.name) : 'ad-hoc session'}</h2>
			<span class="rtmeta">${plural(items.length, 'exercise')} · <span class="dur">${fmtDuration(total)}</span></span>
		</div>
		<div class="group sub">${routine ? 'session' : 'exercises'}</div>
		<div>${s.items.map(row).join('') || `<p class="empty">${routine ? 'nothing to play · <a href="#routine/' + routine.id + '">edit the routine</a>' : 'no exercises yet · add some below'}</p>`}</div>
		${skipped ? `<p class="hint">${plural(skipped, 'flagged item')} can't be played and ${skipped > 1 ? 'are' : 'is'} skipped</p>` : ''}
		${routine ? '' : `
		<div class="group sub">add an exercise</div>
		<input type="search" id="rvAddSearch" value="${esc(addQuery)}" placeholder="name, description, focus…" aria-label="Search exercises to add">
		<div class="picklist" id="rvAddPick">${pickList(addQuery)}</div>`}
		<p class="hint" id="rvMsg" aria-live="polite">${message}</p>
		<label class="check rvfocus"><input type="checkbox" id="rvFocus" ${focusDefault() ? 'checked' : ''}> start every exercise in focus mode</label>
		<div class="controls">
			${routine ? `
			<button class="pill" data-act="edit">edit routine</button>
			<button class="pill" data-act="regen" title="Pick all filter slots anew and undo the changes made here">↻ generate again</button>` : `
			<button class="pill" data-act="save" ${items.length ? '' : 'disabled'}>save as routine</button>`}
			<button class="pill sage" data-act="start" ${items.length ? '' : 'disabled'}>▶ start session</button>
		</div>`;
}

// Keeps an item's edited duration when its exercise changes.
function change(i, fn) {
	const it = planned.items[i], keep = edited.has(it.id) && it.plannedDurationSec;
	fn();
	if (keep && it.status !== 'unresolved') it.plannedDurationSec = keep;
}

$('rvMain').addEventListener('click', e => {
	if (!planned) return;
	const s = planned;
	const pickId = e.target.closest('[data-pick]')?.dataset.pick;
	if (pickId) {
		const ex = exerciseById(pickId);
		if (e.target.closest('#rvAddPick')) {
			addExercise(s, ex);
			message = `added “${esc(ex.name)}” as #${s.items.length}`;
			addQuery = $('rvAddSearch').value;
		} else {
			const i = s.items.findIndex(it => it.id === swapping);
			change(i, () => assign(s, i, ex, slotOf(s.items[i])));
			swapping = null;
			message = '';
		}
		return render();
	}
	const act = e.target.closest('button[data-act]')?.dataset.act;
	if (!act) return;
	const i = +e.target.closest('[data-item]')?.dataset.item;
	const it = s.items[i];
	message = '';
	if (act === 'reroll') change(i, () => reroll(s, i, slotOf(it)));
	if (act === 'swap') {
		swapping = swapping === it.id ? null : it.id;
		swapQuery = '';
	}
	if (act === 'swapcancel') swapping = null;
	if (act === 'remove') {
		s.items.splice(i, 1);
		edited.delete(it.id);
	}
	if (act === 'up' || act === 'down') {
		const j = act === 'up' ? i - 1 : i + 1;
		[s.items[i], s.items[j]] = [s.items[j], s.items[i]];
	}
	if (act === 'regen') {
		planned = generateSession(routine);
		reset();
	}
	if (act === 'edit') return location.hash = '#routine/' + routine.id;
	if (act === 'save') return saveAsRoutine();
	if (act === 'start') return start();
	render();
	if (act === 'swap') $('rvSwapSearch')?.focus();
});

// Planned duration: m:ss, longer than 0; empty goes back to the slot's or exercise's default.
$('rvMain').addEventListener('change', e => {
	if (e.target.id === 'rvFocus') return setFocusDefault(e.target.checked);
	if (e.target.dataset.act !== 'dur' || !planned) return;
	const i = +e.target.closest('[data-item]').dataset.item, it = planned.items[i];
	const sec = parseDuration(e.target.value);
	if (sec === null) {
		edited.delete(it.id);
		assign(planned, i, exerciseById(it.exerciseId), slotOf(it));
	} else if (Number.isNaN(sec) || sec === 0) {
		message = 'duration: minutes:seconds longer than 0, e.g. 4:30';
	} else {
		it.plannedDurationSec = sec;
		edited.add(it.id);
		message = '';
	}
	render();
});

$('rvMain').addEventListener('input', e => {
	if (e.target.id === 'rvSwapSearch') $('rvSwapPick').innerHTML = pickList(swapQuery = e.target.value, null, '→');
	if (e.target.id === 'rvAddSearch') $('rvAddPick').innerHTML = pickList(addQuery = e.target.value);
});

function start() {
	const s = planned;
	if (s.status !== 'planned') return;  // not twice on a double click
	if (!s.routineId) nameAdHoc(s);
	startSession(s);
	if (s.status !== 'planned' && s === adhoc) {
		adhoc = null;
		edited.clear();
		addQuery = '';
	}
}

// A routine of fixed slots in the session's order; durations that differ from the exercise's
// default become overrides (SPEC §6.3). The draft stays here and can still be started.
function saveAsRoutine() {
	const name = prompt('Name of the new routine:', 'new routine')?.trim();
	if (!name) return;
	const t = now(), id = newId();
	const slots = playable(planned).map(it => {
		const ex = exerciseById(it.exerciseId);
		return {id: newId(), kind: 'fixed', exerciseId: it.exerciseId, durationSec: it.plannedDurationSec === ex?.defaultDurationSec ? null : it.plannedDurationSec};
	});
	doc.routines.push({id, name, description: '', slots, createdAt: t, updatedAt: t});
	persist();
	message = `saved as routine <a href="#routine/${id}">${esc(name)}</a>`;
	render();
}
