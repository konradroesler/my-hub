// Shared applet helpers. Load with <script src="../base.js"></script> in <head>,
// so the saved theme is applied before the first paint (no light flash).

const $ = id => document.getElementById(id);

// Persisted settings object: const [S, save] = store('key', {defaults});
function store(key, defaults) {
	const S = structuredClone(defaults);
	try {Object.assign(S, JSON.parse(localStorage.getItem(key) || '{}'));} catch { }
	const save = () => {try {localStorage.setItem(key, JSON.stringify(S));} catch { } };
	return [S, save];
}

// Theme shared by all applets: follows the system until toggled, then light/dark is fixed.
const THEMES = {light: '☀︎', dark: '☾'};
const [THEME, saveTheme] = store('theme', {theme: 'auto'});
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
