// The practice tools in the player (SPEC §13): a row of chips that open and close the tools, and below
// it a panel per open tool, in chip order (name, the tool's controls, volume). The player talks only
// to this module and passes in plain data; tools never see the session or the stored data.
// The host's element is made once per player session and moved into each item's markup by the
// player, so re-rendering the item leaves running tools alone.
import {TOOLS} from './registry.js';
import {audioContext, openChannel, closeChannel, releaseAudio, ramp} from './audio.js';
import {esc} from '../ui/util.js';

/** @typedef {import('./registry.js').ToolDef} ToolDef */
/** @typedef {import('./registry.js').ToolInstance} ToolInstance */
/** @typedef {{suggestedBpm: number | null}} ExerciseInfo */
/** @typedef {{el: HTMLElement, load: (exercise: ExerciseInfo, defaults?: {[toolId: string]: object}) => void, pause: () => void, resume: () => void, destroy: () => void}} ToolHost */

// Per-tool volume (0–1) is throwaway UI state, so it may live in localStorage.
const VOLUME_KEY = 'practice.toolVolume.';
const DEFAULT_VOLUME = 0.7;
// The slider is linear; the gain is its square, which sounds more even.
const gainOf = volume => volume * volume;

function savedVolume(id) {
	try {
		const v = parseFloat(localStorage.getItem(VOLUME_KEY + id));
		return v >= 0 && v <= 1 ? v : DEFAULT_VOLUME;
	} catch {
		return DEFAULT_VOLUME;
	}
}

function saveVolume(id, v) {
	try {
		localStorage.setItem(VOLUME_KEY + id, String(v));
	} catch { }
}

/** Creates the tools section, with every tool closed. The caller puts `el` into the page. @returns {ToolHost} */
export function createToolHost() {
	const el = document.createElement('div');
	el.className = 'tools';
	el.innerHTML = `
		<div class="toolchips" role="group" aria-label="practice tools">
			${TOOLS.map(t => `<button class="chip" data-tool="${t.id}" aria-pressed="false">${esc(t.label)}</button>`).join('')}
		</div>
		<div class="toolpanels"></div>`;
	const panels = /** @type {HTMLElement} */ (el.querySelector('.toolpanels'));
	/** @type {Map<string, {panel: HTMLElement, tool: ToolInstance, out: GainNode | null, volume: number, closed: boolean}>} */
	const open = new Map();
	/** @type {ExerciseInfo} */
	let exercise = {suggestedBpm: null};
	// The tools that were sounding when the session was paused.
	/** @type {string[]} */
	let paused = [];

	/** @param {ToolDef} def @param {object} settings */
	function openTool(def, settings) {
		const volume = savedVolume(def.id);
		const panel = document.createElement('section');
		panel.className = 'toolpanel';
		panel.dataset.tool = def.id;
		panel.setAttribute('aria-label', def.label);
		panel.innerHTML = `
			<span class="group toolname">${esc(def.label)}</span>
			<div class="toolbody"></div>
			<input type="range" class="toolvol" min="0" max="1" step="0.01" value="${volume}" aria-label="${esc(def.label)} volume" title="volume">`;
		const entry = {panel, tool: null, out: null, volume, closed: false};
		const ctx = {
			audio: async () => {
				const ac = await audioContext();
				if (entry.closed) return new Promise(() => { });
				entry.out ??= openChannel(gainOf(entry.volume));
				return {ac, out: entry.out};
			},
			exercise: {...exercise},
		};
		entry.tool = def.mount(/** @type {HTMLElement} */ (panel.querySelector('.toolbody')), settings, ctx);
		open.set(def.id, entry);
		// chip order: before the first open panel of a tool that comes later
		const later = TOOLS.slice(TOOLS.indexOf(def) + 1).map(t => open.get(t.id)?.panel).find(Boolean);
		panels.insertBefore(panel, later ?? null);
		chip(def.id).setAttribute('aria-pressed', 'true');
	}

	function closeTool(id) {
		const entry = open.get(id);
		if (!entry) return;
		entry.closed = true;
		entry.tool.destroy();
		if (entry.out) closeChannel(entry.out);
		entry.panel.remove();
		open.delete(id);
		chip(id).setAttribute('aria-pressed', 'false');
	}

	const chip = id => /** @type {HTMLElement} */ (el.querySelector(`[data-tool="${id}"]`));
	const closeAll = () => [...open.keys()].forEach(closeTool);

	el.addEventListener('click', e => {
		const id = /** @type {HTMLElement} */ (e.target).closest('.toolchips [data-tool]')?.dataset.tool;
		if (!id) return;
		if (open.has(id)) closeTool(id);
		else openTool(TOOLS.find(t => t.id === id), {});
	});

	el.addEventListener('input', e => {
		const input = /** @type {HTMLInputElement} */ (e.target);
		const id = input.classList.contains('toolvol') && input.closest('.toolpanel')?.dataset.tool;
		const entry = id && open.get(id);
		if (!entry) return;
		entry.volume = Number(input.value);
		if (entry.out) ramp(entry.out.gain, gainOf(entry.volume));
		saveVolume(id, entry.volume);
	});

	return {
		el,
		// An item starts: every tool closes, then the exercise's default tools open, silent.
		load(info, defaults = {}) {
			closeAll();
			paused = [];
			exercise = info;
			for (const def of TOOLS) if (def.id in defaults) openTool(def, defaults[def.id]);
		},
		pause() {
			paused = [...open].filter(([, e]) => e.tool.sounding()).map(([id]) => id);
			paused.forEach(id => open.get(id).tool.stop());
		},
		// Restarts the tools stopped by pause() that are still open and silent.
		resume() {
			for (const id of paused) {
				const tool = open.get(id)?.tool;
				if (tool && !tool.sounding()) tool.start();
			}
			paused = [];
		},
		destroy() {
			closeAll();
			el.remove();
			releaseAudio();
		},
	};
}
