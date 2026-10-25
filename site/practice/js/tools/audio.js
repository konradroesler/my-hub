// Shared audio for the practice tools: one AudioContext for the whole app, created on first use, and
// a master bus every tool plays into: tool channel (GainNode) → master GainNode → DynamicsCompressor
// (set as a gentle limiter, so tools together never clip) → speakers.

/** @type {AudioContext | null} */
let ac = null;
/** @type {GainNode | null} */
let master = null;
let channels = 0;
/** @type {Map<string, Promise<AudioBuffer>>} */
const samples = new Map();

// Time constant (s) of every gain change; a change is complete after about 5× this, without a click.
export const RAMP = 0.015;
const MASTER_GAIN = 0.8;

/**
 * The shared context, created on the first call and resumed if suspended. Call it from a user gesture
 * (a click or key handler, before any other await), or browsers (iOS/Safari above all) keep it silent.
 * @returns {Promise<AudioContext>}
 */
export async function audioContext() {
	if (!ac) {
		ac = new AudioContext({latencyHint: 'interactive'});
		const limiter = ac.createDynamicsCompressor();
		limiter.threshold.value = -6;
		limiter.knee.value = 6;
		limiter.ratio.value = 12;
		limiter.attack.value = 0.003;
		limiter.release.value = 0.25;
		master = ac.createGain();
		master.gain.value = MASTER_GAIN;
		master.connect(limiter).connect(ac.destination);
	}
	if (ac.state !== 'running') await ac.resume();
	return ac;
}

/** Ramps an AudioParam (usually a gain) smoothly to `value`, starting now. @param {AudioParam} param @param {number} value */
export function ramp(param, value) {
	param.setTargetAtTime(value, ac.currentTime, RAMP);
}

/** A new tool channel into the master bus at gain `gain`. Needs the context (audioContext() first). */
export function openChannel(gain) {
	const g = ac.createGain();
	g.gain.value = gain;
	g.connect(master);
	channels++;
	return g;
}

/** Fades a channel out and disconnects it once silent. @param {GainNode} g */
export function closeChannel(g) {
	ramp(g.gain, 0);
	setTimeout(() => {
		g.disconnect();
		channels--;
	}, RAMP * 8 * 1000);
}

/** Suspends the context once every channel is closed (e.g. after leaving the player), so it doesn't
 *  keep the audio hardware busy. The next audioContext() resumes it. */
export function releaseAudio() {
	setTimeout(() => {
		if (ac?.state === 'running' && !channels) ac.suspend();
	}, 300);
}

/** Loads and decodes an audio file (e.g. a vendored sample), cached by URL. Needs the context. @param {string} url */
export function loadSample(url) {
	if (!samples.has(url)) {
		const p = audioContext()
			.then(() => fetch(url))
			.then(r => {
				if (!r.ok) throw new Error(`${url}: ${r.status}`);
				return r.arrayBuffer();
			})
			.then(data => ac.decodeAudioData(data));
		p.catch(() => samples.delete(url));  // try again next time
		samples.set(url, p);
	}
	return samples.get(url);
}
