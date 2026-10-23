const [S, save] = await store('todoboard', {
	showDone: true,
	items: [
		{id: 1, text: 'Double-click a todo to edit it', done: false, note: ''},
		{id: 2, text: 'Use ✎ to add a note', done: false, note: 'Notes save as you type.'},
	],
});
// migrate the old column layout: everything becomes one list, "Done" column → completed
if (S.cols) {
	S.items = S.cols.flatMap(c => c.items.map(t => ({id: t.id, text: t.text, done: c.id === 'done', note: t.note || ''})));
	delete S.cols;
	save();
}
const newId = () => Math.max(0, ...S.items.map(t => t.id)) + 1;
const esc = s => s.replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const find = id => S.items.find(t => t.id === id);
const idOf = el => +el.closest('.todo').dataset.id;

// --- render -----------------------------------------------------------------
function render() {
	const open = S.items.filter(t => !t.done), done = S.items.filter(t => t.done);
	$('board').innerHTML = open.map(card).join('') || '<div class="empty">nothing to do</div>';
	$('doneBoard').innerHTML = done.map(card).join('');
	$('doneCount').textContent = `(${done.length})`;
	$('doneSec').hidden = !done.length;
	$('doneSec').open = S.showDone;
}

function card(t) {
	return `
      <article class="card todo ${t.done ? 'done' : ''}" data-id="${t.id}">
        <div class="text">${esc(t.text)}</div>
        <div class="actions">
          <button class="complete sage" data-act="done" title="${t.done ? 'Mark as not done' : 'Complete'}" aria-pressed="${t.done}">✓</button>
          <button class="note lav ${t.note ? 'has' : ''}" data-act="note" title="Note">✎</button>
          <button class="del rose" data-act="del" title="Delete">×</button>
        </div>
      </article>`;
}

$('doneSec').addEventListener('toggle', () => {S.showDone = $('doneSec').open; save();});

// --- actions ----------------------------------------------------------------
$('todos').addEventListener('click', e => {
	const b = e.target.closest('[data-act]'); if (!b) return;
	const id = idOf(b), t = find(id);
	if (b.dataset.act === 'done') t.done = !t.done;
	if (b.dataset.act === 'del') S.items.splice(S.items.indexOf(t), 1);
	if (b.dataset.act === 'note') return openNote(t);
	save(); render();
});

$('add').addEventListener('keydown', e => {
	if (e.key === 'Escape') {e.target.value = ''; e.target.blur();}
	if (e.key !== 'Enter') return;
	const text = e.target.value.trim(); if (!text) return;
	S.items.push({id: newId(), text, done: false, note: ''});
	e.target.value = '';
	save(); render();
});

// --- note -------------------------------------------------------------------
let noteItem = null;
function openNote(t) {
	noteItem = t;
	$('noteTitle').textContent = t.text;
	$('noteText').value = t.note || '';
	$('noteDlg').showModal();
	$('noteText').focus();
}
$('noteText').addEventListener('input', () => {noteItem.note = $('noteText').value; save();});
$('noteClose').onclick = () => $('noteDlg').close();
$('noteDlg').addEventListener('click', e => e.target === $('noteDlg') && $('noteDlg').close());
$('noteDlg').addEventListener('close', () => {noteItem.note = noteItem.note.trim(); save(); render();});

// --- editing ----------------------------------------------------------------
$('todos').addEventListener('dblclick', e => {
	const el = e.target.closest('.todo .text'); if (!el) return;
	const t = find(idOf(el)), before = t.text;
	el.contentEditable = true;
	el.focus();
	getSelection().selectAllChildren(el);
	getSelection().collapseToEnd();

	let cancelled = false;
	el.onkeydown = ev => {
		if (ev.key === 'Enter' && !ev.shiftKey) {ev.preventDefault(); el.blur();}
		if (ev.key === 'Escape') {cancelled = true; el.blur();}
	};
	el.onblur = () => {
		const text = el.innerText.trim();
		if (cancelled) t.text = before;
		else if (!text) S.items.splice(S.items.indexOf(t), 1);
		else t.text = text;
		save(); render();
	};
});

// --- keys -------------------------------------------------------------------
document.addEventListener('keydown', e => {
	if (e.metaKey || e.ctrlKey || e.altKey || $('noteDlg').open || e.target.matches('input, textarea, select, [contenteditable=true]')) return;
	if (e.key.toLowerCase() === 'n') {e.preventDefault(); $('add').focus();}
});

initTheme($('theme'));
render();
