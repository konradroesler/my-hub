// The lookahead beat scheduler (site/practice/js/tools/scheduler.js), driven by a fake clock.
import {test, beforeEach} from 'node:test';
import assert from 'node:assert/strict';

// The scheduler ticks from a Worker; tests call tick() themselves instead.
globalThis.Worker = class {postMessage() {}};
const {createScheduler, LOOKAHEAD} = await import('../../site/practice/js/tools/scheduler.js');

let ac, beats, s;
const close = (a, b) => Math.abs(a - b) < 1e-9;
const advance = t => {ac.currentTime = t; s.tick();};

beforeEach(() => {
	ac = {currentTime: 10};
	beats = [];
	s = createScheduler(ac, (time, beat) => beats.push({time, beat}), 120);
});

test('beats come every 60/bpm seconds, each handed out once, up to LOOKAHEAD ahead', () => {
	s.start();
	for (let t = 10; t <= 12; t += 0.025) advance(t);
	assert.deepEqual(beats.map(b => b.beat), beats.map((_, i) => i));
	beats.forEach((b, i) => assert.ok(close(b.time, 10.05 + i * 0.5), `beat ${i} at ${b.time}`));
	assert.ok(beats.at(-1).time < ac.currentTime + LOOKAHEAD);
	s.stop();
});

test('no beat is scheduled in the past', () => {
	s.start();
	for (let t = 10; t <= 11; t += 0.025) {
		const before = beats.length;
		advance(t);
		for (const b of beats.slice(before)) assert.ok(b.time >= t, `beat ${b.beat} at ${b.time} handed out at ${t}`);
	}
	s.stop();
});

test('a stalled page skips missed beats instead of playing them late', () => {
	s.start();
	advance(10.1);
	advance(13);   // ~5 beats were due meanwhile
	const late = beats.filter(b => b.time < 13);
	assert.ok(late.every(b => b.time <= 10.1 + LOOKAHEAD));
	// beat numbers keep counting through the gap, so bar positions stay right
	assert.ok(beats.at(-1).beat >= 6);
	s.stop();
});

test('a tempo change applies from the next beat, with no gap and no double beat', () => {
	s.start();
	advance(10.5);             // beats at 10.05 and 10.55 handed out
	s.setTempo(60);
	for (let t = 10.5; t <= 14; t += 0.025) advance(t);
	const times = beats.map(b => b.time);
	assert.ok(close(times[0], 10.05) && close(times[1], 10.55));
	for (let i = 2; i < times.length; i++) assert.ok(close(times[i] - times[i - 1], 1), `gap before beat ${i}`);
	s.stop();
});

test('running() follows start() and stop()', () => {
	assert.equal(s.running(), false);
	s.start();
	assert.equal(s.running(), true);
	s.stop();
	assert.equal(s.running(), false);
});
