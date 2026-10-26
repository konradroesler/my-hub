// Practice player (SPEC §7): plays a session item by item and moves on by itself when an item's
// time is up. Once started, the only controls are pause/resume and stop.
// The session is saved when it starts, when each item ends, on pause and on stop (SPEC §7.5), and
// also every CHECKPOINT_SEC while running and when the page is hidden, so a reload can resume it
// (SPEC §7.4). A session opened that way, or left by navigating away, is paused until resumed.
// The practice tools (SPEC §13) live in a host made once per player session (tools/host.js); each
// item start reloads it, pause and resume pass through, and leaving the player destroys it.
import {doc, persist, now} from '../model/storage.js';
import {DELETED_EXERCISE, CHECKPOINT_SEC} from '../model/config.js';
import {showSnippet} from '../ui/snippet.js';
import {exerciseById, routineById, sessionById, activeSession, playable, itemName, endItem, stopSession} from '../model/session.js';
import {showSession} from './history.js';
import {createToolHost} from '../tools/host.js';
import {esc, fmtDuration} from '../ui/util.js';

/** @typedef {import('../model/types.js').Session} Session */
/** @typedef {import('../model/types.js').SessionItem} SessionItem */

// The session being played. The current item's time is elapsedMs plus, while running, the time
// since `since` (a Date.now() value; null while paused). itemStartedAt is when the item began,
// savedAt when the session was last saved.
/** @type {{session: Session, item: SessionItem, elapsedMs: number, since: number | null, itemStartedAt: number, savedAt: number} | null} */
let P = null;
let timer = 0, wakeLock = null;
/** @type {import('../tools/host.js').ToolHost | null} */
let tools = null;
// Id of the session to run right away when the player opens it, instead of opening it paused.
let autoplay = null;

// Whether exercises start in focus mode, chosen before a session (review.js). A display preference,
// so it may live in localStorage.
const FOCUS_KEY = 'practice.focusMode';

/** Whether each item starts in focus mode. */
export function focusDefault() {
	try {
		return localStorage.getItem(FOCUS_KEY) === '1';
	} catch {
		return false;
	}
}

/** @param {boolean} on */
export function setFocusDefault(on) {
	try {
		localStorage.setItem(FOCUS_KEY, on ? '1' : '0');
	} catch { }
}

const play = id => {
	autoplay = id;
	location.hash = '#play/' + id;
};

/** Starts a planned session and opens the player. If another session is still in progress, asks first, then stops it. @param {Session} session */
export function startSession(session) {
	const first = playable(session)[0];
	if (!first) return;
	const other = activeSession();
	if (other) {
		if (!confirm(`"${other.name}" is still in progress. Stop it and start this session?`)) return;
		stopSession(other);
	}
	first.status = 'active';
	Object.assign(session, {status: 'in_progress', startedAt: now()});
	doc.sessions.push(session);
	persist();
	play(session.id);
}

/** Renders session `id`: the player while it's in progress, else its summary. Returns the view's leave() handler. */
export function renderPlayer(id) {
	const session = sessionById(id);
	const run = autoplay === id;
	autoplay = null;
	if (!session) {
		$('plMain').innerHTML = '<p class="empty">session not found · <a href="#routines">back to routines</a></p>';
		return;
	}
	if (session.status !== 'in_progress') return renderSummary(session);
	let item = session.items.find(i => i.status === 'active');
	if (!item && (item = session.items.find(i => i.status === 'pending'))) item.status = 'active';
	if (!item) {
		Object.assign(session, {status: 'completed', endedAt: now()});
		persist();
		return renderSummary(session);
	}
	const t = Date.now(), elapsedMs = item.actualDurationSec * 1000;
	P = {session, item, elapsedMs, since: run ? t : null, itemStartedAt: t - elapsedMs, savedAt: t};
	document.body.classList.add('playing');
	lockScreen();
	timer = setInterval(tick, 250);
	tools = createToolHost();
	renderItem();
	return leave;
}

// Navigating away pauses the session; it stays in progress and can be resumed from the banner.
function leave() {
	if (P?.since != null) pause();
	teardown();
}

function teardown() {
	clearInterval(timer);
	tools?.destroy();
	tools = null;
	wakeLock?.release().catch(() => { });
	wakeLock = null;
	document.body.classList.remove('playing');
	P = null;
}

const elapsed = () => P.elapsedMs + (P.since == null ? 0 : Date.now() - P.since);
const nextItem = () => P.session.items.slice(P.session.items.indexOf(P.item) + 1).find(i => i.status === 'pending');

