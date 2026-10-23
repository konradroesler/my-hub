// History view (SPEC §8.2): the session list, with each session's items and log entries (edited
// in log-entry.js, SPEC §8.3), time per skill tag over a period, and neglected exercises.
// Times come from the log entries, so edited durations count. Entries whose exercise was deleted
// show the placeholder and count towards no skill tag.
import {doc} from './storage.js';
import {exerciseById, itemName} from './session.js';
import {tagById, sortedTags, tagClass} from './tags.js';
import {openEntry} from './log-entry.js';
import {esc, fmtDuration, fmtDayTime, startOfDay, daysBetween, byName, plural} from './util.js';

/** @typedef {import('./types.js').Session} Session */
/** @typedef {import('./types.js').LogEntry} LogEntry */

// UI state only; not persisted.
const SESSIONS_PAGE = 20, NEGLECTED_SHOWN = 8;
const ui = {expanded: new Set(), reveal: null, sessions: SESSIONS_PAGE, allNeglected: false, period: 'week', from: '', to: ''};

/** Opens the history with session `id` expanded and scrolled into view. */
export function showSession(id) {
	ui.expanded.add(id);
	ui.reveal = id;
	location.hash = '#history';
}

export function renderHistory() {
	renderSessions();
	renderSkills();
	renderNeglected();
}

const byStart = (a, b) => a.startedAt.localeCompare(b.startedAt);
const entryOf = id => doc.log.find(l => l.id === id);

// --- sessions ---------------------------------------------------------------

// Pairs each played item with its log entry. Entries don't name their item, so they are matched
// in order by exercise. Returns the pairs and any entries left over.
function sessionEntries(s) {
	const left = doc.log.filter(l => l.sessionId === s.id).sort(byStart);
	const pairs = s.items.filter(i => i.status !== 'unresolved').map(item => {
		const i = item.actualDurationSec > 0 ? left.findIndex(l => l.exerciseId === item.exerciseId) : -1;
		return {item, entry: i < 0 ? null : left.splice(i, 1)[0]};
	});
	return {pairs, left};
}

const STATUS = {done: 'done', incomplete: 'incomplete', active: 'in progress', pending: 'not played'};

function renderSessions() {
	const sessions = doc.sessions.filter(s => s.startedAt).sort((a, b) => byStart(b, a));
	const reveal = sessions.findIndex(s => s.id === ui.reveal);
	while (reveal >= ui.sessions) ui.sessions += SESSIONS_PAGE;
	$('hCount').textContent = sessions.length || '';
	$('hSessions').innerHTML = sessions.slice(0, ui.sessions).map(sessionRow).join('')
		|| '<p class="empty">no sessions yet · start one from <a href="#routines">routines</a> or an exercise</p>';
	$('hMore').hidden = sessions.length <= ui.sessions;
	$('hMore').textContent = `show more (${sessions.length - ui.sessions})`;
	if (reveal >= 0) $('hSessions').querySelector(`[data-id="${ui.reveal}"]`).scrollIntoView({block: 'start'});
	ui.reveal = null;
}

/** @param {Session} s */
function sessionRow(s) {
	const {pairs, left} = sessionEntries(s);
	const total = doc.log.filter(l => l.sessionId === s.id).reduce((sum, l) => sum + l.durationSec, 0);
	const n = status => s.items.filter(i => i.status === status).length;
	const counts = [`${n('done')} done`, n('incomplete') && `${n('incomplete')} incomplete`, n('pending') && `${n('pending')} not played`].filter(Boolean).join(' · ');
	const badge = {stopped: 'stopped', in_progress: 'in progress'}[s.status];
	const row = (name, status, entry, sec) => `
		<div class="itemrow">
			<span class="iname">${esc(name)}</span>
			${status ? `<span class="badge">${status}</span>` : ''}
			<span class="dur">${fmtDuration(entry?.durationSec ?? sec)}</span>
			${entry ? `<button type="button" class="chip" data-entry="${entry.id}">${entry.note || entry.bpmReached != null ? 'edit' : '+ note / bpm'}</button>` : '<span></span>'}
			${entry && (entry.note || entry.bpmReached != null) ? `<p class="note">${entry.bpmReached != null ? `<b>${entry.bpmReached} bpm</b>${entry.note ? ' · ' : ''}` : ''}${esc(entry.note)}</p>` : ''}
		</div>`;
	return `
		<details class="sesrow" data-id="${s.id}" ${ui.expanded.has(s.id) ? 'open' : ''}>
			<summary>
				<span class="sesname">${esc(s.name)}${badge ? ` <span class="badge">${badge}</span>` : ''}</span>
				<span class="dur">${fmtDuration(total)}</span>
				<span class="sesmeta">${fmtDayTime(s.startedAt)} · ${counts}</span>
			</summary>
			<div class="sesitems">
				${pairs.map(({item, entry}) => row(itemName(item), STATUS[item.status], entry, item.actualDurationSec)).join('')}
				${left.map(entry => row(itemName(entry), '', entry, 0)).join('')}
			</div>
		</details>`;
}

