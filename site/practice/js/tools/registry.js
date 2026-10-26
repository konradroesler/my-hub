// The practice tools, in chip order (metronome, drone, playback, chords), and the interface every
// tool implements. To add a tool, write its module and list it here; host.js, the exercise form,
// the import and the detail view do the rest.
import {metronome} from './metronome.js';
import {drone} from './drone.js';
import {isObject} from '../ui/util.js';

/**
 * @typedef {object} ToolDef
 * @property {string} id  e.g. 'metronome'; also the key in exercise.tools
 * @property {string} label  chip and panel text, e.g. 'metronome'
 * @property {(el: HTMLElement, settings: object, ctx: ToolContext) => ToolInstance} mount  renders the
 *   tool's controls into `el` (the host adds the name and the volume around it). Never makes sound by itself.
 *   On phones the panel shows a header line (name, volume) over the controls; children of `el` with
 *   class `toolhead` (a small status display) go on the header line.
 * @property {(settings: object) => string} formFields  the exercise form's fields for the tool's
 *   default settings, as HTML (controls marked with `data-tf`, values from `settings`)
 * @property {(el: HTMLElement) => object} readForm  reads those fields back from `el`, unchecked
 * @property {(raw: unknown) => {settings?: object, errors: string[]}} validate  checks default
 *   settings from the form or an import; `settings` (only if there are no errors) keeps just the
 *   fields that differ from the tool's own defaults, so `{}` means "the defaults"
 * @property {(settings: object) => string} describe  short text of non-default settings for the
 *   detail view, e.g. "3/bar"; "" for the defaults
 */

/**
 * @typedef {object} ToolContext
 * @property {() => Promise<{ac: AudioContext, out: AudioNode}>} audio  the shared context, resumed, and
 *   this tool's channel (its own gain node into the master bus, with the panel's volume). Call it from
 *   the user gesture that starts the sound. It never resolves once the tool is closed.
 * @property {{suggestedBpm: number | null}} exercise  the current item's exercise
 */

/**
 * @typedef {object} ToolInstance
 * @property {() => boolean} sounding  true while it makes sound (or is about to, once audio() resolves)
 * @property {() => void} start  starts sounding (used to resume after a session pause)
 * @property {() => void} stop
 * @property {() => void} destroy  stops, cancels timers and frames; the host removes the element and closes the channel
 * @property {() => object} settings  current settings, same shape as the defaults
 */

/** @type {ToolDef[]} */
export const TOOLS = [metronome, drone];

/**
 * Checks an exercise's `tools` ({toolId: settings}, SPEC §4.3) from an import. Unknown tool ids and
 * invalid settings are errors. `tools` (only if there are no errors) is in chip order.
 * @returns {{tools?: {[toolId: string]: object}, errors: string[]}}
 */
export function checkTools(raw) {
	if (raw == null) return {tools: {}, errors: []};
	if (!isObject(raw)) return {errors: ['tools must be an object like {"metronome": {}}']};
	const errors = [], tools = {};
	for (const id of Object.keys(raw)) if (!TOOLS.some(t => t.id === id)) errors.push(`unknown tool "${id}"`);
	for (const def of TOOLS) {
		if (!(def.id in raw)) continue;
		const r = def.validate(raw[def.id]);
		errors.push(...r.errors.map(e => `${def.id}: ${e}`));
		if (r.settings) tools[def.id] = r.settings;
	}
	return errors.length ? {errors} : {tools, errors};
}

/** "metronome 3/bar · drone D3 A3", in chip order; unknown ids are left out. */
export const describeTools = tools => TOOLS.filter(t => t.id in tools)
	.map(t => [t.label, t.describe(tools[t.id])].filter(Boolean).join(' ')).join(' · ');