// Advances the clock. An item whose time is up is done, and the next one starts at once (SPEC §7.3).
// Time past the item's end (e.g. while timers were throttled in a background tab) carries over.
function tick() {
	if (!P || P.since == null) return;
	const t = Date.now();
	let ms = P.elapsedMs + t - P.since, ended = false;
	while (ms >= P.item.plannedDurationSec * 1000) {
		ms -= P.item.plannedDurationSec * 1000;
		P.item.actualDurationSec = P.item.plannedDurationSec;
		endItem(P.session, P.item, 'done', now(P.itemStartedAt));
		ended = true;
		const next = nextItem();
		if (!next) return complete();
		next.status = 'active';
		Object.assign(P, {item: next, itemStartedAt: t - ms});
	}
	Object.assign(P, {elapsedMs: ms, since: t});
	if (ended) {
		save();
		renderItem();
	} else {
		if (t - P.savedAt >= CHECKPOINT_SEC * 1000) save();
		updateClock();
	}
}

// Saves the session, with the current item's time so far.
function save() {
	P.item.actualDurationSec = Math.floor(elapsed() / 1000);
	P.savedAt = Date.now();
	persist();
}

function complete() {
	const s = P.session;
	Object.assign(s, {status: 'completed', endedAt: now()});
	persist();
	teardown();
	renderSummary(s);
}

// Paused time doesn't count (SPEC §7.2).
function pause() {
	tick();
	if (!P) return;  // the last item just ended
	P.since = null;
	tools.pause();
	save();
	updateClock();
}

function resume() {
	P.since = Date.now();
	tools.resume();
	lockScreen();
	updateClock();
}

const toggle = () => P.since == null ? resume() : pause();

function stop() {
	tick();
	if (!P) return;
	const ms = elapsed();  // time spent in the confirm dialog doesn't count
	if (!confirm('Stop this session? The current exercise is recorded as incomplete.')) return;
	const s = P.session;
	P.item.actualDurationSec = Math.floor(ms / 1000);
	stopSession(s, now(P.itemStartedAt));
	persist();
	teardown();
	renderSummary(s);
}

// Saves the running item's time so far, for a reload to resume from (SPEC §7.4). On pagehide the
// save rarely gets through before the page is gone; the periodic save in tick() covers that.
function checkpoint() {
	if (P?.since == null) return;
	tick();
	if (P) save();
}

// Keeps the screen on while a session is in progress, where supported (SPEC §7.4). The browser
// drops the lock when the page is hidden, so it's requested again when the page shows.
const locked = () => wakeLock && !wakeLock.released;
async function lockScreen() {
	if (!navigator.wakeLock || locked()) return;
	try {
		const lock = await navigator.wakeLock.request('screen');
		if (P && !locked()) wakeLock = lock;
		else lock.release().catch(() => { });  // player left, or another request won meanwhile
	} catch { }
}

document.addEventListener('visibilitychange', () => {
	if (!P) return;
	if (document.hidden) return checkpoint();
	tick();
	if (P) lockScreen();
});
addEventListener('pagehide', checkpoint);

