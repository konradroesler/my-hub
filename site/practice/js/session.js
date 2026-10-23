// Sessions (SPEC §4.5, §6.2, §7): resolving routine slots, building sessions, and ending items and
// sessions with their log entries (SPEC §4.6). No UI here; the player is player.js.
import {doc, newId, now} from './storage.js';
import {DELETED_EXERCISE} from './config.js';
import {fmtDate} from './util.js';

/** @typedef {import('./types.js').Session} Session */
/** @typedef {import('./types.js').SessionItem} SessionItem */
/** @typedef {import('./types.js').Routine} Routine */
/** @typedef {import('./types.js').Slot} Slot */

export const exerciseById = id => doc.exercises.find(ex => ex.id === id);
export const routineById = id => doc.routines.find(r => r.id === id);
export const sessionById = id => doc.sessions.find(s => s.id === id);

// At most one session is in progress at a time (startSession in player.js stops the old one).
export const activeSession = () => doc.sessions.find(s => s.status === 'in_progress');

// --- routine slots ------------------------------------------------------------
// Filter slots come in step 5 (SPEC §9); until then they never resolve.

/** The slot's exercise if it can be played: it exists and isn't archived (SPEC §6.2). @param {Slot} slot */
export function slotExercise(slot) {
	const ex = slot.kind === 'fixed' ? exerciseById(slot.exerciseId) : null;
	return ex && !ex.archived ? ex : null;
}

/** Why a slot can't be played, or '' if it can. @param {Slot} slot */
export function slotProblem(slot) {
	if (slot.kind !== 'fixed') return 'filter slots are not supported yet';
	const ex = exerciseById(slot.exerciseId);
	return !ex ? 'exercise not found' : ex.archived ? 'archived' : '';
}

/** Planned seconds of a playable slot (SPEC §6.2 step 3). @param {Slot} slot */
export const slotDuration = slot => slot.durationSec ?? slotExercise(slot).defaultDurationSec;

/** Estimated length of a routine: its playable slots; the others are skipped when it's played. @param {Routine} routine */
export const routineDuration = routine => routine.slots.filter(slotExercise).reduce((sum, s) => sum + slotDuration(s), 0);

// --- sessions ---------------------------------------------------------------

const item = (slotId, exerciseId, plannedDurationSec, status) =>
	({id: newId(), slotId, exerciseId, plannedDurationSec, actualDurationSec: 0, status});

const session = (routineId, name, items) => {
	const t = now();
	return {id: newId(), routineId, name: `${name} · ${fmtDate(t)}`, status: 'planned', items, createdAt: t, startedAt: null, endedAt: null};
};

/** A planned session from a routine (SPEC §6.2), not stored yet. Unplayable slots become unresolved items. @param {Routine} routine @returns {Session} */
export function generateSession(routine) {
	return session(routine.id, routine.name, routine.slots.map(slot => {
		const ex = slotExercise(slot);
		return ex ? item(slot.id, ex.id, slotDuration(slot), 'pending') : item(slot.id, null, slot.durationSec ?? 0, 'unresolved');
	}));
}

/** A planned ad-hoc session of the given exercises, in order (SPEC §5.1 "practise this now", §6.3). @returns {Session} */
export function adHocSession(exercises) {
	const name = exercises.length === 1 ? exercises[0].name : 'ad-hoc session';
	return session(null, name, exercises.map(ex => item(null, ex.id, ex.defaultDurationSec, 'pending')));
}

/** The items that are played: all but the unresolved ones, which starting a session skips. @param {Session} s */
export const playable = s => s.items.filter(i => i.status !== 'unresolved');

/** Name to show for an item; the placeholder if its exercise was deleted (SPEC §4.5). @param {SessionItem} i */
export const itemName = i => i.exerciseId == null ? 'unresolved' : exerciseById(i.exerciseId)?.name ?? DELETED_EXERCISE;

/**
 * Ends an item as done or incomplete, with item.actualDurationSec already set, and writes its log
 * entry if any time was practised (SPEC §4.6), also when its exercise was deleted (SPEC §7.6).
 * @param {Session} s @param {SessionItem} i @param {'done' | 'incomplete'} status @param {string} startedAt
 */
export function endItem(s, i, status, startedAt) {
	i.status = status;
	if (i.actualDurationSec > 0) {
		doc.log.push({id: newId(), exerciseId: i.exerciseId, sessionId: s.id, startedAt, durationSec: i.actualDurationSec, bpmReached: null, note: ''});
	}
}

/**
 * Stops a session: the active item becomes incomplete (SPEC §7.2). Not persisted; the caller does that.
 * @param {Session} s @param {string} [itemStartedAt] when the active item started; else estimated from its time
 */
export function stopSession(s, itemStartedAt) {
	const active = s.items.find(i => i.status === 'active');
	if (active) endItem(s, active, 'incomplete', itemStartedAt ?? now(Date.now() - active.actualDurationSec * 1000));
	Object.assign(s, {status: 'stopped', endedAt: now()});
}
