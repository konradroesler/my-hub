// Session preview (SPEC §6.2 "review before starting"): the session generated from a routine, with
// unresolved items flagged, and the button that starts it. The session is stored only once started.
// Read-only for now; step 5 adds re-roll, swap, editing durations and removing items.
import {exerciseById, routineById, generateSession, playable, slotProblem} from './session.js';
import {startSession} from './player.js';
import {esc, fmtDuration, plural} from './util.js';

/** @type {import('./types.js').Session | null} */
let planned = null;

export function renderReview(routineId) {
	const r = routineById(routineId);
	planned = r ? generateSession(r) : null;
	if (!r) {
		$('rvMain').innerHTML = '<p class="empty">routine not found · <a href="#routines">back to routines</a></p>';
		return;
	}
	const items = playable(planned), skipped = planned.items.length - items.length;
	const total = items.reduce((sum, i) => sum + i.plannedDurationSec, 0);
	const row = (it, i) => {
		if (it.status !== 'unresolved') {
			return `<div class="slotrow"><span class="slotnum">${i + 1}</span><span class="slotname">${esc(exerciseById(it.exerciseId).name)}</span><span class="dur">${fmtDuration(it.plannedDurationSec)}</span></div>`;
		}
		const slot = r.slots.find(s => s.id === it.slotId), ex = slot.kind === 'fixed' && exerciseById(slot.exerciseId);
		return `
			<div class="slotrow unresolved">
				<span class="slotnum">${i + 1}</span>
				<span class="slotname">${ex ? esc(ex.name) : ''} <span class="badge warn">${slotProblem(slot)} · skipped</span></span>
				<span class="dur">–</span>
			</div>`;
	};
	$('rvMain').innerHTML = `
		<div class="titlerow">
			<h2>${esc(r.name)}</h2>
			<span class="rtmeta">${plural(items.length, 'exercise')} · <span class="dur">${fmtDuration(total)}</span></span>
		</div>
		<div class="group sub">session</div>
		<div>${planned.items.map(row).join('') || '<p class="empty">this routine has no exercises yet</p>'}</div>
		${skipped ? `<p class="hint">${plural(skipped, 'flagged slot')} can't be played and ${skipped > 1 ? 'are' : 'is'} skipped</p>` : ''}
		<div class="controls">
			<button class="pill" data-act="edit">edit routine</button>
			<button class="pill sage" data-act="start" ${items.length ? '' : 'disabled'}>▶ start session</button>
		</div>`;
}

$('rvMain').addEventListener('click', e => {
	const act = e.target.closest('button[data-act]')?.dataset.act;
	if (!planned) return;
	if (act === 'edit') location.hash = '#routine/' + planned.routineId;
	if (act === 'start' && planned.status === 'planned') startSession(planned);  // not twice on a double click
});
