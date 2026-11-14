// Goal roadmap: goals and their "contributes to" connections. See SPEC.md.
// The roadmap lives under data.roadmap in the hub (SPEC §4); doc is that object, changed in place.
const [doc, persist] = await store('roadmap', {schemaVersion: 1, goals: []});

const UNTITLED = 'Untitled goal';
const goalOf = id => doc.goals.find(g => g.id === id);
const titleOf = g => g.title.trim() || UNTITLED;
const supportersOf = g => doc.goals.filter(s => s.contributesTo.includes(g.id));

// Small DOM builder: el('button', {className: 'pill', onclick}, 'text', childNode)
function el(tag, props, ...children) {
	const node = Object.assign(document.createElement(tag), props);
	node.append(...children);
	return node;
}

// --- load check (SPEC §4) ---------------------------------------------------
// Connections that close a cycle in a hand-edited file, as "fromId>toId". They stay in the data
// but must be skipped wherever connections are followed for the layout.
const ignored = new Set();

// Repairs doc in memory so the rest of the code can rely on its shape. Returns what it fixed.
function checkDoc() {
	const fixed = [];
	if (!Array.isArray(doc.goals)) {doc.goals = []; fixed.push('The goal list was missing or broken and was reset.');}
	const before = doc.goals.length;
	doc.goals = doc.goals.filter(g => g && typeof g === 'object' && !Array.isArray(g));
	if (doc.goals.length < before) fixed.push('Removed entries that were not goals.');

	const seen = new Set();
	for (const g of doc.goals) {
		if (typeof g.title !== 'string') g.title = '';
		if (typeof g.description !== 'string') g.description = '';
		if (g.status !== 'done') g.status = 'open';
		if (!Array.isArray(g.contributesTo)) g.contributesTo = [];
		if (typeof g.id !== 'string' || !g.id || seen.has(g.id)) {
			g.id = crypto.randomUUID();
			fixed.push(`"${titleOf(g)}" had a missing or duplicate ID and got a new one.`);
		}
		seen.add(g.id);
	}
	for (const g of doc.goals) {
		const kept = [];
		for (const id of g.contributesTo) {
			if (id === g.id) fixed.push(`"${titleOf(g)}" contributed to itself.`);
			else if (!seen.has(id)) fixed.push(`"${titleOf(g)}" contributed to a goal that doesn't exist.`);
			else if (kept.includes(id)) fixed.push(`"${titleOf(g)}" contributed to "${titleOf(goalOf(id))}" twice.`);
			else kept.push(id);
		}
		g.contributesTo = kept;
	}

	// Cycles: walk upward depth-first; a connection back into the current path closes a cycle.
	const state = new Map(); // id → 1 while on the path, 2 when finished
	const walk = g => {
		state.set(g.id, 1);
		for (const id of g.contributesTo) {
			if (state.get(id) === 1) {
				ignored.add(g.id + '>' + id);
				fixed.push(`"${titleOf(g)}" → "${titleOf(goalOf(id))}" closes a cycle and is ignored. Remove it in the editor.`);
			} else if (!state.has(id)) walk(goalOf(id));
		}
		state.set(g.id, 2);
	};
	for (const g of doc.goals) if (!state.has(g.id)) walk(g);
	return fixed;
}

const fixed = checkDoc();
$('noticeList').replaceChildren(...fixed.map(text => el('li', {}, text)));
$('notice').hidden = !fixed.length;

// --- state and saving (SPEC §5, §7) -------------------------------------------
let sel = null;     // id of the selected goal, the one the editor shows
let pending = 0;    // saves not answered yet
let failed = false; // whether the last save failed

// Every change to doc goes through here.
function update(fn) {
	fn(doc);
	pending++;
	persist().then(ok => {pending--; failed = !ok;});
	render();
}

addEventListener('beforeunload', e => {if (pending || failed) e.preventDefault();});

// --- changes ------------------------------------------------------------------
// Creates a goal, optionally contributing to `target`, and opens it with the title selected.
function createGoal(target) {
	const goal = {id: crypto.randomUUID(), title: UNTITLED, status: 'open', description: '', contributesTo: target ? [target.id] : []};
	update(d => d.goals.push(goal));
	openEditor(goal.id, true);
}

function deleteGoal(goal) {
	if (!confirm(`Delete "${titleOf(goal)}"?\nGoals that contribute to it stay, just disconnected.`)) return;
	sel = null;
	$('editor').close();
	update(d => {
		d.goals = d.goals.filter(g => g !== goal);
		for (const g of d.goals) g.contributesTo = g.contributesTo.filter(id => id !== goal.id);
	});
}

