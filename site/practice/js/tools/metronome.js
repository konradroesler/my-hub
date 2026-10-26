// Metronome (SPEC §13.3): play/stop, bpm, beats per bar with an accented first beat, and a row of
// dots that lights the current beat. Beats come from the lookahead scheduler; the dots follow the
// audio clock (the beats queued with their audio time are shown once the clock reaches them).
// The clicks are synthesized woodblock-like sounds, rendered once into AudioBuffers. To use a
// sample instead, decode it with loadSample() from audio.js in sounds().
import {createScheduler} from './scheduler.js';
import {isObject} from '../ui/util.js';

export const BPM_MIN = 20, BPM_MAX = 300, BEATS_MAX = 12;
const DEFAULT_BPM = 80, DEFAULT_BEATS = 4;
// Fundamentals (Hz) and peak levels of the clicks; the accent is a fifth higher and louder.
const NORMAL = {freq: 880, peak: 0.6}, ACCENT = {freq: 1320, peak: 0.9};

const clampBpm = n => Math.min(BPM_MAX, Math.max(BPM_MIN, Math.round(n)));

/**
 * One click: a few damped partials of a struck wooden bar (inharmonic ratios), a 1 ms noise burst
 * for the strike, a 0.5 ms fade-in and a 10 ms fade-out to exact silence, scaled to `peak`.
 * @param {AudioContext} ac @param {{freq: number, peak: number}} sound
 */
function clickBuffer(ac, {freq, peak}) {
	const sr = ac.sampleRate, n = Math.round(sr * 0.08);
	const buffer = ac.createBuffer(1, n, sr), d = buffer.getChannelData(0);
	const partials = [[1, 1, 0.025], [2.76, 0.35, 0.012], [5.4, 0.12, 0.006]];  // ratio, amplitude, decay (s)
	let max = 0;
	for (let i = 0; i < n; i++) {
		const t = i / sr;
		let x = 0;
		for (const [ratio, amp, decay] of partials) x += amp * Math.sin(2 * Math.PI * freq * ratio * t) * Math.exp(-t / decay);
		if (t < 0.001) x += (Math.random() * 2 - 1) * 0.3 * (1 - t / 0.001);
		x *= Math.min(1, t / 0.0005) * Math.min(1, (n - 1 - i) / (sr * 0.01));
		d[i] = x;
		max = Math.max(max, Math.abs(x));
	}
	for (let i = 0; i < n; i++) d[i] *= peak / max;
	return buffer;
}

/** @type {WeakMap<AudioContext, {normal: AudioBuffer, accent: AudioBuffer}>} */
const cache = new WeakMap();
function sounds(ac) {
	if (!cache.has(ac)) cache.set(ac, {normal: clickBuffer(ac, NORMAL), accent: clickBuffer(ac, ACCENT)});
	return cache.get(ac);
}

