// Exercise picker: a searchable list of exercises to choose from, used by the routine editor
// (add, fix slot) and the session review (swap, add). Archived exercises are never offered:
// they would never be played (SPEC §6.2).
import {doc} from '../model/storage.js';
import {matchesSearch} from '../views/library.js';
import {tagChips} from '../model/tags.js';
import {esc, fmtDuration, byName} from './util.js';

/** @typedef {import('../model/types.js').Exercise} Exercise */

/**
 * HTML rows for the non-archived exercises matching `query` (or only `among`, if given), sorted by
 * name. Each row is a button with data-pick="<exercise id>".
 * @param {string} query @param {Exercise[]} [among] @param {string} [mark] text before each name
 */
export function pickList(query, among = null, mark = '+') {
	const words = query.toLowerCase().split(/\s+/).filter(Boolean);
	const pool = among ?? doc.exercises.filter(ex => !ex.archived);
	const shown = pool.filter(ex => matchesSearch(ex, words)).sort(byName);
	return shown.map(ex => `
		<button type="button" class="pickrow" data-pick="${ex.id}">
			<span class="exname">${mark} ${esc(ex.name)}</span>
			<span class="dur">${fmtDuration(ex.defaultDurationSec)}</span>
			<span class="tags">${tagChips(ex.tagIds)}</span>
		</button>`).join('')
		|| `<p class="empty">${pool.length ? 'no exercises match' : among ? 'no exercises to choose from' : 'no exercises yet · <a href="#library">add some in the library</a>'}</p>`;
}
