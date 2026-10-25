// Lookahead scheduler for anything rhythmic. A Worker (tick-worker.js) ticks every TICK_MS, and each
// tick hands the beats of the next LOOKAHEAD seconds to a callback with their exact AudioContext time,
// at which the callback schedules its sounds. Sounds are never played from a timer directly, so they
// stay on the beat however late a tick runs.

const TICK_MS = 25;
export const LOOKAHEAD = 0.12;
// Delay of the first beat after start(), so it isn't late already.
const START_DELAY = 0.05;

/** @type {Worker | null} */
let worker = null;
/** @type {Set<Scheduler>} */
const running = new Set();

/** @typedef {{start: () => void, stop: () => void, setTempo: (bpm: number) => void, running: () => boolean, tick: () => void}} Scheduler */

// One Worker ticks all running schedulers; it stops ticking while none runs.
function setRunning(s, on) {
	const before = running.size;
	if (on) running.add(s);
	else running.delete(s);
	if (!worker) {
		worker = new Worker(new URL('./tick-worker.js', import.meta.url));
		worker.onmessage = () => running.forEach(r => r.tick());
	}
	if (!before !== !running.size) worker.postMessage(running.size ? TICK_MS : 0);
}

/**
 * A beat clock on `ac`. `onBeat(time, beat)` runs once per beat, up to LOOKAHEAD s ahead, with the
 * beat's audio time and its index (0 at start()). A tempo change applies from the next beat not yet
 * handed out: it follows the last one at the new interval (or comes at once if that's past already),
 * so there's no gap and no double beat.
 * Beats whose time passed before they could be handed out (a stalled page) are skipped, not played late.
 * @param {AudioContext} ac @param {(time: number, beat: number) => void} onBeat @param {number} [bpm]
 * @returns {Scheduler}
 */
export function createScheduler(ac, onBeat, bpm = 120) {
	let beat = 0, next = 0;
	/** @type {number | null} */
	let last = null;
	/** @type {Scheduler} */
	const s = {
		tick() {
			const now = ac.currentTime;
			for (; next < now; next += 60 / bpm) beat++;
			for (; next < now + LOOKAHEAD; next += 60 / bpm) {
				onBeat(next, beat++);
				last = next;
			}
		},
		start() {
			beat = 0;
			last = null;
			next = ac.currentTime + START_DELAY;
			setRunning(s, true);
			s.tick();
		},
		stop: () => setRunning(s, false),
		// Faster, the next beat may be due already; it then comes right away instead of being skipped.
		setTempo(b) {
			bpm = b;
			if (last == null || !running.has(s)) return;
			next = Math.max(last + 60 / bpm, ac.currentTime + START_DELAY);
			s.tick();
		},
		running: () => running.has(s),
	};
	return s;
}
