const GROUPS = [
	{
		id: 'maj', name: 'Major', base: [0, 2, 4, 5, 7, 9, 11],
		modes: ['Ionian (major)', 'Dorian', 'Phrygian', 'Lydian', 'Mixolydian', 'Aeolian (minor)', 'Locrian']
	},
	{
		id: 'hm', name: 'Harmonic minor', base: [0, 2, 3, 5, 7, 8, 11],
		modes: ['Harmonic minor', 'Locrian ♮6', 'Ionian ♯5', 'Dorian ♯4', 'Phrygian dominant', 'Lydian ♯2', 'Altered ♭♭7']
	},
	{
		id: 'mm', name: 'Melodic minor', base: [0, 2, 3, 5, 7, 9, 11],
		modes: ['Melodic minor', 'Dorian ♭2', 'Lydian augmented', 'Lydian dominant', 'Mixolydian ♭6', 'Locrian ♮2', 'Altered']
	},
	{
		id: 'hmaj', name: 'Harmonic major', base: [0, 2, 4, 5, 7, 8, 11],
		modes: ['Harmonic major', 'Dorian ♭5', 'Phrygian ♭4', 'Lydian ♭3', 'Mixolydian ♭2', 'Lydian aug. ♯2', 'Locrian ♭♭7']
	},
];
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const ROOTS = [ // name, letter index, pitch class
	['C', 0, 0], ['D♭', 1, 1], ['D', 1, 2], ['E♭', 2, 3], ['E', 2, 4], ['F', 3, 5],
	['F♯', 3, 6], ['G', 4, 7], ['A♭', 5, 8], ['A', 5, 9], ['B♭', 6, 10], ['B', 6, 11],
];
const ACC = {'-2': '♭♭', '-1': '♭', '0': '', '1': '♯', '2': '♯♯'};
const mod = (a, n) => ((a % n) + n) % n;

const MODES = {};
for (const g of GROUPS) {
	g.modes.forEach((name, k) => {
		const scale = [...g.base.slice(k), ...g.base.slice(0, k).map(x => x + 12)].map(x => x - g.base[k]);
		MODES[g.id + k] = {name, group: g.name, scale};
	});
}

// --- settings ---------------------------------------------------------------
const [S, save] = await store('tonstufen', {from: 0, to: 7, len: 16, leap: 0, norep: true, start1: false, bpm: 72, root: 'rand', oct: 3, modes: ['maj0', 'maj5']});

// position p: 0 = degree 1, 7 = octave, negative = below the root
function label(p) {
	return p < 0 ? String(mod(p, 7) + 1) : String(p + 1);
}
function posOption(p) {
	return p < 0 ? `${mod(p, 7) + 1} ↓` : String(p + 1);
}

for (const sel of [$('from'), $('to')]) {
	for (let p = -7; p <= 14; p++) sel.add(new Option(posOption(p), p));
}
$('root').add(new Option('random', 'rand'));
ROOTS.forEach((r, i) => $('root').add(new Option(r[0], i)));
ROOTS.forEach((r, i) => $('rootQuick').add(new Option(r[0], i)));
$('rootQuick').add(new Option('random', 'rand'));

// changing the root keeps the current sequence, just transposes it
$('rootQuick').onchange = e => {
	stop();
	S.root = e.target.value;
	cur.rootIdx = S.root === 'rand' ? Math.floor(Math.random() * 12) : +S.root;
	save(); syncForm(); render();
};

$('groups').innerHTML = GROUPS.map(g => `
  <div>
    <h3 data-g="${g.id}" title="toggle all">${g.name}</h3>
    ${g.modes.map((m, k) => `<label><input type="checkbox" value="${g.id}${k}"> ${m}</label>`).join('')}
  </div>`).join('');

