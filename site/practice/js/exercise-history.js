// Per-exercise practice history (SPEC §8.2): log entries plus a BPM-over-time chart. Each entry
// has an edit button ([data-entry]); exercise.js opens the editor (log-entry.js) for it.
import {doc} from './storage.js';
import {esc, fmtDuration, fmtDate, plural} from './util.js';

/** HTML for the history card's content; call mountHistory(el) after inserting it. */
export function exerciseHistory(ex) {
	const entries = doc.log.filter(l => l.exerciseId === ex.id).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
	if (!entries.length) return '<p class="empty">not practised yet</p>';
	const total = entries.reduce((sum, l) => sum + l.durationSec, 0);
	const hasBpm = entries.some(l => l.bpmReached != null);
	return `
		<p class="summary">practised ${plural(entries.length, 'time')} · ${fmtDuration(total)} in total · last on ${fmtDate(entries[0].startedAt)}</p>
		${hasBpm ? `<div class="chart" data-exercise="${ex.id}"><div class="group sub">bpm reached</div><div class="plot"></div></div>` : ''}
		<div class="loglist">${entries.map(l => `
			<div class="logrow">
				<span>${fmtDate(l.startedAt)}</span>
				<span class="dur">${fmtDuration(l.durationSec)}</span>
				<span class="bpm">${l.bpmReached != null ? l.bpmReached + ' bpm' : ''}</span>
				<button type="button" class="icon" data-entry="${l.id}" title="Edit note, bpm or duration" aria-label="Edit entry">✎</button>
				${l.note ? `<p class="note">${esc(l.note)}</p>` : ''}
			</div>`).join('')}
		</div>`;
}

let observer = null;

// Draws the chart (if any) at the container's width, and redraws it when the width changes.
export function mountHistory(root) {
	observer?.disconnect();
	const chart = root.querySelector('.chart');
	if (!chart) return;
	const points = doc.log
		.filter(l => l.exerciseId === chart.dataset.exercise && l.bpmReached != null)
		.sort((a, b) => a.startedAt.localeCompare(b.startedAt));
	const plot = chart.querySelector('.plot');
	observer = new ResizeObserver(() => drawChart(plot, points));
	observer.observe(plot);
}

// Single-series line chart: 2px line, 8px dots ringed in the card colour, crosshair + tooltip on hover.
function drawChart(el, points) {
	const W = el.clientWidth, H = 170, L = 38, R = 14, T = 10, B = 26;
	if (!W) return;
	const times = points.map(p => Date.parse(p.startedAt));
	const t0 = times[0], t1 = times.at(-1);
	const bpms = points.map(p => p.bpmReached);
	const pad = Math.max(2, Math.round((Math.max(...bpms) - Math.min(...bpms)) * .15));
	const lo = Math.min(...bpms) - pad, hi = Math.max(...bpms) + pad;
	const x = i => t1 === t0 ? (L + W - R) / 2 : L + (times[i] - t0) / (t1 - t0) * (W - L - R);
	const y = v => T + (hi - v) / (hi - lo) * (H - T - B);
	const ticks = [...new Set([lo, Math.round((lo + hi) / 2), hi])];
	const dateLabel = (i, anchor) => `<text class="axis" x="${x(i)}" y="${H - 6}" text-anchor="${anchor}">${fmtDate(points[i].startedAt)}</text>`;

	el.innerHTML = `
		<svg width="${W}" height="${H}" role="img" aria-label="BPM reached over time">
			${ticks.map(v => `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/>
				<text class="axis" x="${L - 8}" y="${y(v)}" text-anchor="end" dominant-baseline="middle">${v}</text>`).join('')}
			${points.length > 1 ? dateLabel(0, 'start') + dateLabel(points.length - 1, 'end') : dateLabel(0, 'middle')}
			<line class="cross" y1="${T}" y2="${H - B}" visibility="hidden"/>
			<polyline class="line" points="${points.map((p, i) => `${x(i)},${y(p.bpmReached)}`).join(' ')}"/>
			${points.map((p, i) => `<circle class="dot" cx="${x(i)}" cy="${y(p.bpmReached)}" r="4"/>`).join('')}
		</svg>
		<div class="tip" hidden></div>`;

	const svg = el.querySelector('svg'), cross = el.querySelector('.cross'), tip = el.querySelector('.tip');
	const dots = [...el.querySelectorAll('.dot')];
	const show = e => {
		const px = e.clientX - svg.getBoundingClientRect().left;
		let i = 0;
		for (let j = 1; j < points.length; j++) if (Math.abs(x(j) - px) < Math.abs(x(i) - px)) i = j;
		cross.setAttribute('x1', x(i));
		cross.setAttribute('x2', x(i));
		cross.setAttribute('visibility', 'visible');
		dots.forEach((d, j) => d.setAttribute('r', j === i ? 6 : 4));
		tip.innerHTML = `<b>${points[i].bpmReached} bpm</b> · ${fmtDate(points[i].startedAt)}`;
		tip.hidden = false;
		tip.style.left = Math.min(Math.max(x(i) - tip.offsetWidth / 2, 0), W - tip.offsetWidth) + 'px';
		tip.style.top = Math.max(y(points[i].bpmReached) - tip.offsetHeight - 12, 0) + 'px';
	};
	const hide = () => {
		cross.setAttribute('visibility', 'hidden');
		dots.forEach(d => d.setAttribute('r', 4));
		tip.hidden = true;
	};
	svg.addEventListener('pointermove', show);
	svg.addEventListener('pointerdown', show);
	svg.addEventListener('pointerleave', hide);
}
