// Exercise library list (SPEC §5.1): search, tag filter, archived toggle; import (SPEC §12).
import {doc} from '../model/storage.js';
import {tagChips} from '../model/tags.js';
import {emptyFilter, matchesFilter, isEmptyFilter, filterEditor, bindFilterEditor} from '../ui/filter.js';
import {openForm} from '../dialogs/exercise-form.js';
import {openImport} from '../dialogs/import.js';
import {esc, fmtDuration, byName, plural} from '../ui/util.js';

// UI state only; not persisted.
const filter = emptyFilter();

// Every search word (lower case) must appear in the name, description or a focus point.
export function matchesSearch(ex, words) {
	const text = [ex.name, ex.description, ...ex.focusOn].join('\n').toLowerCase();
	return words.every(w => text.includes(w));
}

export function renderLibrary() {
	renderFilter();
	renderList();
}

// Rendered only when the filter changes, so typing in its tag search isn't interrupted.
function renderFilter() {
	$('libFilter').innerHTML = filterEditor(filter);
	$('libFilterClear').hidden = isEmptyFilter(filter);
}

function renderList() {
	const words = $('libSearch').value.toLowerCase().split(/\s+/).filter(Boolean);
	const showArchived = $('libArchived').checked;
	const shown = doc.exercises
		.filter(ex => (showArchived || !ex.archived) && matchesSearch(ex, words) && matchesFilter(ex, filter))
		.sort(byName);

	const total = doc.exercises.length;
	$('libCount').textContent = !total ? '' : shown.length === total ? total : `${shown.length} of ${total}`;

	$('libList').innerHTML = shown.map(ex => `
		<a class="exrow" href="#exercise/${ex.id}">
			<span class="exname">${esc(ex.name)}${ex.archived ? ' <span class="badge">archived</span>' : ''}</span>
			<span class="exmeta">
				${ex.snippet ? '<span title="has a snippet" aria-label="has a snippet">♪</span>' : ''}
				<span class="dur">${fmtDuration(ex.defaultDurationSec)}</span>
			</span>
			<span class="tags">${tagChips(ex.tagIds)}</span>
		</a>`).join('')
		|| `<p class="empty">${doc.exercises.length ? 'no exercises match' : 'no exercises yet'}</p>`;
}

$('libSearch').addEventListener('input', renderList);
$('libArchived').addEventListener('change', renderList);
bindFilterEditor($('libFilter'), () => filter, renderLibrary);
$('libFilterClear').addEventListener('click', () => {
	Object.assign(filter, emptyFilter());
	renderLibrary();
});
$('libNew').addEventListener('click', () => openForm(null));
$('libImport').addEventListener('click', () => openImport(count => {
	renderLibrary();
	Object.assign($('libMsg'), {textContent: `imported ${plural(count, 'exercise')}`, hidden: false});
}));
addEventListener('hashchange', () => $('libMsg').hidden = true);