function syncForm() {
	$('from').value = S.from; $('to').value = S.to;
	$('len').value = S.len; $('leap').value = S.leap;
	$('norep').checked = S.norep; $('start1').checked = S.start1;
	$('bpm').value = S.bpm; $('bpmVal').textContent = S.bpm + ' bpm';
	$('root').value = S.root; $('oct').value = S.oct;
	document.querySelectorAll('#groups input').forEach(c => c.checked = S.modes.includes(c.value));
}
function readForm() {
	S.from = +$('from').value; S.to = +$('to').value;
	S.len = Math.max(2, Math.min(64, +$('len').value || 16));
	S.leap = +$('leap').value; S.norep = $('norep').checked; S.start1 = $('start1').checked;
	S.bpm = +$('bpm').value; S.root = $('root').value; S.oct = +$('oct').value;
	S.modes = [...document.querySelectorAll('#groups input:checked')].map(c => c.value);
	save();
}

$('settings').addEventListener('change', e => {
	readForm();
	if (e.target.id !== 'bpm') newExercise();
});
$('bpm').addEventListener('input', () => {S.bpm = +$('bpm').value; $('bpmVal').textContent = S.bpm + ' bpm'; save();});
document.querySelectorAll('[data-r]').forEach(b => b.onclick = () => {
	[S.from, S.to] = b.dataset.r.split(',').map(Number);
	save(); syncForm(); newExercise();
});
document.querySelectorAll('[data-g]').forEach(h => h.onclick = () => {
	const boxes = [...document.querySelectorAll(`#groups input[value^="${h.dataset.g}"]`)]
		.filter(c => c.value.slice(0, -1) === h.dataset.g);
	const all = boxes.every(c => c.checked);
	boxes.forEach(c => c.checked = !all);
	readForm(); newExercise();
});
initTheme($('theme'));

$('gear').onclick = () => $('settings').hidden = !$('settings').hidden;

// --- exercise ---------------------------------------------------------------
let cur = null;
const pick = arr => arr[Math.floor(Math.random() * arr.length)];

function newExercise() {
	stop();
	const ids = S.modes.length ? S.modes : ['maj0'];
	const rootIdx = S.root === 'rand' ? Math.floor(Math.random() * 12) : +S.root;
	const lo = Math.min(S.from, S.to), hi = Math.max(S.from, S.to);
	const all = []; for (let p = lo; p <= hi; p++) all.push(p);

	const seq = [];
	for (let i = 0; i < S.len; i++) {
		const prev = seq[i - 1];
		if (i === 0 && S.start1) {
			// the root itself, or else an octave of it that lies inside the range
			seq.push([0, -7, 7, 14].find(p => p >= lo && p <= hi) ?? 0);
			continue;
		}
		let cand = all.filter(p => prev === undefined ||
			((!S.norep || p !== prev) && (!S.leap || Math.abs(p - prev) <= S.leap)));
		if (!cand.length) cand = all;
		seq.push(pick(cand));
	}
	cur = {modeId: pick(ids), rootIdx, seq};
	render();
	if (activeWorkout) {activeWorkout = null; renderWorkouts();}
}

function noteName(p) {
	const [, rl, rpc] = ROOTS[cur.rootIdx];
	const d = mod(p, 7);
	const letter = (rl + d) % 7;
	const pc = mod(rpc + MODES[cur.modeId].scale[d], 12);
	const acc = mod(pc - MAJOR[letter] + 6, 12) - 6;
	return LETTERS[letter] + (ACC[acc] ?? '');
}
function rootMidi() {return 12 * (S.oct + 1) + ROOTS[cur.rootIdx][2];}
function midiOf(p) {return rootMidi() + Math.floor(p / 7) * 12 + MODES[cur.modeId].scale[mod(p, 7)];}

function render() {
	const m = MODES[cur.modeId];
	$('group').textContent = m.group;
	$('rootQuick').value = cur.rootIdx;
	$('modeName').textContent = m.name;
	$('formula').textContent = m.scale.map((s, i) => (ACC[s - MAJOR[i]] ?? '') + (i + 1)).join(' ');
	$('seq').innerHTML = cur.seq.map((p, i) =>
		`<button class="deg ${p < 0 ? 'low' : p >= 7 ? 'high' : ''}" data-i="${i}">
       <span class="num">${label(p)}</span><span class="note">${noteName(p)}</span>
     </button>`).join('');
}

