// Shared applet helpers. Load with <script src="../base.js"></script> in <head>,
// so the saved theme is applied before the first paint (no light flash).

const $ = id => document.getElementById(id);

// Every hub request goes through here. Throws if the hub can't be reached, or if it answers
// with an error status; then the error's .status holds the HTTP status (e.g. 404).
async function hubRequest(url, options) {
	const res = await fetch(url, options);
	if (!res.ok) throw Object.assign(new Error(`hub request failed: ${res.status}`), {status: res.status});
	return res;
}

// Hub data file, shared by all applets (see CLAUDE.md). save() replaces the whole file.
async function load() {
	return (await hubRequest("/api/data")).json();
}

async function save(data) {
	await hubRequest("/api/data", {
		method: "POST",
		headers: {"Content-Type": "application/json"},
		body: JSON.stringify(data),
	});
}

// Hub attachments: files in data/attachments/, addressed by plain file name (see CLAUDE.md).
async function attachmentRequest(name, options) {
	return hubRequest('/api/attachments' + (name ? '/' + encodeURIComponent(name) : ''), options);
}

async function listAttachments() {
	return (await attachmentRequest('')).json();
}

async function loadAttachment(name) {
	return (await attachmentRequest(name)).blob();
}

async function saveAttachment(name, file) {
	await attachmentRequest(name, {method: 'POST', body: file});
}

async function deleteAttachment(name) {
	await attachmentRequest(name, {method: 'DELETE'});
}

// Small "hub offline" notice, shown while the hub can't be reached.
function hubOffline(off) {
	let el = document.getElementById('hubOffline');
	if (!el && off) {
		el = document.createElement('div');
		el.id = 'hubOffline';
		el.className = 'hub-offline';
		el.textContent = 'hub offline · changes not saved';
		document.body.append(el);
	}
	if (el) el.hidden = !off;
}

// Persisted applet data, kept under data[key] in the hub:
//   const [S, save] = await store('key', {defaults});
// Call save() after changing S; writes are queued so rapid saves never overlap.
// `await save()` gives true once written, false if not (then "hub offline" is shown).
async function store(key, defaults) {
	const S = structuredClone(defaults);
	let loaded = false;
	try {
		const data = await load();
		if (data[key]) Object.assign(S, data[key]);
		else {
			// one-time move of data saved by older versions in localStorage
			const old = localStorage.getItem(key);
			if (old) {
				Object.assign(S, JSON.parse(old));
				data[key] = S;
				await save(data);
				localStorage.removeItem(key);
			}
		}
		loaded = true;
	} catch {hubOffline(true);}

	// Each save() call returns a promise that resolves to true once S, including the changes made
	// before that call, is written, or to false if the write failed. Callers may ignore it.
	let dirty = false, busy = false, waiting = [];
	async function flush() {
		busy = true;
		while (dirty) {
			dirty = false;
			const batch = waiting;
			waiting = [];
			try {
				const data = await load();
				data[key] = S;
				await save(data);
				hubOffline(false);
				batch.forEach(done => done(true));
			} catch {
				hubOffline(true);
				[...batch, ...waiting].forEach(done => done(false));
				waiting = [];
				break;
			}
		}
		busy = false;
	}
	// Never write if the first load failed: S holds defaults, not the real data.
	const persist = () => {
		if (!loaded) {hubOffline(true); return Promise.resolve(false);}
		dirty = true;
		const written = new Promise(done => waiting.push(done));
		if (!busy) flush();
		return written;
	};
	return [S, persist];
}

// Theme shared by all applets: follows the system until toggled, then light/dark is fixed.
const THEMES = {light: '☀︎', dark: '☾'};
// Kept in localStorage (UI state) so it can be applied before the first paint.
const THEME = {theme: 'auto'};
try {Object.assign(THEME, JSON.parse(localStorage.getItem('theme') || '{}'));} catch { }
const saveTheme = () => {try {localStorage.setItem('theme', JSON.stringify(THEME));} catch { } };
const darkMQ = matchMedia('(prefers-color-scheme: dark)');
const currentTheme = () => THEMES[THEME.theme] ? THEME.theme : (darkMQ.matches ? 'dark' : 'light');

function applyTheme() {
	document.documentElement.dataset.theme = currentTheme();
}
applyTheme();

// Wire up the theme toggle button: one click flips between light and dark.
function initTheme(button) {
	function apply() {
		applyTheme();
		const t = currentTheme();
		button.textContent = THEMES[t];
		button.title = 'Switch to ' + (t === 'dark' ? 'light' : 'dark') + ' theme';
	}
	darkMQ.addEventListener('change', apply);
	button.onclick = () => {
		THEME.theme = currentTheme() === 'dark' ? 'light' : 'dark';
		saveTheme(); apply();
	};
	apply();
}