// Goals that `goal` may start contributing to (SPEC §6.3): not itself, not its targets,
// and not a goal that contributes to it directly or indirectly, which would close a cycle.
function addable(goal) {
	const below = new Set([goal.id]);
	const collect = g => supportersOf(g).forEach(s => {if (!below.has(s.id)) {below.add(s.id); collect(s);}});
	collect(goal);
	return doc.goals.filter(g => !below.has(g.id) && !goal.contributesTo.includes(g.id));
}

// --- render -------------------------------------------------------------------
function render() {
	renderGoals();
	if ($('editor').open) renderEditor();
}

// --- graph (SPEC §6.1) ----------------------------------------------------------
const GAP_X = 20;     // between cards in a row, and between rows of standalone goals
const GAP_Y = 46;     // between the rows of a group; room for the connections
const GROUP_GAP = 44; // between groups
const PASS_W = 14;    // width a connection takes where it passes through a row it skips
const PAD = 4;        // around the whole graph, so focus rings aren't clipped by the scroller

// Works out the structure of the graph: which goals share a group, and their rows.
// Returns the connected groups (each a list of rows, top goals first, rows ordered left to
// right), the standalone goals, and the connections as {from, to, via}.
// A connection that skips rows gets a "pass" in each of them: a placeholder {pass: true} that
// sits in the row like a narrow card, so the line has its own lane and isn't hidden by cards.
// `via` lists a connection's passes from the bottom up. Connections in `ignored` are left out.
function structure() {
	const up = new Map(doc.goals.map(g => [g, g.contributesTo.filter(id => !ignored.has(g.id + '>' + id)).map(goalOf)]));
	const down = new Map(doc.goals.map(g => [g, []]));
	for (const [g, targets] of up) for (const t of targets) down.get(t).push(g);

	// row of a goal: the longest chain of steps up to a top goal
	const rowOf = new Map();
	const row = g => {
		if (!rowOf.has(g)) rowOf.set(g, up.get(g).length ? 1 + Math.max(...up.get(g).map(row)) : 0);
		return rowOf.get(g);
	};

	const seen = new Set(), groups = [], alone = [], links = [];
	for (const first of doc.goals) {
		if (seen.has(first)) continue;
		// collect everything connected to `first`, in either direction
		const members = new Set([first]), todo = [first];
		while (todo.length) {
			const g = todo.pop();
			for (const n of [...up.get(g), ...down.get(g)]) if (!members.has(n)) {members.add(n); todo.push(n);}
		}
		members.forEach(g => seen.add(g));
		if (members.size === 1) {alone.push(first); continue;}
		const rows = [];
		for (const g of doc.goals) if (members.has(g)) (rows[row(g)] ??= []).push(g);
		// what each goal or pass is linked to in the row above and below, for the ordering
		const above = new Map(), below = new Map();
		const link = (lower, upper) => {
			above.set(lower, [...above.get(lower) || [], upper]);
			below.set(upper, [...below.get(upper) || [], lower]);
		};
		for (const g of members) {
			for (const t of up.get(g)) {
				const via = [];
				let lower = g;
				for (let r = row(g) - 1; r > row(t); r--) {
					const pass = {pass: true};
					rows[r].push(pass);
					via.push(pass);
					link(lower, pass);
					lower = pass;
				}
				link(lower, t);
				links.push({from: g, to: t, via});
			}
		}
		orderRows(rows, above, below);
		groups.push(rows);
	}
	return {groups, alone, links};
}

// Orders each row by the average position of the goals its goals connect to: one sweep
// downwards (looking at the goals above), one upwards (looking at the goals below).
// Positions are in card slots from the middle of the group, since every row is centred.
function orderRows(rows, above, below) {
	const pos = new Map();
	const place = row => row.forEach((g, i) => pos.set(g, i - (row.length - 1) / 2));
	const sortRow = (row, linked) => {
		const key = new Map(row.map(g => {
			const others = linked.get(g) || [];
			return [g, others.length ? others.reduce((sum, o) => sum + pos.get(o), 0) / others.length : pos.get(g)];
		}));
		row.sort((a, b) => key.get(a) - key.get(b));
		place(row);
	};
	rows.forEach(place);
	for (let r = 1; r < rows.length; r++) sortRow(rows[r], above);
	for (let r = rows.length - 2; r >= 0; r--) sortRow(rows[r], below);
}

const svgEl = (tag, attrs) => {
	const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
	for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
	return node;
};