$('seq').addEventListener('click', e => {
	const b = e.target.closest('.deg'); if (!b) return;
	stop();
	const i = +b.dataset.i;
	highlight(i);
	tone(midiOf(cur.seq[i]), ac().currentTime + 0.02, 0.9);
});

function highlight(i) {
	document.querySelectorAll('.deg').forEach((b, j) => {
		b.classList.toggle('on', j === i);
		b.classList.toggle('done', i >= 0 && j < i);
	});
}

// --- audio ------------------------------------------------------------------
let ctx, master;
const voices = new Set(), timers = [];
function ac() {
	if (!ctx) {
		ctx = new (window.AudioContext || window.webkitAudioContext)();
		master = ctx.createDynamicsCompressor();
		master.connect(ctx.destination);
	}
	if (ctx.state === 'suspended') ctx.resume();
	return ctx;
}
const hz = m => 440 * Math.pow(2, (m - 69) / 12);

function tone(midi, t, dur, vol = 0.22, type = 'triangle') {
	const c = ac();
	const g = c.createGain(), f = c.createBiquadFilter();
	f.type = 'lowpass'; f.frequency.value = 2200;
	g.gain.setValueAtTime(0, t);
	g.gain.linearRampToValueAtTime(vol, t + 0.02);
	g.gain.exponentialRampToValueAtTime(vol * 0.55, t + dur * 0.5);
	g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
	g.connect(f); f.connect(master);
	const oscs = [[type, 1, 1], ['sine', 2, 0.15]].map(([ty, mult, lvl]) => {
		const o = c.createOscillator(), og = c.createGain();
		o.type = ty; o.frequency.value = hz(midi) * mult; og.gain.value = lvl;
		o.connect(og); og.connect(g); o.start(t); o.stop(t + dur + 0.05);
		voices.add(o); o.onended = () => voices.delete(o);
		return o;
	});
	return oscs;
}

function drone(midi, t, dur) {
	const c = ac();
	const g = c.createGain();
	g.gain.setValueAtTime(0, t);
	g.gain.linearRampToValueAtTime(0.07, t + 0.6);
	g.gain.setValueAtTime(0.07, t + dur - 0.6);
	g.gain.linearRampToValueAtTime(0, t + dur);
	g.connect(master);
	for (const [m, lvl] of [[midi - 12, 1], [midi, 0.5], [midi + 7, 0.18]]) {
		const o = c.createOscillator(), og = c.createGain();
		o.type = 'sine'; o.frequency.value = hz(m); og.gain.value = lvl;
		o.connect(og); og.connect(g); o.start(t); o.stop(t + dur);
		voices.add(o); o.onended = () => voices.delete(o);
	}
}

function stop() {
	timers.splice(0).forEach(clearTimeout);
	for (const o of voices) {try {o.stop();} catch { } }
	voices.clear();
	highlight(-1);
}

function run(withTones) {
	stop();
	const c = ac(), beat = 60 / S.bpm, t0 = c.currentTime + 0.1;
	const n = cur.seq.length, total = (n + 2) * beat;
	tone(rootMidi(), t0, beat * 1.8, 0.25);
	if (!withTones) drone(rootMidi(), t0 + beat * 2, n * beat + beat * 0.5);
	cur.seq.forEach((p, i) => {
		const t = t0 + (i + 2) * beat;
		if (withTones) tone(midiOf(p), t, beat * 0.95);
		timers.push(setTimeout(() => highlight(i), (t - c.currentTime) * 1000));
	});
	timers.push(setTimeout(() => highlight(-1), (t0 + total - c.currentTime) * 1000 + 200));
}

$('bNew').onclick = newExercise;
$('bRoot').onclick = () => {stop(); tone(rootMidi(), ac().currentTime + 0.02, 1.8, 0.25);};
$('bGuide').onclick = () => run(false);
$('bListen').onclick = () => run(true);
$('bReveal').onclick = () => $('seq').classList.toggle('reveal');