/** @type {import('./registry.js').ToolDef} */
export const metronome = {
	id: 'metronome',
	label: 'metronome',
	// Default settings per exercise: only beatsPerBar. The tempo always comes from the exercise's suggested bpm.
	formFields: settings => `
		<label class="inline">
			<select data-tf="beatsPerBar" aria-label="metronome beats per bar">
				${Array.from({length: BEATS_MAX}, (_, i) => `<option${i + 1 === (settings.beatsPerBar ?? DEFAULT_BEATS) ? ' selected' : ''}>${i + 1}</option>`).join('')}
			</select>
			beats per bar
		</label>
		<p class="hint">the tempo is the suggested bpm, else ${DEFAULT_BPM}</p>`,
	readForm: el => ({beatsPerBar: Number(/** @type {HTMLSelectElement} */ (el.querySelector('[data-tf="beatsPerBar"]')).value)}),
	validate(raw) {
		if (!isObject(raw)) return {errors: ['settings must be an object, e.g. {"beatsPerBar": 3}']};
		const errors = [], settings = {};
		for (const [key, v] of Object.entries(raw)) {
			if (key === 'beatsPerBar') {
				if (!(Number.isInteger(v) && v >= 1 && v <= BEATS_MAX)) errors.push(`beatsPerBar must be a whole number from 1 to ${BEATS_MAX}`);
				else if (v !== DEFAULT_BEATS) settings.beatsPerBar = v;
			} else if (key === 'bpm') errors.push('no bpm here: the tempo is the exercise\'s "bpm"');
			else errors.push(`unknown setting "${key}"`);
		}
		return errors.length ? {errors} : {settings, errors};
	},
	describe: settings => settings.beatsPerBar ? `${settings.beatsPerBar}/bar` : '',
	mount(el, settings, ctx) {
		let bpm = clampBpm(ctx.exercise.suggestedBpm ?? DEFAULT_BPM);
		let beats = Number.isInteger(settings.beatsPerBar) ? Math.min(BEATS_MAX, Math.max(1, settings.beatsPerBar)) : DEFAULT_BEATS;
		let playing = false, destroyed = false, frame = 0;
		// position in the bar of the next beat
		let pos = 0;
		/** @type {{ac: AudioContext, out: AudioNode, sched: import('./scheduler.js').Scheduler} | null} */
		let a = null;
		// beats handed to the audio clock but not shown yet, and the clicks not finished yet
		/** @type {{time: number, pos: number}[]} */
		const queue = [];
		/** @type {Map<AudioBufferSourceNode, number>} */
		const clicks = new Map();

		el.innerHTML = `
			<button class="pill sage toolplay" data-m="play"></button>
			<span class="mbpm">
				<button class="icon" data-m="down" aria-label="slower">−</button>
				<input type="number" data-m="bpm" min="${BPM_MIN}" max="${BPM_MAX}" step="1" aria-label="beats per minute">
				<button class="icon" data-m="up" aria-label="faster">+</button>
				<span class="group">bpm</span>
			</span>
			<span class="mbeats">
				<select data-m="beats" aria-label="beats per bar">
					${Array.from({length: BEATS_MAX}, (_, i) => `<option>${i + 1}</option>`).join('')}
				</select>
				<span class="group">/ bar</span>
			</span>
			<span class="mdots toolhead" aria-hidden="true"></span>`;
		const $m = name => /** @type {HTMLInputElement} */ (el.querySelector(`[data-m="${name}"]`));

		function render() {
			$m('play').textContent = playing ? '■' : '▶';
			$m('play').setAttribute('aria-label', playing ? 'stop metronome' : 'start metronome');
			$m('play').classList.toggle('sage', !playing);
			$m('play').classList.toggle('peach', playing);
			$m('bpm').value = String(bpm);
		}

		function renderDots() {
			$m('beats').value = String(beats);
			el.querySelector('.mdots').innerHTML = Array.from({length: beats}, (_, i) => `<span${i === 0 && beats > 1 ? ' class="acc"' : ''}></span>`).join('');
		}

		function onBeat(time) {
			if (pos >= beats) pos = 0;
			const src = a.ac.createBufferSource();
			const {normal, accent} = sounds(a.ac);
			src.buffer = pos === 0 && beats > 1 ? accent : normal;
			src.connect(a.out);
			src.start(time);
			clicks.set(src, time);
			src.onended = () => clicks.delete(src);
			queue.push({time, pos});
			pos++;
		}

		// Lights the last beat whose time the listener has reached (the audio clock minus output latency).
		function show() {
			const heard = a.ac.currentTime - (a.ac.outputLatency || 0);
			let beat = null;
			while (queue.length && queue[0].time <= heard) beat = queue.shift();
			if (beat) el.querySelectorAll('.mdots span').forEach((d, i) => d.classList.toggle('on', i === beat.pos));
			frame = requestAnimationFrame(show);
		}

		async function play() {
			if (playing) return;
			playing = true;
			render();
			const {ac, out} = await ctx.audio();
			if (destroyed || !playing) return;
			a ??= {ac, out, sched: createScheduler(ac, onBeat, bpm)};
			pos = 0;
			a.sched.setTempo(bpm);
			a.sched.start();
			frame = requestAnimationFrame(show);
		}

		// Clicks already scheduled but not started are cancelled; one that is playing rings out (80 ms).
		function stop() {
			if (!playing) return;
			playing = false;
			if (a) {
				a.sched.stop();
				for (const [src, time] of clicks) if (time > a.ac.currentTime) src.stop();
			}
			queue.length = 0;
			cancelAnimationFrame(frame);
			render();
		}

		function setBpm(n) {
			bpm = Number.isFinite(n) ? clampBpm(n) : bpm;
			a?.sched.setTempo(bpm);
			render();
		}

		el.addEventListener('click', e => {
			const m = /** @type {HTMLElement} */ (e.target).closest('button[data-m]')?.dataset.m;
			if (m === 'play') playing ? stop() : play();
			if (m === 'down') setBpm(bpm - 1);
			if (m === 'up') setBpm(bpm + 1);
		});
		el.addEventListener('change', e => {
			const input = /** @type {HTMLInputElement} */ (e.target);
			if (input.dataset.m === 'bpm') setBpm(input.value === '' ? NaN : Number(input.value));
			if (input.dataset.m === 'beats') {
				beats = Number(input.value);
				renderDots();
			}
		});
		render();
		renderDots();

		return {
			sounding: () => playing,
			start: play,
			stop,
			destroy() {
				stop();
				destroyed = true;
			},
			settings: () => ({beatsPerBar: beats}),
		};
	},
};
