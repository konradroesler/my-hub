// Drone (SPEC §13.4): one or more sustained notes (e.g. root and fifth) to play against. Synthesized:
// per note three slightly detuned sawtooth voices (spread across the stereo field) and a sine for
// body, all notes through one lowpass filter whose cutoff drifts slowly (an LFO), with a slow attack
// and release. A changed note crossfades into the new one. The notes share a fixed level budget, so
// several at once don't clip. To use a sampled tone instead, replace voice().
import {isObject} from '../ui/util.js';

// Tuning reference: the frequency of A4 (Hz).
const A4 = 440;
// Pitch class names as shown and stored ("Eb3"); input may also use ♯/♭ or the other spelling.
const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const LETTERS = {C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11};
export const OCTAVE_MIN = 1, OCTAVE_MAX = 5, MAX_NOTES = 4;
const MIDI_MIN = (OCTAVE_MIN + 1) * 12, MIDI_MAX = (OCTAVE_MAX + 1) * 12 + 11;  // C1 … B5
const DEFAULT_NOTES = ['C3'];
// Time constants (s) of the gain changes: attack ≈ 300 ms, release ≈ 500 ms, and ≈ 200 ms to change,
// add or remove a note while it sounds (all notes move with the same constant, so their sum stays LEVEL).
const ATTACK = 0.1, RELEASE = 0.15, FADE = 0.06;
// The voices of one note: [type, detune (cents), pan, gain].
const PARTS = [['sawtooth', -7, -0.4, 0.22], ['sawtooth', 0, 0, 0.22], ['sawtooth', 7, 0.4, 0.22], ['sine', 0, 0, 0.35]];
// Gain of all notes together; each of n notes gets LEVEL / n. One note peaks at no more than half
// its gain (measured over C1 … B5), so any notes together stay below 0.85 at full volume.
const LEVEL = 1.7;
// Lowpass cutoff (Hz) and its slow drift.
const CUTOFF = 1300, LFO_RATE = 0.11, LFO_DEPTH = 350;
// On destroy everything stops this soon (s); the host fades the channel out meanwhile. Not the full
// release: leaving the player suspends the context, which would freeze voices that are still fading.
const CUT = 0.15;

const pitchClass = midi => ((midi % 12) + 12) % 12;
const octaveOf = midi => Math.floor(midi / 12) - 1;
const noteName = midi => NAMES[pitchClass(midi)] + octaveOf(midi);
const freq = midi => A4 * 2 ** ((midi - 69) / 12);
// For display: ♯ and ♭ instead of # and b.
const show = name => name.replace('#', '♯').replace(/^([A-G])b/, '$1♭');

/**
 * A note name to a MIDI number, or null: a letter, an optional ♯/♭ (also # or b) and an optional
 * octave. Without an octave, the note is put between A2 and G♯3.
 * @param {unknown} s
 */