document.addEventListener('keydown', e => {
	if (e.metaKey || e.ctrlKey || e.altKey || e.target.matches('input, select')) return;
	const k = e.key.toLowerCase();
	const act = {
		n: newExercise, r: () => $('bRoot').click(), g: () => run(false), l: () => run(true),
		s: () => $('bReveal').click(), escape: stop
	}[k];
	if (act) {e.preventDefault(); act();}
});

// --- workouts: saved number sequences ---------------------------------------
const [W, saveW] = await store('tonstufen-workouts', {list: []});
let activeWorkout = null;

// "1 3 5 8 5_ 1" -> positions; 5_ (or 5↓, -5) is degree 5 below the root
function parseSeq(text) {
	const toks = text.trim().split(/[\s,;]+/).filter(Boolean);
	const seq = [];
	for (const t of toks) {
		const m = t.match(/^(-)?(\d{1,2})(↓|_)?$/);
		if (!m) return null;
		const d = +m[2], below = !!(m[1] || m[3]);
		if (below ? d < 1 || d > 7 : d < 1 || d > 15) return null;
		seq.push(below ? d - 8 : d - 1);
	}
	return seq.length ? seq : null;
}
const fmtSeq = seq => seq.map(p => label(p) + (p < 0 ? '↓' : '')).join(' ');

function showSeq(seq) {
	stop();
	cur.seq = seq;
	render();
}

function renderWorkouts() {
	$('wlist').innerHTML = W.list.length ? W.list.map((w, i) => `
  <span class="wo ${w.name === activeWorkout ? 'on' : ''}">
    <button data-load="${i}" title="Load"><span></span><small>${fmtSeq(w.seq)}</small></button>
    <button class="x" data-del="${i}" title="Delete" aria-label="Delete">×</button>
  </span>`).join('') : '<span class="empty">No workouts yet. Type a sequence below (or grab the current one) and save it.</span>';
	// names go in as text, not HTML
	$('wlist').querySelectorAll('[data-load] span').forEach((el, i) => el.textContent = W.list[i].name);
}

$('wlist').addEventListener('click', e => {
	const load = e.target.closest('[data-load]'), del = e.target.closest('[data-del]');
	if (load) {
		const w = W.list[+load.dataset.load];
		activeWorkout = w.name;
		$('wName').value = w.name; $('wSeq').value = fmtSeq(w.seq);
		$('wSeq').classList.remove('bad');
		showSeq([...w.seq]);
		renderWorkouts();
	} else if (del) {
		const w = W.list[+del.dataset.del];
		if (!confirm(`Delete workout “${w.name}”?`)) return;
		W.list.splice(+del.dataset.del, 1);
		if (w.name === activeWorkout) activeWorkout = null;
		saveW(); renderWorkouts();
	}
});

// typing a sequence previews it right away
$('wSeq').addEventListener('input', () => {
	const seq = parseSeq($('wSeq').value);
	$('wSeq').classList.toggle('bad', !seq && $('wSeq').value.trim() !== '');
	if (seq) showSeq(seq);
});

$('wCur').onclick = () => {
	$('wSeq').value = fmtSeq(cur.seq);
	$('wSeq').classList.remove('bad');
};

function saveWorkout() {
	const seq = parseSeq($('wSeq').value);
	if (!seq) {$('wSeq').classList.add('bad'); $('wSeq').focus(); return;}
	let name = $('wName').value.trim();
	if (!name) {
		let n = W.list.length + 1;
		while (W.list.some(w => w.name === 'Workout ' + n)) n++;
		name = 'Workout ' + n;
	}
	const i = W.list.findIndex(w => w.name === name);
	if (i >= 0) W.list[i].seq = seq; else W.list.push({name, seq});
	saveW();
	activeWorkout = name;
	$('wName').value = name;
	showSeq([...seq]);
	renderWorkouts();
}
$('wSave').onclick = saveWorkout;
for (const id of ['wName', 'wSeq']) $(id).addEventListener('keydown', e => {if (e.key === 'Enter') saveWorkout();});

syncForm();
renderWorkouts();
newExercise();
