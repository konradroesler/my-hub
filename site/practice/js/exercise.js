// Exercise detail view (SPEC §5.1), archive and deletion (SPEC §5.3).
import {doc, persist, now, pdfUrl, deletePdf} from './storage.js';
import {tagChips} from './tags.js';
import {exerciseHistory, mountHistory} from './exercise-history.js';
import {openForm} from './exercise-form.js';
import {esc, fmtDuration, fmtDate, plural, list} from './util.js';

export const exerciseById = id => doc.exercises.find(ex => ex.id === id);

// Object URLs of the PDFs shown; revoked when leaving the view.
let urls = [];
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
			<button class="pill lav" data-act="edit">edit</button>
			<button class="pill" data-act="archive">${ex.archived ? 'unarchive' : 'archive'}</button>
			<button class="pill rose" data-act="delete">delete</button>
		</div>`;

	renderPdfs(ex);
	$('exHistory').hidden = false;
	$('exHistoryBody').innerHTML = exerciseHistory(ex);
	mountHistory($('exHistoryBody'));
	return leave;
}

function leave() {
	urls.forEach(URL.revokeObjectURL);
	urls = [];
	current = null;
}

// Each PDF is fetched through storage.js and shown with the browser's PDF viewer.
function renderPdfs(ex) {
	$('exPdfs').hidden = !ex.attachments.length;
	$('exPdfList').innerHTML = ex.attachments.map((a, i) => `
		<figure class="pdf">
			<figcaption><span>${esc(a.label)}</span><a hidden target="_blank" rel="noopener" data-pdf-link="${i}">open ↗</a></figcaption>
			<iframe title="${esc(a.label)}" data-pdf="${i}"></iframe>
		</figure>`).join('');
	ex.attachments.forEach(async (a, i) => {
		let url;
		try {url = await pdfUrl(a.fileName);}
		catch {
			if (current === ex) $('exPdfList').querySelector(`[data-pdf="${i}"]`).replaceWith(Object.assign(document.createElement('p'), {className: 'empty', textContent: "couldn't load this PDF"}));
			return;
		}
		if (current !== ex) return URL.revokeObjectURL(url);  // left the view meanwhile
		urls.push(url);
		$('exPdfList').querySelector(`[data-pdf="${i}"]`).src = url;
		Object.assign($('exPdfList').querySelector(`[data-pdf-link="${i}"]`), {href: url, hidden: false});
	});
}

$('exDetail').addEventListener('click', e => {
	const b = e.target.closest('button[data-act]');
	if (!b || !current) return;
	const ex = current;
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