// The toggle event doesn't bubble, hence the capture listener.
$('hSessions').addEventListener('toggle', e => {
	const id = e.target.dataset?.id;
	if (!id) return;
	if (e.target.open) ui.expanded.add(id);
	else ui.expanded.delete(id);
}, true);
$('hSessions').addEventListener('click', e => {
	const entry = entryOf(e.target.closest('[data-entry]')?.dataset.entry);
	if (entry) openEntry(entry, renderHistory);
});
$('hMore').addEventListener('click', () => {
	ui.sessions += SESSIONS_PAGE;
	renderSessions();
});

// --- time per skill tag -----------------------------------------------------
// Periods are rolling and include today: the last 7 or 30 days, or custom dates (inclusive).

const dayInput = ms => {
	const d = new Date(ms);
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const DAY = 864e5;

/** [from, to) in ms for the chosen period, or null if the custom dates are incomplete or reversed. */
function periodRange() {
	const today = startOfDay(Date.now());
	if (ui.period === 'week') return [today - 6 * DAY, today + DAY];
	if (ui.period === 'month') return [today - 29 * DAY, today + DAY];
	const from = ui.from && new Date(ui.from + 'T00:00').getTime(), to = ui.to && new Date(ui.to + 'T00:00').getTime();
	return from && to && from <= to ? [from, startOfDay(to + 1.5 * DAY)] : null;  // + 1.5 days, rounded down: safe across DST
}

function renderSkills() {
	for (const b of $('hPeriod').children) b.setAttribute('aria-pressed', b.dataset.period === ui.period);
	$('hCustom').hidden = ui.period !== 'custom';
	$('hFrom').value = ui.from;
	$('hTo').value = ui.to;
	const range = periodRange();
	if (!range) {
		$('hSkillSummary').textContent = 'choose a start and an end date (the start not after the end)';
		$('hSkills').innerHTML = '';
		return;
	}
	const entries = doc.log.filter(l => {
		const t = Date.parse(l.startedAt);
		return t >= range[0] && t < range[1];
	});
	// An entry counts towards each skill tag of its exercise (SPEC §8.2); deleted exercises towards none.
	const perTag = new Map(), skills = sortedTags().filter(t => t.kind === 'skill');
	let total = 0, untagged = 0;
	for (const l of entries) {
		total += l.durationSec;
		const tags = (exerciseById(l.exerciseId)?.tagIds ?? []).map(tagById).filter(t => t?.kind === 'skill');
		if (!tags.length) untagged += l.durationSec;
		for (const t of tags) {
			const v = perTag.get(t.id) ?? {sec: 0, entries: 0};
			perTag.set(t.id, {sec: v.sec + l.durationSec, entries: v.entries + 1});
		}
	}
	$('hSkillSummary').textContent = entries.length
		? `${fmtDuration(total)} practised in ${plural(entries.length, 'entry', 'entries')}` + (perTag.size ? ' · an exercise with several skill tags counts towards each' : '')
		: 'nothing practised in this period';
	if (!skills.length) {
		$('hSkills').innerHTML = '<p class="empty">no skill tags yet · <a href="#tags">add some</a></p>';
		return;
	}
	const rows = skills.map(t => ({t, ...(perTag.get(t.id) ?? {sec: 0, entries: 0})})).sort((a, b) => b.sec - a.sec || byName(a.t, b.t));
	const max = Math.max(1, ...rows.map(r => r.sec));
	$('hSkills').innerHTML = `
		<div class="bars">
			${rows.map(r => `
				<div class="barrow" data-tip="${esc(`<b>${esc(r.t.name)}</b> · ${fmtDuration(r.sec)} · ${plural(r.entries, 'entry', 'entries')}${total ? ` · ${Math.round(r.sec / total * 100)}% of all time` : ''}`)}">
					<span class="barlabel"><span class="tag ${tagClass(r.t)}">${esc(r.t.name)}</span></span>
					<span class="bartrack"><span class="barfill" style="--p: ${r.sec / max}"></span><span class="barval ${r.sec ? '' : 'soft'}">${fmtDuration(r.sec)}</span></span>
				</div>`).join('')}
			<div class="tip" hidden></div>
		</div>
		${untagged ? `<p class="hint">${fmtDuration(untagged)} without a skill tag (exercises with no skill tag, or deleted ones)</p>` : ''}`;
}

$('hPeriod').addEventListener('click', e => {
	const period = e.target.closest('[data-period]')?.dataset.period;
	if (!period) return;
	ui.period = period;
	if (period === 'custom' && !ui.from) [ui.from, ui.to] = [dayInput(Date.now() - 6 * DAY), dayInput(Date.now())];
	renderSkills();
});
$('hCustom').addEventListener('change', () => {
	[ui.from, ui.to] = [$('hFrom').value, $('hTo').value];
	renderSkills();
});

// Hover tooltip per bar; the whole row is the hit target.
$('hSkills').addEventListener('pointermove', e => {
	const row = e.target.closest('.barrow'), bars = row?.parentElement, tip = bars?.querySelector('.tip');
	if (!tip) return;
	tip.innerHTML = row.dataset.tip;
	tip.hidden = false;
	const fill = row.querySelector('.barfill').getBoundingClientRect(), box = bars.getBoundingClientRect();
	tip.style.left = Math.min(Math.max(fill.right - box.left - tip.offsetWidth / 2, 0), box.width - tip.offsetWidth) + 'px';
	tip.style.top = row.offsetTop - tip.offsetHeight - 4 + 'px';
});
$('hSkills').addEventListener('pointerleave', () => {
	const tip = $('hSkills').querySelector('.tip');
	if (tip) tip.hidden = true;
});

// --- neglected --------------------------------------------------------------
// Non-archived exercises by days since last practised; never practised ones first.

function renderNeglected() {
	const last = new Map();
	for (const l of doc.log) if (!(last.get(l.exerciseId) >= l.startedAt)) last.set(l.exerciseId, l.startedAt);
	const rows = doc.exercises.filter(ex => !ex.archived)
		.map(ex => ({ex, last: last.get(ex.id) ?? ''}))
		.sort((a, b) => a.last.localeCompare(b.last) || byName(a.ex, b.ex));
	const shown = ui.allNeglected ? rows : rows.slice(0, NEGLECTED_SHOWN);
	const ago = iso => {
		if (!iso) return 'never';
		const d = daysBetween(Date.parse(iso), Date.now());
		return d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
	};
	$('hNeglected').innerHTML = shown.map(({ex, last}) => `
		<a class="negrow" href="#exercise/${ex.id}">
			<span class="exname">${esc(ex.name)}</span>
			<span class="${last ? 'soft' : 'never'}">${ago(last)}</span>
		</a>`).join('')
		|| '<p class="empty">no exercises yet</p>';
	$('hNegMore').hidden = rows.length <= NEGLECTED_SHOWN;
	$('hNegMore').textContent = ui.allNeglected ? 'show fewer' : `show all (${rows.length})`;
}

$('hNegMore').addEventListener('click', () => {
	ui.allNeglected = !ui.allNeglected;
	renderNeglected();
});
