// Entry point: theme and routing. Data lives in storage.js (see ../SPEC.md, ../PROGRESS.md).
import {doc} from './storage.js';
import {renderLibrary} from './library.js';
import {renderExercise} from './exercise.js';
import {renderTags} from './tags.js';
import {renderRoutines} from './routines.js';
import {renderRoutine} from './routine.js';
import {renderReview} from './review.js';
import {renderPlayer, renderBanner} from './player.js';
import {plural} from './util.js';

initTheme($('theme'));

// --- routing ----------------------------------------------------------------
// The route is the URL hash, so reload and back/forward keep it. (The exercise form is a modal
// dialog on top of a view, not a route; see exercise-form.js.) Each route shows one view
// (<section id="view-…">) and highlights one tab; its render function may return a leave()
// handler that runs before the next route renders. The "session in progress" banner shows above
// every view but the player.
const count = (n, one) => n ? plural(n, one) : `no ${one}s yet`;
const ROUTES = [
	[/^library$/, 'library', 'library', renderLibrary],
	[/^exercise\/(.+)$/, 'exercise', 'library', renderExercise],
	[/^routines$/, 'routines', 'routines', renderRoutines],
	[/^routine\/(.+)$/, 'routine', 'routines', renderRoutine],
	[/^review\/(.+)$/, 'review', 'routines', renderReview],
	[/^play\/(.+)$/, 'play', 'routines', renderPlayer],
	[/^history$/, 'history', 'history', () => {$('historyEmpty').textContent = count(doc.sessions.length, 'session');}],
	[/^tags$/, 'tags', 'tags', renderTags],
];

let leave = null, lastView = null;

function route() {
	leave?.();
	leave = null;
	const hash = location.hash.slice(1);
	let args = [];
	const [, view, tab, render] = ROUTES.find(([re]) => (args = hash.match(re)?.slice(1))) ?? ROUTES[0];
	for (const section of document.querySelectorAll('main > .view')) section.hidden = section.id !== 'view-' + view;
	for (const a of $('tabs').children) {
		if (a.hash === '#' + tab) a.setAttribute('aria-current', 'page');
		else a.removeAttribute('aria-current');
	}
	if (view !== lastView || args?.length) scrollTo(0, 0);  // views of one item start at the top
	lastView = view;
	leave = render(...(args ?? [])) ?? null;
	renderBanner(view);
}

addEventListener('hashchange', route);
route();
