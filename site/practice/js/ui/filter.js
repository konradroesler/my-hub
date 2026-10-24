// Tag filters (SPEC §4.4 TagFilter): matching, and the filter editor used by the library filter and
// by routine filter slots. The editor shows the filter's tags as chips and adds tags by searching,
// so the ~30 tags of the scheme don't all sit on the page.
import {TAGS, tagById, tagClass, dimensionOf, searchTags} from '../model/tags.js';
import {esc} from './util.js';

/** @typedef {import('../model/types.js').TagFilter} TagFilter */
/** @typedef {import('../model/types.js').Exercise} Exercise */

/** @returns {TagFilter} */
export const emptyFilter = () => ({allOf: [], anyOf: [], noneOf: []});

/** Every allOf tag, at least one anyOf tag (if any are given), no noneOf tag. @param {Exercise} ex @param {TagFilter} f */
export function matchesFilter(ex, f) {
	const has = id => ex.tagIds.includes(id);
	return f.allOf.every(has) && (!f.anyOf.length || f.anyOf.some(has)) && !f.noneOf.some(has);
}

export const isEmptyFilter = f => !f.allOf.length && !f.anyOf.length && !f.noneOf.length;

/** A routine slot's filter needs at least one "must have" or "any of" tag (SPEC §4.4). @param {TagFilter} f */
export const isValidSlotFilter = f => f.allOf.length > 0 || f.anyOf.length > 0;

const STATES = ['allOf', 'anyOf', 'noneOf'];
const MARK = {allOf: '+', anyOf: '~', noneOf: '−'};
const TITLE = {allOf: 'must have', anyOf: 'any of', noneOf: 'must not have'};

const stateOf = (f, id) => STATES.find(k => f[k].includes(id)) ?? null;
const remove = (f, id) => {for (const k of STATES) f[k] = f[k].filter(x => x !== id);};
// The filter's tags in scheme order; ids no longer in the scheme are left out.
const used = f => TAGS.filter(t => stateOf(f, t.id));

/** Read-only chips of the tags a filter uses, e.g. "+tone ~scale −advanced". @param {TagFilter} f */
export function filterSummary(f) {
	return used(f).map(t => {
		const s = stateOf(f, t.id);
		return `<span class="tag fchip ${tagClass(t)}" data-state="${s}" title="${TITLE[s]}"><b>${MARK[s]}</b>${esc(t.name)}</span>`;
	}).join('');
}

// --- editor -----------------------------------------------------------------
// A tag added by search starts as "must have". Clicking its chip switches + → ~ → − → +, × removes it.

/** HTML of the filter editor for `f`; wire it once with bindFilterEditor(). @param {TagFilter} f */
export function filterEditor(f) {
	const chips = used(f).map(t => {
		const s = stateOf(f, t.id);
		return `<span class="tag fchip ${tagClass(t)}" data-state="${s}">
			<button type="button" data-filter-tag="${t.id}" title="${TITLE[s]} (click to change)"><b>${MARK[s]}</b>${esc(t.name)}</button><button type="button" data-filter-remove="${t.id}" title="Remove" aria-label="Remove ${esc(t.name)}">×</button>
		</span>`;
	}).join('');
	return `
		${chips ? `<div class="tags">${chips}</div>` : ''}
		<div class="tagsearch">
			<input type="search" data-filter-search placeholder="add a tag: tone, scale, level, piano…" autocomplete="off" aria-label="Search tags to add">
			<div class="suggest" data-filter-suggest hidden></div>
		</div>
		${chips ? '<p class="hint">click a tag to switch: <b>+</b> must have · <b>~</b> any of · <b>−</b> must not have</p>' : ''}`;
}

// At most SUGGESTED matches, enough for a whole dimension ("instrument").
const SUGGESTED = 14;
function suggestions(f, query) {
	const found = searchTags(query).filter(t => !stateOf(f, t.id));
	if (!found.length) return '<p class="hint">no tag matches</p>';
	return found.slice(0, SUGGESTED).map(t => `
		<button type="button" class="sugg" data-filter-add="${t.id}"><span class="tag ${tagClass(t)}">${esc(t.name)}</span><span class="soft">${dimensionOf(t).name}</span></button>`).join('')
		+ (found.length > SUGGESTED ? `<p class="hint">${found.length - SUGGESTED} more · keep typing</p>` : '');
}

/**
 * Wires the filter editor that is (now or later) rendered inside `root`; events are delegated.
 * `getFilter()` gives the filter being edited, or null; `onChange()` re-renders after a change.
 * After adding a tag the search box is focused again, for adding the next one.
 */
export function bindFilterEditor(root, getFilter, onChange) {
	const box = () => root.querySelector('[data-filter-suggest]');
	const showSuggestions = input => {
		const f = getFilter();
		if (!f) return;
		box().innerHTML = suggestions(f, input.value);
		box().hidden = !input.value.trim();
	};
	const add = id => {
		const f = getFilter();
		remove(f, id);
		f.allOf.push(id);
		onChange();
		root.querySelector('[data-filter-search]')?.focus();
	};
	root.addEventListener('input', e => {
		if (e.target.matches('[data-filter-search]')) showSuggestions(e.target);
	});
	root.addEventListener('keydown', e => {
		const inSearch = e.target.matches('[data-filter-search]'), inList = e.target.closest('[data-filter-suggest]');
		if (!inSearch && !inList) return;
		const options = [...box().querySelectorAll('[data-filter-add]')], i = options.indexOf(e.target);
		if (inSearch && e.key === 'Enter') {
			e.preventDefault();
			if (options[0]) add(options[0].dataset.filterAdd);
		} else if (e.key === 'ArrowDown' && options.length) {
			e.preventDefault();
			options[Math.min(i + 1, options.length - 1)].focus();
		} else if (e.key === 'ArrowUp' && inList) {
			e.preventDefault();
			(i > 0 ? options[i - 1] : root.querySelector('[data-filter-search]')).focus();
		} else if (e.key === 'Escape' && inSearch && e.target.value) {
			e.preventDefault();
			e.target.value = '';
			showSuggestions(e.target);
		}
	});
	root.addEventListener('click', e => {
		const f = getFilter(), b = e.target.closest('[data-filter-add], [data-filter-tag], [data-filter-remove]');
		if (!f || !b) return;
		const {filterAdd, filterTag, filterRemove} = b.dataset;
		if (filterAdd) return add(filterAdd);
		if (filterTag && tagById(filterTag)) {
			const next = STATES[(STATES.indexOf(stateOf(f, filterTag)) + 1) % STATES.length];
			remove(f, filterTag);
			f[next].push(filterTag);
		}
		if (filterRemove) remove(f, filterRemove);
		onChange();
	});
}
