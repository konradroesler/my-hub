// Log entry editor (SPEC §8.3): note, BPM reached and duration, or delete the entry. A modal
// dialog like the exercise form: cancel, a click on the backdrop, Escape and navigation close it
// without saving. Used by the history view and the per-exercise history.
import {doc, persist} from './storage.js';
import {exerciseById} from './session.js';
import {DELETED_EXERCISE} from './config.js';
import {esc, fmtDuration, parseDuration, fmtDateTime} from './util.js';

/** @typedef {import('./types.js').LogEntry} LogEntry */

// The entry being edited and what to call after it changed.
/** @type {{entry: LogEntry, onChange: () => void} | null} */
let E = null;
const dialog = $('logDialog');

/** Opens the editor for `entry`; `onChange` runs after it was saved or deleted. @param {LogEntry} entry */
export function openEntry(entry, onChange) {
	E = {entry, onChange};
	$('lWhat').innerHTML = `<b>${esc(exerciseById(entry.exerciseId)?.name ?? DELETED_EXERCISE)}</b> · ${fmtDateTime(entry.startedAt)}`;
	$('lDur').value = fmtDuration(entry.durationSec);
	$('lBpm').value = entry.bpmReached ?? '';
	$('lNote').value = entry.note;
	showErrors([]);
	dialog.showModal();
	$('lNote').focus();
}

dialog.addEventListener('close', () => E = null);
// As in the exercise form: only a press that also started on the backdrop closes the dialog.
let pressedBackdrop = false;
dialog.addEventListener('pointerdown', e => pressedBackdrop = e.target === dialog);
dialog.addEventListener('click', e => {
	if (pressedBackdrop && e.target === dialog) dialog.close();
});
addEventListener('hashchange', () => {if (dialog.open) dialog.close();});

function showErrors(errors) {
	$('lErrors').innerHTML = errors.map(e => `<li>${esc(e)}</li>`).join('');
	$('lErrors').hidden = !errors.length;
}

function done() {
	const {onChange} = E;
	persist();
	dialog.close();
	onChange();
}

$('logForm').addEventListener('submit', e => {
	e.preventDefault();
	if (!E) return;
	const errors = [];
	const sec = parseDuration($('lDur').value);
	if (!(sec > 0)) errors.push('duration: minutes:seconds longer than 0, e.g. 4:30');
	const bpmEl = $('lBpm'), bpm = bpmEl.validity.badInput ? NaN : bpmEl.value.trim() === '' ? null : Number(bpmEl.value);
	if (bpm !== null && !(Number.isInteger(bpm) && bpm > 0)) errors.push('bpm must be a positive whole number');
	showErrors(errors);
	if (errors.length) return;
	Object.assign(E.entry, {durationSec: sec, bpmReached: bpm, note: $('lNote').value.trim()});
	done();
});

$('lDelete').addEventListener('click', () => {
	if (!E || !confirm('Delete this log entry?')) return;
	doc.log.splice(doc.log.indexOf(E.entry), 1);
	done();
});

$('lCancel').addEventListener('click', () => dialog.close());
