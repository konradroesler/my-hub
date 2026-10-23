// Tag filters (SPEC §4.4 TagFilter): used by the library search now and by routine filter slots later.
import {sortedTags, tagClass} from './tags.js';
import {esc} from './util.js';

/** @typedef {import('./types.js').TagFilter} TagFilter */
/** @typedef {import('./types.js').Exercise} Exercise */

/** @returns {TagFilter} */
export const emptyFilter = () => ({allOf: [], anyOf: [], noneOf: []});

/** Every allOf tag, at least one anyOf tag (if any are given), no noneOf tag. @param {Exercise} ex @param {TagFilter} f */
export function matchesFilter(ex, f) {
	const has = id => ex.tagIds.includes(id);
	return f.allOf.every(has) && (!f.anyOf.length || f.anyOf.some(has)) && !f.noneOf.some(has);
}

export const isEmptyFilter = f => !f.allOf.length && !f.anyOf.length && !f.noneOf.length;

// Drops ids of tags that no longer exist.
export function pruneFilter(f, tagIds) {
	for (const k of ['allOf', 'anyOf', 'noneOf']) f[k] = f[k].filter(id => tagIds.has(id));
}

// --- editor -----------------------------------------------------------------
// One chip per tag, skill tags first. Clicking a chip cycles: off → must have → any of → must not → off.
const STATES = ['allOf', 'anyOf', 'noneOf'];
const MARK = {allOf: '+', anyOf: '~', noneOf: '−'};
const TITLE = {allOf: 'must have', anyOf: 'any of', noneOf: 'must not have'};

const stateOf = (f, id) => STATES.find(k => f[k].includes(id)) ?? null;

export function cycleTag(f, id) {
	const s = stateOf(f, id);
	if (s) f[s] = f[s].filter(x => x !== id);
	const next = STATES[STATES.indexOf(s) + 1];  // indexOf(null) = -1 → 'allOf'; after 'noneOf' → undefined (off)
	if (next) f[next].push(id);
}

/** Read-only chips of the tags a filter uses, skill tags first, e.g. "+tone ~ear −book 1". @param {TagFilter} f */
export function filterSummary(f) {
	return sortedTags().filter(t => stateOf(f, t.id)).map(t => {
		const s = stateOf(f, t.id);
		return `<span class="tag fchip ${tagClass(t)}" data-state="${s}" title="${TITLE[s]}"><b>${MARK[s]}</b>${esc(t.name)}</span>`;
	}).join('');
}

/** A routine slot's filter needs at least one "must have" or "any of" tag (SPEC §4.4). @param {TagFilter} f */
export const isValidSlotFilter = f => f.allOf.length > 0 || f.anyOf.length > 0;

/** HTML for the chips; handle clicks on [data-filter-tag] with cycleTag. @param {TagFilter} f */
export function filterChips(f) {
	const tags = sortedTags();
	if (!tags.length) return '<span class="hint">no tags yet</span>';
	return tags.map(t => {
		const s = stateOf(f, t.id);
		return `<button type="button" class="tag fchip ${tagClass(t)}" data-filter-tag="${t.id}" data-state="${s ?? 'off'}"
			title="${s ? TITLE[s] : 'not used'} (click to change)"><b>${s ? MARK[s] : ''}</b>${esc(t.name)}</button>`;
	}).join('') + `<div class="hint">click a tag: <b>+</b> must have · <b>~</b> any of · <b>−</b> must not have</div>`;
}
