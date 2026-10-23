// Exercise detail view (SPEC §5.1), "practise this now", archive and deletion (SPEC §5.3).
import {doc, persist, now, deletePdf} from './storage.js';
import {tagChips} from './tags.js';
import {exerciseHistory, mountHistory} from './exercise-history.js';
import {openForm} from './exercise-form.js';
import {showPdfs} from './pdfs.js';
import {exerciseById, adHocSession} from './session.js';
import {startSession} from './player.js';
import {openEntry} from './log-entry.js';
import {esc, fmtDuration, fmtDate, plural, list} from './util.js';

// Revokes the object URLs of the PDFs shown; runs when leaving the view.
let dropPdfs = null;
let current = null;

/** Renders the detail of exercise `id`. Returns the view's leave() handler. */
export function renderExercise(id) {
	leave();  // also when re-rendered in place (archive, edit)
	const ex = exerciseById(id);
	current = ex;
	if (!ex) {
		$('exDetail').innerHTML = '<p class="empty">exercise not found · <a href="#library">back to the library</a></p>';
		$('exPdfs').hidden = $('exHistory').hidden = true;
		return leave;
	}
	const tempo = ex.tempo && [['start', ex.tempo.startBpm], ['target', ex.tempo.targetBpm], ['current', ex.tempo.currentBpm]]
		.filter(([, v]) => v != null).map(([k, v]) => `${k} <b>${v}</b>`).join(' · ');

	$('exDetail').innerHTML = `
		<div class="titlerow">
			<h2>${esc(ex.name)}</h2>
			${ex.archived ? '<span class="badge">archived</span>' : ''}
		</div>
		<div class="tags">${tagChips(ex.tagIds)}</div>
		${ex.description ? `<div class="group sub">description</div><p class="desc">${esc(ex.description)}</p>` : ''}
		${ex.focusOn.length ? `<div class="group sub">focus on</div><ul class="focus">${ex.focusOn.map(f => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}
		<div class="facts">
			<span><span class="group">duration</span> <b>${fmtDuration(ex.defaultDurationSec)}</b></span>
			${tempo ? `<span><span class="group">bpm</span> ${tempo}</span>` : ''}
		</div>
		<p class="stamp">created ${fmtDate(ex.createdAt)} · updated ${fmtDate(ex.updatedAt)}</p>
		<p class="error" id="exError" hidden></p>
		<div class="controls">
			<button class="pill sage" data-act="practise">▶ practise this now</button>
			<button class="pill lav" data-act="edit">edit</button>
			<button class="pill" data-act="archive">${ex.archived ? 'unarchive' : 'archive'}</button>
			<button class="pill rose" data-act="delete">delete</button>
		</div>`;

	$('exPdfs').hidden = !ex.attachments.length;
	dropPdfs = showPdfs($('exPdfList'), ex.attachments);
	$('exHistory').hidden = false;
	renderHistory(ex);
	return leave;
}

function renderHistory(ex) {
	$('exHistoryBody').innerHTML = exerciseHistory(ex);
	mountHistory($('exHistoryBody'));
}

// Editing an entry re-renders only the history, so the page keeps its scroll position.
$('exHistoryBody').addEventListener('click', e => {
	const entry = doc.log.find(l => l.id === e.target.closest('[data-entry]')?.dataset.entry), ex = current;
	if (entry && ex) openEntry(entry, () => current === ex && renderHistory(ex));
});

function leave() {
	dropPdfs?.();
	dropPdfs = null;
	current = null;
}

$('exDetail').addEventListener('click', e => {
	const b = e.target.closest('button[data-act]');
	if (!b || !current) return;
	const ex = current;
	if (b.dataset.act === 'practise') startSession(adHocSession([ex]));
	if (b.dataset.act === 'edit') openForm(ex.id);
	if (b.dataset.act === 'archive') setArchived(ex, !ex.archived);
	if (b.dataset.act === 'delete') deleteExercise(ex);
});

function setArchived(ex, archived) {
	ex.archived = archived;
	ex.updatedAt = now();
	persist();
	renderExercise(ex.id);
}

// Hard delete only while no routine slot and no log entry refers to the exercise; otherwise
// offer archiving and name the routines. Saves data.json first, then deletes the PDFs (SPEC §3.4).
async function deleteExercise(ex) {
	const routines = doc.routines.filter(r => r.slots.some(s => s.kind === 'fixed' && s.exerciseId === ex.id));
	const logged = doc.log.filter(l => l.exerciseId === ex.id).length;
	if (routines.length || logged) {
		const uses = [];
		if (routines.length) uses.push(`${routines.length > 1 ? 'routines' : 'routine'} ${list(routines.map(r => `"${r.name}"`))}`);
		if (logged) uses.push(`${plural(logged, 'practice log entry', 'practice log entries')}`);
		const why = `"${ex.name}" can't be deleted because it is used in ${list(uses)}.`;
		if (ex.archived) return showError(why + ' It is already archived.');
		if (confirm(why + '\n\nArchive it instead?')) setArchived(ex, true);
		return;
	}
	const files = ex.attachments.map(a => a.fileName);
	if (!confirm(`Delete "${ex.name}" permanently?` + (files.length ? ` Its ${plural(files.length, 'PDF')} will be deleted too.` : ''))) return;
	doc.exercises.splice(doc.exercises.indexOf(ex), 1);
	location.replace('#library');
	if (await persist()) for (const name of files) deletePdf(name).catch(() => { });
}

function showError(message) {
	Object.assign($('exError'), {textContent: message, hidden: false});
}
