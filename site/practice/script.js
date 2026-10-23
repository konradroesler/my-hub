// Entry point: theme, view switching and rendering. Data lives in storage.js (see SPEC.md).
import {doc} from './storage.js';

initTheme($('theme'));

// --- views ------------------------------------------------------------------
// The current view is the URL hash (#library, #routines, …), so reload and back/forward keep it.
const VIEWS = ['library', 'routines', 'history', 'tags'];
const currentView = () => VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : VIEWS[0];

const count = (n, one, many) => n ? `${n} ${n === 1 ? one : many}` : `no ${many} yet`;

const RENDER = {
	library() {$('libraryEmpty').textContent = count(doc.exercises.length, 'exercise', 'exercises');},
	routines() {$('routinesEmpty').textContent = count(doc.routines.length, 'routine', 'routines');},
	history() {$('historyEmpty').textContent = count(doc.sessions.length, 'session', 'sessions');},
	tags() {$('tagsEmpty').textContent = count(doc.tags.length, 'tag', 'tags');},
};

function render() {
	const view = currentView();
	for (const v of VIEWS) $('view-' + v).hidden = v !== view;
	for (const a of $('tabs').children) {
		if (a.hash === '#' + view) a.setAttribute('aria-current', 'page');
		else a.removeAttribute('aria-current');
	}
	RENDER[view]();
}

addEventListener('hashchange', render);
render();
