// Sessions (SPEC §4.5, §6.2, §7): resolving routine slots, building sessions, and ending items and
// sessions with their log entries (SPEC §4.6). No UI here; the player is player.js.
import {doc, newId, now} from './storage.js';
import {DELETED_EXERCISE} from './config.js';
import {matchesFilter, isValidSlotFilter} from '../ui/filter.js';
import {fmtDate, fmtDuration} from '../ui/util.js';

/** @typedef {import('./types.js').Session} Session */
/** @typedef {import('./types.js').SessionItem} SessionItem */
/** @typedef {import('./types.js').Routine} Routine */
/** @typedef {import('./types.js').Slot} Slot */
/** @typedef {import('./types.js').TagFilter} TagFilter */
/** @typedef {import('./types.js').Exercise} Exercise */

export const exerciseById = id => doc.exercises.find(ex => ex.id === id);
export const routineById = id => doc.routines.find(r => r.id === id);
export const sessionById = id => doc.sessions.find(s => s.id === id);

// At most one session is in progress at a time (startSession in player.js stops the old one).
export const activeSession = () => doc.sessions.find(s => s.status === 'in_progress');

// --- routine slots ------------------------------------------------------------

/** A fixed slot's exercise if it can be played: it exists and isn't archived (SPEC §6.2). @param {Slot} slot */
export function slotExercise(slot) {
	const ex = slot.kind === 'fixed' ? exerciseById(slot.exerciseId) : null;
	return ex && !ex.archived ? ex : null;
}

/** Candidates of a slot filter: the non-archived exercises that match it (SPEC §6.1); none if it has no + or ~ tag. @param {TagFilter} f */
export const candidates = f => isValidSlotFilter(f) ? doc.exercises.filter(ex => !ex.archived && matchesFilter(ex, f)) : [];

/** Why a slot can't be played, or '' if it can. @param {Slot} slot */
export function slotProblem(slot) {
	if (slot.kind === 'filter') return !isValidSlotFilter(slot.filter) ? 'filter needs a + or ~ tag' : candidates(slot.filter).length ? '' : 'no matching exercises';
	const ex = exerciseById(slot.exerciseId);
	return !ex ? 'exercise not found' : ex.archived ? 'archived' : '';
}

// Same filter: the same tags in each of allOf/anyOf/noneOf, in any order.
const filterKey = f => ['allOf', 'anyOf', 'noneOf'].map(k => [...f[k]].sort().join(',')).join('|');
/** How many filter slots of the routine have the same filter as `slot` (itself included). */
export const identicalFilters = (routine, slot) => routine.slots.filter(s => s.kind === 'filter' && filterKey(s.filter) === filterKey(slot.filter)).length;

/**
 * Estimated seconds of a slot (SPEC §6.1): its override, else the exercise's default, or for a
 * filter slot the mean default of its candidates (approximate). null if the slot can't be played.
 * @param {Slot} slot @returns {{sec: number, approx: boolean} | null}
 */
export function slotEstimate(slot) {
	if (slot.kind === 'fixed') {
		const ex = slotExercise(slot);
		return ex && {sec: slot.durationSec ?? ex.defaultDurationSec, approx: false};
	}
	const cs = candidates(slot.filter);
	if (!cs.length) return null;
	if (slot.durationSec != null) return {sec: slot.durationSec, approx: false};
	return {sec: Math.round(cs.reduce((sum, ex) => sum + ex.defaultDurationSec, 0) / cs.length), approx: true};
}

/** Estimated length of a routine; slots that can't be played are skipped, as when it's played. @param {Routine} routine */
export function routineDuration(routine) {
	const est = routine.slots.map(slotEstimate).filter(Boolean);
	return {sec: est.reduce((sum, e) => sum + e.sec, 0), approx: est.some(e => e.approx)};
}

/** "25:00", or "≈25:00" for an approximate estimate. */
export const fmtEstimate = ({sec, approx}) => (approx ? '≈' : '') + fmtDuration(sec);

