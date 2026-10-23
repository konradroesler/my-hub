// Exercise library list (SPEC §5.1): search, tag filter, archived toggle; deleting unused PDFs.
import {doc, unusedPdfs, deletePdf} from './storage.js';
import {tagChips} from './tags.js';
import {emptyFilter, matchesFilter, isEmptyFilter, pruneFilter, filterChips, cycleTag} from './filter.js';
import {openForm} from './exercise-form.js';
import {esc, fmtDuration, byName, plural} from './util.js';

// UI state only; not persisted.
const filter = emptyFilter();

// Every search word (lower case) must appear in the name, description or a focus point.
export function matchesSearch(ex, words) {
	const text = [ex.name, ex.description, ...ex.focusOn].join('\n').toLowerCase();
	return words.every(w => text.includes(w));
}

export function renderLibrary() {
	pruneFilter(filter, new Set(doc.tags.map(t => t.id)));
	const words = $('libSearch').value.toLowerCase().split(/\s+/).filter(Boolean);
	const showArchived = $('libArchived').checked;
	const shown = doc.exercises
		.filter(ex => (showArchived || !ex.archived) && matchesSearch(ex, words) && matchesFilter(ex, filter))
		.sort(byName);

	const active = filter.allOf.length + filter.anyOf.length + filter.noneOf.length;
	$('libFilterCount').textContent = active ? `(${active})` : '';
	$('libFilterChips').innerHTML = filterChips(filter);
	$('libFilterClear').hidden = isEmptyFilter(filter);
	const total = doc.exercises.length;
	$('libCount').textContent = !total ? '' : shown.length === total ? total : `${shown.length} of ${total}`;

	$('libList').innerHTML = shown.map(ex => `
		<a class="exrow" href="#exercise/${ex.id}">
			<span class="exname">${esc(ex.name)}${ex.archived ? ' <span class="badge">archived</span>' : ''}</span>
			<span class="exmeta">
				${ex.attachments.length ? `<span title="${plural(ex.attachments.length, 'PDF')} attached">📄${ex.attachments.length > 1 ? ex.attachments.length : ''}</span>` : ''}
				<span class="dur">${fmtDuration(ex.defaultDurationSec)}</span>
			</span>
			<span class="tags">${tagChips(ex.tagIds)}</span>
		</a>`).join('')
		|| `<p class="empty">${doc.exercises.length ? 'no exercises match' : 'no exercises yet'}</p>`;
}

$('libSearch').addEventListener('input', renderLibrary);
$('libArchived').addEventListener('change', renderLibrary);
$('libFilterChips').addEventListener('click', e => {
	const b = e.target.closest('[data-filter-tag]');
	if (!b) return;
	cycleTag(filter, b.dataset.filterTag);
	renderLibrary();
});
$('libFilterClear').addEventListener('click', () => {
	Object.assign(filter, emptyFilter());
	renderLibrary();
});
$('libNew').addEventListener('click', () => openForm(null));

// Unused PDFs (SPEC §3.4): files no exercise refers to, e.g. after a save failed. Deleted only on
// request, since an exercise form open in another tab has uploads that aren't saved yet.
$('libCleanup').addEventListener('click', async () => {
	const say = text => $('libCleanupMsg').textContent = text;
	let names;
	try {names = await unusedPdfs();}
	catch {return say("couldn't reach the hub");}
	if (!names.length) return say('no unused PDFs');
	if (!confirm(`Delete ${plural(names.length, 'PDF')} that no exercise uses?\n\nIf an exercise form is open in another tab, save or close it first: its new PDFs count as unused until then.`)) return say('');
	let failed = 0;
	for (const name of names) await deletePdf(name).catch(() => failed++);
	say(failed ? `deleted ${names.length - failed}, ${failed} couldn't be deleted` : `deleted ${plural(names.length, 'unused PDF')}`);
});
