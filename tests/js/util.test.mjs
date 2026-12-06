// Formatting and parsing helpers of the practice app (site/practice/js/ui/util.js).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {esc, fmtDuration, parseDuration, plural, list, isObject, daysBetween} from '../../site/practice/js/ui/util.js';

test('esc escapes HTML special characters and tolerates null', () => {
	assert.equal(esc(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
	assert.equal(esc(null), '');
	assert.equal(esc(42), '42');
});

test('fmtDuration formats m:ss and h:mm:ss', () => {
	assert.equal(fmtDuration(0), '0:00');
	assert.equal(fmtDuration(330), '5:30');
	assert.equal(fmtDuration(3599), '59:59');
	assert.equal(fmtDuration(3600), '1:00:00');
	assert.equal(fmtDuration(3930), '1:05:30');
});

test('parseDuration reads minutes, m:ss and h:mm:ss', () => {
	assert.equal(parseDuration('5'), 300);
	assert.equal(parseDuration(' 5:30 '), 330);
	assert.equal(parseDuration('1:05:30'), 3930);
	assert.equal(parseDuration(''), null);
	assert.equal(parseDuration('   '), null);
	for (const bad of ['abc', '5:', '5:300', '-5', '1.5']) assert.ok(Number.isNaN(parseDuration(bad)), bad);
});

test('parseDuration and fmtDuration round-trip', () => {
	for (const sec of [60, 330, 3600, 3930, 7199]) assert.equal(parseDuration(fmtDuration(sec)), sec);
});

test('plural and list', () => {
	assert.equal(plural(1, 'exercise'), '1 exercise');
	assert.equal(plural(3, 'exercise'), '3 exercises');
	assert.equal(plural(2, 'entry', 'entries'), '2 entries');
	assert.equal(list([]), '');
	assert.equal(list(['A']), 'A');
	assert.equal(list(['A', 'B']), 'A and B');
	assert.equal(list(['A', 'B', 'C']), 'A, B and C');
});

test('isObject accepts plain objects only', () => {
	assert.ok(isObject({}));
	for (const v of [null, undefined, [], 'x', 1]) assert.ok(!isObject(v), String(v));
});

test('daysBetween counts calendar days, not 24h spans', () => {
	const evening = new Date(2026, 0, 1, 23, 30).getTime();
	const morning = new Date(2026, 0, 2, 0, 30).getTime();
	assert.equal(daysBetween(evening, morning), 1);
	assert.equal(daysBetween(morning, morning), 0);
	assert.equal(daysBetween(new Date(2026, 0, 1).getTime(), new Date(2026, 1, 1).getTime()), 31);
});
