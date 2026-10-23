// Tags (SPEC §4.2, §5.3, §5.4): lookups, chips, and the tag management view.
import {doc, persist, newId, now} from './storage.js';
import {TAG_COLORS} from './config.js';
import {esc, byName, plural, list} from './util.js';

/** @typedef {import('./types.js').Tag} Tag */

export const tagById = id => doc.tags.find(t => t.id === id);
export const tagByName = name => doc.tags.find(t => t.name.toLowerCase() === name.trim().toLowerCase());
export const tagClass = t => TAG_COLORS.includes(t.color) ? t.color : '';

/** Skill tags first, then by name. @param {Tag[]} [tags] */
export const sortedTags = (tags = doc.tags) => [...tags].sort((a, b) => a.kind === b.kind ? byName(a, b) : a.kind === 'skill' ? -1 : 1);

/** Coloured chips for an exercise's tags. */
export const tagChips = tagIds => sortedTags(tagIds.map(tagById).filter(Boolean))
	.map(t => `<span class="tag ${tagClass(t)}" title="${t.kind}">${esc(t.name)}</span>`).join('');

/** Adds a tag (not yet persisted). Throws with a user-facing message if the name is empty or taken. */
export function createTag(name, kind) {
	name = name.trim();
	checkName(name);
	const t = now();
	const tag = {id: newId(), name, kind, createdAt: t, updatedAt: t};
	doc.tags.push(tag);
	return tag;
}

function checkName(name, self = null) {
	if (!name) throw new Error('tag name is empty');
	const other = tagByName(name);
	if (other && other !== self) throw new Error(`a tag named "${other.name}" already exists`);
}

const filterTagIds = slot => [...slot.filter.allOf, ...slot.filter.anyOf, ...slot.filter.noneOf];
// Routines with a filter slot that uses the tag.
const routinesUsing = id => doc.routines.filter(r => r.slots.some(s => s.kind === 'filter' && filterTagIds(s).includes(id)));
const exercisesUsing = id => doc.exercises.filter(e => e.tagIds.includes(id));

// --- view -------------------------------------------------------------------
// Error messages shown in the "new tag" card and in the tag list card.
const errors = {tagAddError: '', tagError: ''};

export function renderTags() {
	const tags = sortedTags();
	const row = t => {
		const used = exercisesUsing(t.id).length, routines = routinesUsing(t.id).length;
		return `
		<div class="tagrow" data-id="${t.id}">
			<button type="button" class="swatch ${tagClass(t)}" data-act="color" title="colour: ${t.color || 'none'} (click to change)" aria-label="Change colour"></button>
			<input type="text" value="${esc(t.name)}" data-act="rename" aria-label="Tag name">
			<select data-act="kind" aria-label="Kind">
				<option value="skill" ${t.kind === 'skill' ? 'selected' : ''}>skill</option>
				<option value="meta" ${t.kind === 'meta' ? 'selected' : ''}>meta</option>
			</select>
			<span class="usage">${plural(used, 'exercise')}${routines ? ' · ' + plural(routines, 'routine') : ''}</span>
			<button type="button" class="icon" data-act="delete" title="Delete tag" aria-label="Delete tag">×</button>
		</div>`;
	};
	const group = kind => {
		const ts = tags.filter(t => t.kind === kind);
		return ts.length ? `<div class="group sub">${kind} tags</div>` + ts.map(row).join('') : '';
	};
	$('tagCount').textContent = tags.length || '';
	$('tagList').innerHTML = tags.length ? group('skill') + group('meta') : '<p class="empty">no tags yet</p>';
	for (const [id, message] of Object.entries(errors)) Object.assign($(id), {textContent: message, hidden: !message});
}

function fail(message, where = 'tagError') {
	errors.tagAddError = errors.tagError = '';
	errors[where] = message;
	renderTags();
}

const clearErrors = () => errors.tagAddError = errors.tagError = '';

$('tagAdd').addEventListener('submit', e => {
	e.preventDefault();
	try {createTag($('tagName').value, $('tagKind').value);}
	catch (err) {return fail(err.message, 'tagAddError');}
	$('tagName').value = '';
	clearErrors();
	persist();
	renderTags();
});

$('tagList').addEventListener('click', e => {
	const b = e.target.closest('button[data-act]');
	if (!b) return;
	const tag = tagById(b.closest('.tagrow').dataset.id);
	clearErrors();
	if (b.dataset.act === 'color') {
		// cycle: none → each tint → none
		const next = TAG_COLORS[TAG_COLORS.indexOf(tag.color) + 1];
		if (next) tag.color = next;
		else delete tag.color;
		touch(tag);
	}
	if (b.dataset.act === 'delete') deleteTag(tag);
});

$('tagList').addEventListener('change', e => {
	const el = e.target.closest('[data-act]');
	if (!el) return;
	const tag = tagById(el.closest('.tagrow').dataset.id);
	clearErrors();
	if (el.dataset.act === 'kind') tag.kind = el.value;
	if (el.dataset.act === 'rename') {
		const name = el.value.trim();
		try {checkName(name, tag);}
		catch (err) {return fail(err.message);}
		tag.name = name;
	}
	touch(tag);
});

function touch(tag) {
	tag.updatedAt = now();
	persist();
	renderTags();
}

// Blocked while a routine filter uses the tag; otherwise removes it from all exercises (SPEC §5.3).
function deleteTag(tag) {
	const routines = routinesUsing(tag.id);
	if (routines.length) {
		return fail(`"${tag.name}" can't be deleted: it is used in filters of ${routines.length > 1 ? 'routines' : 'routine'} ${list(routines.map(r => `"${r.name}"`))}.`);
	}
	const exercises = exercisesUsing(tag.id);
	if (!confirm(`Delete tag "${tag.name}"?` + (exercises.length ? ` It will be removed from ${plural(exercises.length, 'exercise')}.` : ''))) return;
	const t = now();
	for (const ex of exercises) {
		ex.tagIds = ex.tagIds.filter(id => id !== tag.id);
		ex.updatedAt = t;
	}
	doc.tags.splice(doc.tags.indexOf(tag), 1);
	persist();
	renderTags();
}