function parseNote(s) {
	const m = typeof s === 'string' && /^\s*([A-Ga-g])([#b♯♭]?)(\d)?\s*$/.exec(s);
	if (!m) return null;
	const pc = LETTERS[m[1].toUpperCase()] + ({'#': 1, '♯': 1, b: -1, '♭': -1}[m[2]] ?? 0);
	const midi = m[3] == null ? (pitchClass(pc) >= 9 ? 3 : 4) * 12 + pitchClass(pc) : (Number(m[3]) + 1) * 12 + pc;
	return midi >= MIDI_MIN && midi <= MIDI_MAX ? midi : null;
}

/** @type {import('./registry.js').ToolDef} */
export const drone = {
	id: 'drone',
	label: 'drone',
	// Default settings per exercise: the notes, e.g. {notes: ['D3', 'A3']}.
	formFields: settings => `
		<label class="inline">
			<input type="text" data-tf="notes" value="${(settings.notes ?? []).join(' ')}" placeholder="${DEFAULT_NOTES.join(' ')}" aria-label="drone notes" spellcheck="false" autocomplete="off">
			notes
		</label>
		<p class="hint">e.g. D3 A3 (root and fifth), up to ${MAX_NOTES}; a note without an octave sounds between A2 and G♯3</p>`,
	readForm(el) {
		const text = /** @type {HTMLInputElement} */ (el.querySelector('[data-tf="notes"]')).value.trim();
		return text ? {notes: text.split(/[\s,]+/)} : {};
	},
	validate(raw) {
		if (!isObject(raw)) return {errors: ['settings must be an object, e.g. {"notes": ["D3", "A3"]}']};
		const errors = [], settings = {};
		for (const [key, v] of Object.entries(raw)) {
			if (key !== 'notes') {
				errors.push(`unknown setting "${key}"`);
				continue;
			}
			if (!Array.isArray(v) || !v.length || v.length > MAX_NOTES) {
				errors.push(`notes must be a list of 1 to ${MAX_NOTES} notes, e.g. ["D3", "A3"]`);
				continue;
			}
			const midis = v.map(parseNote);
			const bad = v.filter((_, i) => midis[i] == null);
			if (bad.length) errors.push(`not a note: ${bad.map(b => JSON.stringify(b)).join(', ')} (a note is C to B, optionally with # or b, and an octave from ${OCTAVE_MIN} to ${OCTAVE_MAX}, e.g. "Bb2")`);
			else if (new Set(midis).size < midis.length) errors.push('a note is listed twice');
			else if (midis.map(noteName).join() !== DEFAULT_NOTES.join()) settings.notes = midis.map(noteName);
		}
		return errors.length ? {errors} : {settings, errors};
	},
	describe: settings => (settings.notes ?? []).map(show).join(' '),
	mount(el, settings, ctx) {
		let notes = (Array.isArray(settings.notes) ? settings.notes : []).map(parseNote).filter(m => m != null).slice(0, MAX_NOTES);
		if (!notes.length) notes = DEFAULT_NOTES.map(parseNote);
		let playing = false, destroyed = false;
		/** @type {{ac: AudioContext, filter: BiquadFilterNode, lfo: OscillatorNode, lfoGain: GainNode} | null} */
		let a = null;
		// One voice per note while sounding, in the order of `notes`.
		/** @type {{gain: GainNode, oscs: OscillatorNode[]}[]} */
		let voices = [];
		// Released voices still fading out.
		const fading = new Set();

		el.innerHTML = `
			<button class="pill sage toolplay" data-d="play"></button>
			<span class="dnotes"></span>
			<button class="icon toolhead" data-d="add" aria-label="add a note" title="add a note">+</button>`;
		const $d = name => /** @type {HTMLElement} */ (el.querySelector(`[data-d="${name}"]`));

		function render() {
			$d('play').textContent = playing ? '■' : '▶';
			$d('play').setAttribute('aria-label', playing ? 'stop drone' : 'start drone');
			$d('play').classList.toggle('sage', !playing);
			$d('play').classList.toggle('peach', playing);
		}

		function renderNotes() {
			el.querySelector('.dnotes').innerHTML = notes.map((midi, i) => `
				<span class="dnote">
					<select data-d="pc" data-i="${i}" aria-label="note ${i + 1}">
						${NAMES.map((n, pc) => `<option value="${pc}"${pc === pitchClass(midi) ? ' selected' : ''}>${show(n)}</option>`).join('')}
					</select>
					<select data-d="oct" data-i="${i}" aria-label="note ${i + 1} octave">
						${Array.from({length: OCTAVE_MAX - OCTAVE_MIN + 1}, (_, k) => OCTAVE_MIN + k).map(o => `<option${o === octaveOf(midi) ? ' selected' : ''}>${o}</option>`).join('')}
					</select>
					${notes.length > 1 ? `<button class="icon" data-d="remove" data-i="${i}" aria-label="remove note ${i + 1}" title="remove">×</button>` : ''}
				</span>`).join('');
			$d('add').hidden = notes.length >= MAX_NOTES;
		}

		// --- sound ---
		const level = () => LEVEL / notes.length;

		/** Starts a note fading in with time constant `tau`. @param {number} midi @param {number} tau */
		function voice(midi, tau) {
			const {ac} = a, t = ac.currentTime, f = freq(midi);
			const gain = new GainNode(ac, {gain: 0});
			gain.connect(a.filter);
			const oscs = PARTS.map(([type, detune, pan, g], i) => {
				const osc = new OscillatorNode(ac, {type: /** @type {OscillatorType} */ (type), frequency: f, detune: /** @type {number} */ (detune)});
				osc.connect(new GainNode(ac, {gain: /** @type {number} */ (g)})).connect(new StereoPannerNode(ac, {pan: /** @type {number} */ (pan)})).connect(gain);
				// staggered starts, so the voices' phases (and so their peaks) don't line up
				osc.start(t + i / (PARTS.length * f));
				return osc;
			});
			gain.gain.setTargetAtTime(level(), t, tau);
			return {gain, oscs};
		}

		/** Fades a note out with time constant `tau`, then stops it. */
		function release(v, tau) {
			const t = a.ac.currentTime;
			v.gain.gain.setTargetAtTime(0, t, tau);
			v.oscs.forEach(o => o.stop(t + tau * 10));
			fading.add(v);
			v.oscs[0].onended = () => {
				v.gain.disconnect();
				fading.delete(v);
			};
		}

		// After adding or removing a note, the others move to the new share of the level.
		function relevel() {
			voices.forEach(v => v.gain.gain.setTargetAtTime(level(), a.ac.currentTime, FADE));
		}

		async function play() {
			if (playing) return;
			playing = true;
			render();
			const {ac, out} = await ctx.audio();
			if (destroyed || !playing || voices.length) return;
			if (!a) {
				const filter = new BiquadFilterNode(ac, {type: 'lowpass', frequency: CUTOFF, Q: 0.5});
				filter.connect(out);
				const lfo = new OscillatorNode(ac, {frequency: LFO_RATE});
				const lfoGain = new GainNode(ac, {gain: LFO_DEPTH});
				lfo.connect(lfoGain).connect(filter.frequency);
				lfo.start();
				a = {ac, filter, lfo, lfoGain};
			}
			voices = notes.map(midi => voice(midi, ATTACK));
		}

		function stop() {
			if (!playing) return;
			playing = false;
			voices.forEach(v => release(v, RELEASE));
			voices = [];
			render();
		}

		/** Sets note `i` (crossfading if it sounds). */
		function setNote(i, midi) {
			if (midi === notes[i]) return;
			notes[i] = midi;
			if (voices[i]) {
				release(voices[i], FADE);
				voices[i] = voice(midi, FADE);
			}
		}

		// A new note: the first of fifth, octave, third, … above the first note that isn't there yet.
		function addNote() {
			if (notes.length >= MAX_NOTES) return;
			const midi = [7, 12, 4, 3, 5, 9, 2, 10, 11, 1, 6, 8]
				.map(i => notes[0] + i > MIDI_MAX ? notes[0] + i - 12 : notes[0] + i)
				.find(m => !notes.includes(m));
			notes.push(midi);
			if (voices.length) {
				relevel();
				voices.push(voice(midi, FADE));
			}
			renderNotes();
		}

		function removeNote(i) {
			if (notes.length < 2) return;
			notes.splice(i, 1);
			if (voices.length) {
				release(voices.splice(i, 1)[0], FADE);
				relevel();
			}
			renderNotes();
		}

		el.addEventListener('click', e => {
			const button = /** @type {HTMLElement} */ (e.target).closest('button[data-d]');
			const d = button?.dataset.d;
			if (d === 'play') playing ? stop() : play();
			if (d === 'add') addNote();
			if (d === 'remove') removeNote(Number(button.dataset.i));
		});
		el.addEventListener('change', e => {
			const select = /** @type {HTMLSelectElement} */ (e.target);
			const i = Number(select.dataset.i), midi = notes[i];
			if (select.dataset.d === 'pc') setNote(i, (octaveOf(midi) + 1) * 12 + Number(select.value));
			if (select.dataset.d === 'oct') setNote(i, (Number(select.value) + 1) * 12 + pitchClass(midi));
		});
		render();
		renderNotes();

		return {
			sounding: () => playing,
			start: play,
			stop,
			destroy() {
				stop();
				destroyed = true;
				if (a) {
					const end = a.ac.currentTime + CUT;
					fading.forEach(v => v.oscs.forEach(o => o.stop(end)));
					a.lfo.stop(end);
					a.lfo.onended = () => {
						a.lfoGain.disconnect();
						a.filter.disconnect();
					};
				}
			},
			settings: () => ({notes: notes.map(noteName)}),
		};
	},
};