// --- sessions ---------------------------------------------------------------

const item = (slotId, exerciseId, plannedDurationSec, status) =>
	({id: newId(), slotId, exerciseId, plannedDurationSec, actualDurationSec: 0, status});

const session = (routineId, name, items) => {
	const t = now();
	return {id: newId(), routineId, name: `${name} · ${fmtDate(t)}`, status: 'planned', items, createdAt: t, startedAt: null, endedAt: null};
};

const pick = list => list[Math.floor(Math.random() * list.length)];

/**
 * The exercises a filter slot at position `i` of a session may get (SPEC §6.2 step 2): matching
 * candidates the session doesn't use yet; if there are none, any candidate except the items
 * directly before and after, so the same exercise never comes twice in a row. `exclude` is also
 * left out (re-roll excludes the current choice).
 * @param {Session} s @param {number} i @param {TagFilter} f @param {string | null} [exclude]
 */
export function choicesAt(s, i, f, exclude = null) {
	const cs = candidates(f).filter(ex => ex.id !== exclude);
	const used = new Set(s.items.filter((_, j) => j !== i).map(it => it.exerciseId));
	const unused = cs.filter(ex => !used.has(ex.id));
	const neighbours = [s.items[i - 1]?.exerciseId, s.items[i + 1]?.exerciseId];
	return unused.length ? unused : cs.filter(ex => !neighbours.includes(ex.id));
}

/**
 * Sets item `i` of a session to an exercise, or to unresolved if `ex` is null. Its planned
 * duration follows the slot: its override, else the exercise's default (SPEC §6.2 step 3).
 * @param {Session} s @param {number} i @param {Exercise | null} ex @param {Slot | null} slot
 */
export function assign(s, i, ex, slot) {
	const it = s.items[i];
	it.exerciseId = ex?.id ?? null;
	it.status = ex ? 'pending' : 'unresolved';
	it.plannedDurationSec = slot?.durationSec ?? ex?.defaultDurationSec ?? 0;
}

/** Re-rolls filter-derived item `i` (SPEC §6.2): another random choice under the same rules. False if there is none. */
export function reroll(s, i, slot) {
	const ex = pick(choicesAt(s, i, slot.filter, s.items[i].exerciseId));
	if (ex) assign(s, i, ex, slot);
	return !!ex;
}

/**
 * A planned session from a routine (SPEC §6.2), not stored yet. Fixed slots are resolved first,
 * then filter slots in routine order, each picked at random (uniformly) from its choices. Items keep
 * the slot order; slots that can't be resolved become unresolved items.
 * @param {Routine} routine @returns {Session}
 */
export function generateSession(routine) {
	const s = session(routine.id, routine.name, routine.slots.map(slot => item(slot.id, null, 0, 'unresolved')));
	routine.slots.forEach((slot, i) => {if (slot.kind === 'fixed') assign(s, i, slotExercise(slot), slot);});
	routine.slots.forEach((slot, i) => {if (slot.kind === 'filter') assign(s, i, pick(choicesAt(s, i, slot.filter)) ?? null, slot);});
	return s;
}

const adHocName = exercises => exercises.length === 1 ? exercises[0].name : 'ad-hoc session';

/** A planned ad-hoc session of the given exercises, in order (SPEC §5.1 "practise this now", §6.3). @returns {Session} */
export function adHocSession(exercises) {
	return session(null, adHocName(exercises), exercises.map(ex => item(null, ex.id, ex.defaultDurationSec, 'pending')));
}

/** Adds an exercise at the end of a planned session, with its default duration. @param {Session} s @param {Exercise} ex */
export const addExercise = (s, ex) => s.items.push(item(null, ex.id, ex.defaultDurationSec, 'pending'));

/** Renames an ad-hoc session after its exercises, as adHocSession() would. @param {Session} s */
export function nameAdHoc(s) {
	s.name = `${adHocName(playable(s).map(i => exerciseById(i.exerciseId)).filter(Boolean))} · ${fmtDate(s.createdAt)}`;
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
