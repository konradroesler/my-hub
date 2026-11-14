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

// Temporary plain list of goal cards; step 2 replaces it with the graph of SPEC §6.1.
function renderGoals() {
	if (!doc.goals.length) {
		$('graph').replaceChildren(el('div', {className: 'empty'},
			'No goals yet',
			el('button', {className: 'pill lav', onclick: () => createGoal()}, 'New goal')));
		return;
	}
	$('graph').replaceChildren(el('div', {className: 'goals'}, ...doc.goals.map(goalCard)));
}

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
