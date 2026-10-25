// The practice tools, in chip order (metronome, drone, playback, chords), and the interface every
// tool implements. To add a tool, write its module and list it here; host.js does the rest.
import {metronome} from './metronome.js';

/**
 * @typedef {object} ToolDef
 * @property {string} id  e.g. 'metronome'; also the key in exercise.tools (from step 3 of TODO.md)
 * @property {string} label  chip and panel text, e.g. 'metronome'
 * @property {(el: HTMLElement, settings: object, ctx: ToolContext) => ToolInstance} mount  renders the
 *   tool's controls into `el` (the host adds the name and the volume around it). Never makes sound by itself.
 *   On phones the panel shows a header line (name, volume) over the controls; children of `el` with
 *   class `toolhead` (a small status display) go on the header line.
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
export const TOOLS = [metronome];
