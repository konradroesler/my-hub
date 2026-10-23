// Exercise library list (SPEC §5.1): search, tag filter, archived toggle.
import {doc} from './storage.js';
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