// --- display ----------------------------------------------------------------
// An item whose exercise was deleted is played like any other, with a placeholder name (SPEC §7.6).
// Runs once per item start, which also closes the last item's tools and opens this one's defaults.
// The tools' element is moved into the new markup, not re-created.
function renderItem() {
	const {session, item} = P;
	const items = playable(session), i = items.indexOf(item);
	const ex = exerciseById(item.exerciseId);
	tools.load({suggestedBpm: ex?.suggestedBpm ?? null}, ex?.tools ?? {});
	$('plMain').innerHTML = `
		<div class="plhead">
			<span>${i + 1} / ${items.length}</span>
			<button class="plfocus" data-act="focus" title="Show only the tools"></button>
			<span id="plLeft"></span>
		</div>
		<h2 class="plname">${esc(ex?.name ?? DELETED_EXERCISE)}</h2>
		<div class="clock" id="plClock" role="timer"></div>
		<div class="bar"><div id="plBar"></div></div>
		<div class="group sub">tools</div>
		<div id="plToolsSlot"></div>
		<div class="plinfo">
			${ex?.description ? `<div class="group sub">description</div><p class="desc">${esc(ex.description)}</p>` : ''}
			${ex?.focusOn.length ? `<div class="group sub">focus on</div><ul class="focus">${ex.focusOn.map(f => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}
			${ex?.snippet ? '<div class="group sub">snippet</div><div id="plSnippet"></div>' : ''}
			${ex?.suggestedBpm ? `<div class="facts"><span><span class="group">suggested bpm</span> <b>${ex.suggestedBpm}</b></span></div>` : ''}
		</div>
		<div class="controls plcontrols">
			<button class="pill lav" data-act="toggle" id="plToggle"></button>
			<button class="pill rose" data-act="stop">stop</button>
		</div>`;
	$('plToolsSlot').replaceWith(tools.el);
	if (ex?.snippet) showSnippet($('plSnippet'), ex.snippet);
	setFocus(focusDefault());
	updateClock();
}

// Focus mode: of the item's sections only the tools show. Each item starts in the mode chosen
// before the session (focusDefault); the toggle in the top row changes it for the current item.
function setFocus(on) {
	$('plMain').classList.toggle('focusmode', on);
	const b = $('plMain').querySelector('.plfocus');
	b.setAttribute('aria-pressed', String(on));
	b.textContent = (on ? '● ' : '○ ') + 'focus';
}

function updateClock() {
	if (!P) return;
	const ms = elapsed(), planned = P.item.plannedDurationSec, paused = P.since == null;
	const left = Math.max(0, Math.ceil(planned - ms / 1000));
	const later = P.session.items.filter(i => i.status === 'pending').reduce((sum, i) => sum + i.plannedDurationSec, 0);
	$('plClock').textContent = fmtDuration(left);
	$('plBar').style.width = Math.min(100, ms / planned / 10) + '%';
	$('plLeft').textContent = `${fmtDuration(left + later)} left`;
	$('plToggle').textContent = paused ? '▶ resume' : '❚❚ pause';
	$('plMain').classList.toggle('paused', paused);
}

const STATUS = {done: 'done', incomplete: 'incomplete', active: 'incomplete', pending: 'not played'};

// Where "done" leads: the routine, else the exercise practised on its own, else the routine list.
function doneTarget(s) {
	if (routineById(s.routineId)) return '#routine/' + s.routineId;
	if (s.items.length === 1 && exerciseById(s.items[0].exerciseId)) return '#exercise/' + s.items[0].exerciseId;
	return '#routines';
}

// The session whose summary is shown.
let shown = null;

/** Summary of a finished session (SPEC §7.3): total time and items done. Notes and BPM are added
 *  afterwards in the history (SPEC §8.3). @param {Session} s */
function renderSummary(s) {
	const items = playable(s);
	const total = items.reduce((sum, i) => sum + i.actualDurationSec, 0);
	const done = items.filter(i => i.status === 'done').length;
	$('plMain').classList.remove('paused', 'focusmode');
	$('plMain').innerHTML = `
		<h2>${s.status === 'completed' ? 'session complete' : s.status === 'stopped' ? 'session stopped' : 'session not started'}</h2>
		<p class="summary">${esc(s.name)}</p>
		<div class="facts">
			<span><span class="group">total time</span> <b class="dur">${fmtDuration(total)}</b></span>
			<span><span class="group">done</span> <b>${done} / ${items.length}</b></span>
		</div>
		<div class="sumlist">${items.map(i => `
			<div class="sumrow">
				<span class="sumname">${esc(itemName(i))}</span>
				<span class="dur">${fmtDuration(i.actualDurationSec)}</span>
				<span class="badge">${STATUS[i.status]}</span>
			</div>`).join('')}
		</div>
		<div class="controls">
			${doc.log.some(l => l.sessionId === s.id) ? '<button class="pill" data-act="notes">add notes / bpm</button>' : ''}
			<button class="pill lav" data-act="done" data-href="${doneTarget(s)}">done</button>
		</div>`;
	shown = s;
}

$('plMain').addEventListener('click', e => {
	const b = e.target.closest('button[data-act]');
	if (b?.dataset.act === 'done') location.hash = b.dataset.href;
	if (b?.dataset.act === 'notes' && shown) showSession(shown.id);
	if (!P) return;
	if (b?.dataset.act === 'toggle') toggle();
	if (b?.dataset.act === 'stop') stop();
	if (b?.dataset.act === 'focus') setFocus(!$('plMain').classList.contains('focusmode'));
});

addEventListener('keydown', e => {
	if (e.key !== ' ' || !P || e.target.closest('button, input, textarea, select, a, summary')) return;
	e.preventDefault();
	toggle();
});

// --- "in progress" banner ---------------------------------------------------

/** Shows the session in progress, if any, above every view except the player. */
export function renderBanner(view) {
	const s = activeSession(), el = $('sessionBanner');
	el.hidden = !s || view === 'play';
	if (el.hidden) return;
	const items = playable(s), i = items.findIndex(it => it.status === 'active');
	el.innerHTML = `
		<span><span class="group">in progress</span> <b>${esc(s.name)}</b>${i < 0 ? '' : ` · ${i + 1} / ${items.length}`}</span>
		<span class="controls">
			<button class="pill sage" data-act="resume">▶ resume</button>
			<button class="pill" data-act="stop">stop</button>
		</span>`;
}

$('sessionBanner').addEventListener('click', e => {
	const act = e.target.closest('button[data-act]')?.dataset.act, s = activeSession();
	if (!act || !s) return;
	if (act === 'resume') play(s.id);
	if (act === 'stop' && confirm(`Stop "${s.name}"? The current exercise is recorded as incomplete.`)) {
		stopSession(s);
		persist();
		dispatchEvent(new HashChangeEvent('hashchange'));  // re-render the current view
	}
});