// Draws the graph into the graph card: cards first, to measure them, then their positions,
// then the connections. Positions are computed from scratch every time.
function renderGoals() {
	const scrollLeft = $('graph').querySelector('.scroller')?.scrollLeft || 0;
	if (!doc.goals.length) {
		$('graph').replaceChildren(el('div', {className: 'empty'},
			'No goals yet',
			el('button', {className: 'pill lav', onclick: () => createGoal()}, 'New goal')));
		return;
	}
	const {groups, alone, links} = structure();
	// DOM order is the layout order, which makes it the Tab order: group by group, row by row
	const ordered = [...groups.flat(2).filter(g => !g.pass), ...alone];
	const cards = new Map(ordered.map(g => [g, goalCard(g)]));
	const svg = svgEl('svg', {class: 'links', 'aria-hidden': 'true'});
	const canvas = el('div', {className: 'canvas'}, svg, ...cards.values());
	const scroller = el('div', {className: 'scroller'}, canvas);
	$('graph').replaceChildren(scroller);

	// measure (one reflow), before anything is positioned
	const cardW = cards.get(ordered[0]).offsetWidth;
	const avail = scroller.clientWidth - 2 * PAD;
	const heightOf = new Map(ordered.map(g => [g, cards.get(g).offsetHeight]));

	// blocks stacked top to bottom: the groups, then the standalone goals, as many per row as fit
	const blocks = groups.map(rows => ({rows, tree: true}));
	if (alone.length) {
		const perRow = Math.max(1, Math.floor((avail + GAP_X) / (cardW + GAP_X)));
		const rows = [];
		for (let i = 0; i < alone.length; i += perRow) rows.push(alone.slice(i, i + perRow));
		blocks.push({rows, tree: false});
	}
	const itemW = item => item.pass ? PASS_W : cardW;
	const span = row => row.reduce((sum, item) => sum + itemW(item) + GAP_X, -GAP_X);
	const widthOf = block => Math.max(...block.rows.map(span));
	const width = Math.max(avail, ...blocks.map(widthOf));

	// goal or pass → its box: x and w, y and h; a pass is as tall as its row
	const at = new Map();
	let y = PAD;
	blocks.forEach((block, b) => {
		if (b) y += GROUP_GAP;
		block.rows.forEach((row, r) => {
			if (r) y += block.tree ? GAP_Y : GAP_X;
			const rowH = Math.max(...row.map(item => heightOf.get(item) || 0));
			// rows of a tree are centred one by one; standalone rows share a left edge
			let x = PAD + (width - (block.tree ? span(row) : widthOf(block))) / 2;
			for (const item of row) {
				at.set(item, {x, y, w: itemW(item), h: item.pass ? rowH : heightOf.get(item)});
				if (!item.pass) {
					cards.get(item).style.left = x + 'px';
					cards.get(item).style.top = y + 'px';
				}
				x += itemW(item) + GAP_X;
			}
			y += rowH;
		});
	});
	canvas.style.width = width + 2 * PAD + 'px';
	canvas.style.height = y + PAD + 'px';

	// connections: from the top of the contributing card up to the bottom of its target,
	// straight through each pass on the way
	const marker = svgEl('marker', {id: 'arrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 6, markerHeight: 6, orient: 'auto'});
	marker.append(svgEl('path', {d: 'M0 0L10 5L0 10z'}));
	svg.append(marker);
	const mid = box => box.x + box.w / 2;
	for (const {from, to, via} of links) {
		let x = mid(at.get(from)), y = at.get(from).y;
		let d = `M${x} ${y}`;
		// an S-curve up to (x2, y2), leaving and arriving vertically
		const curveTo = (x2, y2) => {
			const bend = (y - y2) / 2;
			d += `C${x} ${y - bend} ${x2} ${y2 + bend} ${x2} ${y2}`;
			x = x2; y = y2;
		};
		for (const pass of via) {
			const box = at.get(pass);
			curveTo(mid(box), box.y + box.h);
			d += `V${y = box.y}`;
		}
		curveTo(mid(at.get(to)), at.get(to).y + at.get(to).h + 3);
		const path = svgEl('path', {class: 'link', 'marker-end': 'url(#arrow)', d});
		path.dataset.from = from.id;
		path.dataset.to = to.id;
		svg.append(path);
	}
	scroller.scrollLeft = scrollLeft;
}

// the number of standalone goals per row and the centring depend on the width
let lastWidth = innerWidth;
addEventListener('resize', () => {
	if (innerWidth === lastWidth) return;
	lastWidth = innerWidth;
	renderGoals();
});

function goalCard(g) {
	const done = g.status === 'done';
	const card = el('button', {className: 'goal' + (done ? ' done' : ''), onclick: () => openEditor(g.id)},
		el('span', {ariaHidden: 'true'}, done ? '✓' : '○'),
		el('span', {className: 'title'}, titleOf(g)));
	card.dataset.id = g.id;
	card.title = titleOf(g);
	card.ariaLabel = `${titleOf(g)} (${done ? 'done' : 'open'}${g.description.trim() ? ', has a description' : ''})`;
	if (g.description.trim()) card.append(el('span', {className: 'notes', ariaHidden: 'true', title: 'Has a description'}, '≡'));
	return card;
}

// --- editor (SPEC §6.2) ---------------------------------------------------------
function openEditor(id, selectTitle) {
	sel = id;
	if (!$('editor').open) $('editor').showModal();
	render();
	if (selectTitle) {$('edTitle').focus(); $('edTitle').select();}
}

// Fills the editor from the selected goal. The text fields are only written when they differ,
// so the field being typed in keeps its focus and cursor.
function renderEditor() {
	const goal = goalOf(sel);
	if (!goal) return $('editor').close();
	if ($('edTitle').value !== goal.title) $('edTitle').value = goal.title;
	if ($('edDesc').value !== goal.description) $('edDesc').value = goal.description;
	$('edDone').checked = goal.status === 'done';
	// grow the textarea with its content
	$('edDesc').style.height = 'auto';
	$('edDesc').style.height = $('edDesc').scrollHeight + 2 + 'px';

	$('edLinks').replaceChildren(...linksIn(goal.description).map(url =>
		el('li', {}, el('a', {href: url, target: '_blank', rel: 'noopener noreferrer'}, url))));

	const targets = goal.contributesTo.map(goalOf);
	$('edTargets').replaceChildren(...targets.map(t => el('span', {className: 'chip target'},
		titleOf(t),
		el('button', {
			ariaLabel: `Remove "${titleOf(t)}"`, title: 'Remove',
			onclick: () => update(() => goal.contributesTo = goal.contributesTo.filter(id => id !== t.id)),
		}, '×'))));
	if (!targets.length) $('edTargets').append(el('span', {className: 'none'}, 'Nothing. This is a top goal.'));

	const options = addable(goal);
	$('edAdd').replaceChildren(el('option', {value: ''}, options.length ? 'Add…' : 'No goal to add'),
		...options.map(g => el('option', {value: g.id}, titleOf(g))));
	$('edAdd').disabled = !options.length;

	const supporters = supportersOf(goal);
	$('edSupporters').replaceChildren(...supporters.map(s =>
		el('button', {className: 'chip', onclick: () => openEditor(s.id)}, (s.status === 'done' ? '✓ ' : '○ ') + titleOf(s))));
	if (!supporters.length) $('edSupporters').append(el('span', {className: 'none'}, 'No supporting goals yet.'));
}

// The http(s) links in a text, without trailing punctuation, each once.
function linksIn(text) {
	const urls = (text.match(/https?:\/\/[^\s<>"']+/g) || []).map(u => u.replace(/[.,;:!?)\]]+$/, ''));
	return [...new Set(urls)];
}

$('edTitle').addEventListener('input', e => update(() => goalOf(sel).title = e.target.value));
$('edDesc').addEventListener('input', e => update(() => goalOf(sel).description = e.target.value));
$('edDone').addEventListener('change', e => update(() => goalOf(sel).status = e.target.checked ? 'done' : 'open'));
$('edAdd').addEventListener('change', e => {
	const id = e.target.value;
	if (id) update(() => goalOf(sel).contributesTo.push(id));
});
$('edAddSupport').onclick = () => createGoal(goalOf(sel));
$('edDelete').onclick = () => deleteGoal(goalOf(sel));
$('edClose').onclick = () => $('editor').close();
$('newGoal').onclick = () => createGoal();

// A click on the backdrop lands on the <dialog> itself. Requiring the press to start there too
// keeps a text selection dragged out of the card from closing the editor.
let pressedBackdrop = false;
$('editor').addEventListener('pointerdown', e => pressedBackdrop = e.target === $('editor'));
$('editor').addEventListener('click', e => {if (pressedBackdrop && e.target === $('editor')) $('editor').close();});
// The cards are redrawn while the editor is open, so focus is handed back by hand.
$('editor').addEventListener('close', () => document.querySelector(`.goal[data-id="${sel}"]`)?.focus());

initTheme($('theme'));
render();
