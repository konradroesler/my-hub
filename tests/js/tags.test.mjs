// The fixed tagging scheme and tag filters (site/practice/js/model/tags.js, ui/filter.js).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {TAGS, tagById, findTag, searchTags, sortTags} from '../../site/practice/js/model/tags.js';
import {matchesFilter, isValidSlotFilter, isEmptyFilter, emptyFilter} from '../../site/practice/js/ui/filter.js';

test('tag ids are "<dimension>:<slug>" and unique', () => {
	assert.ok(TAGS.length > 0);
	for (const t of TAGS) assert.match(t.id, /^[a-z]+:[a-z0-9]+(-[a-z0-9]+)*$/);
	assert.equal(new Set(TAGS.map(t => t.id)).size, TAGS.length);
	assert.equal(tagById('skill:time-rhythm').name, 'time/rhythm');
	assert.equal(tagById('skill:nope'), undefined);
});

test('tag values are unique across dimensions, so findTag by value is unambiguous', () => {
	const names = TAGS.map(t => t.name);
	assert.equal(new Set(names).size, names.length);
});

test('findTag accepts a value, an id or "dimension: value", ignoring case', () => {
	assert.equal(findTag('Flute').id, 'instrument:flute');
	assert.equal(findTag('  instrument:flute ').id, 'instrument:flute');
	assert.equal(findTag('instrument: flute').id, 'instrument:flute');
	assert.equal(findTag('Skill Area: Tone').id, 'skill:tone');
	assert.equal(findTag('time/rhythm').id, 'skill:time-rhythm');
	assert.equal(findTag('level: flute'), undefined);
	assert.equal(findTag('kazoo'), undefined);
});

test('searchTags needs every word in the value or dimension name', () => {
	const levels = searchTags('level');
	assert.deepEqual(levels.map(t => t.dimension), ['level', 'level', 'level']);
	assert.deepEqual(searchTags('instrument fl').map(t => t.id), ['instrument:flute']);
	assert.deepEqual(searchTags('   '), []);
});

test('sortTags puts ids in scheme order and drops unknown ones', () => {
	assert.deepEqual(sortTags(['level:advanced', 'gone:tag', 'skill:tone']).map(t => t.id), ['skill:tone', 'level:advanced']);
});

test('matchesFilter: all of allOf, one of anyOf, none of noneOf', () => {
	const ex = {tagIds: ['skill:tone', 'material:long-tones', 'level:beginner']};
	const f = (allOf = [], anyOf = [], noneOf = []) => ({allOf, anyOf, noneOf});
	assert.ok(matchesFilter(ex, f()));
	assert.ok(matchesFilter(ex, f(['skill:tone', 'level:beginner'])));
	assert.ok(!matchesFilter(ex, f(['skill:tone', 'level:advanced'])));
	assert.ok(matchesFilter(ex, f([], ['level:advanced', 'level:beginner'])));
	assert.ok(!matchesFilter(ex, f([], ['level:advanced'])));
	assert.ok(!matchesFilter(ex, f(['skill:tone'], [], ['material:long-tones'])));
});

test('a slot filter needs a "must have" or "any of" tag', () => {
	assert.ok(isEmptyFilter(emptyFilter()));
	assert.ok(!isValidSlotFilter(emptyFilter()));
	assert.ok(!isValidSlotFilter({allOf: [], anyOf: [], noneOf: ['level:advanced']}));
	assert.ok(isValidSlotFilter({allOf: [], anyOf: ['skill:tone'], noneOf: []}));
});
