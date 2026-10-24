// Tags (SPEC §4.2, §11): the fixed tagging scheme from config.js, with lookups, search and chips.
// Tags aren't stored; exercises and routine filters refer to them by id.
import {TAG_SCHEME} from './config.js';
import {esc} from '../ui/util.js';

/** @typedef {import('./types.js').Tag} Tag */

const slug = name => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** The dimensions of the scheme, in display order (skill area first). */
export const DIMENSIONS = TAG_SCHEME;

/** Every tag, in scheme order: by dimension, then as listed there. @type {Tag[]} */
export const TAGS = TAG_SCHEME.flatMap(d => d.values.map(name => ({id: `${d.id}:${slug(name)}`, name, dimension: d.id})));

const byId = new Map(TAGS.map(t => [t.id, t]));
/** The tag with this id, or undefined for an id that isn't in the scheme (any more). */
export const tagById = id => byId.get(id);
export const dimensionOf = t => TAG_SCHEME.find(d => d.id === t.dimension);
export const tagClass = t => dimensionOf(t).tint;

/** The known tags among `ids`, in scheme order. @param {string[]} ids */
export const sortTags = ids => TAGS.filter(t => ids.includes(t.id));

/** Coloured chips for an exercise's tags; the colour shows the dimension. */
export const tagChips = tagIds => sortTags(tagIds)
	.map(t => `<span class="tag ${tagClass(t)}" title="${dimensionOf(t).name}">${esc(t.name)}</span>`).join('');

/**
 * The tag a string names, ignoring case and surrounding spaces: its value ("flute"), its id
 * ("instrument:flute") or "<dimension>: <value>" ("instrument: flute"). Values are unique across
 * the scheme. Undefined if there's no such tag.
 */
export function findTag(text) {
	const s = text.trim().toLowerCase();
	const [, dim, value] = s.match(/^([^:]+):\s*(.+)$/) ?? [];
	return byId.get(s) ?? TAGS.find(t => t.name === s)
		?? (dim && TAGS.find(t => t.name === value.trim() && [t.dimension, dimensionOf(t).name].includes(dim.trim())));
}

/** Tags whose name or dimension name contains every word of `query` ("level" finds all levels). */
export function searchTags(query) {
	const words = query.toLowerCase().split(/\s+/).filter(Boolean);
	return words.length ? TAGS.filter(t => words.every(w => `${t.name} ${dimensionOf(t).name}`.toLowerCase().includes(w))) : [];
}
