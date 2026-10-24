// Routine list (SPEC §6.1): every routine with its length; "+ new routine" opens the editor, and
// "build a session" the ad-hoc session builder (SPEC §6.3, review.js).
import {doc} from '../model/storage.js';
import {routineDuration, fmtEstimate} from '../model/session.js';
import {newRoutine} from './routine.js';
import {esc, byName, plural} from '../ui/util.js';

export function renderRoutines() {
	const routines = [...doc.routines].sort(byName);
	$('routineCount').textContent = routines.length || '';
	$('routineList').innerHTML = routines.map(r => `
		<div class="rtrow">
			<a class="exname" href="#routine/${r.id}">${esc(r.name)}</a>
			<button class="pill sage" data-start="${r.id}">▶ start</button>
			<span class="rtmeta">${plural(r.slots.length, 'exercise')} · <span class="dur">${fmtEstimate(routineDuration(r))}</span></span>
			${r.description ? `<p class="rtdesc">${esc(r.description)}</p>` : ''}
		</div>`).join('')
		|| '<p class="empty">no routines yet</p>';
}

// Starting goes through the session preview (review.js).
$('routineList').addEventListener('click', e => {
	const id = e.target.closest('[data-start]')?.dataset.start;
	if (id) location.hash = '#review/' + id;
});
$('routineNew').addEventListener('click', newRoutine);
$('adhocNew').addEventListener('click', () => location.hash = '#adhoc');
