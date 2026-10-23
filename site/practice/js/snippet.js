// Snippets (exercise detail and player): a short piece of music in ABC notation, drawn as sheet
// music by abcjs (vendor/abcjs-basic-min.js, loaded by index.html as window.ABCJS).
import {esc} from './util.js';

const OPTIONS = {selectTypes: false};

// abcjs warnings are HTML (they underline the bad character); only their text is shown.
const plain = html => new DOMParser().parseFromString(html, 'text/html').body.textContent;

/**
 * Fills `el` with the snippet drawn as sheet music, centred, and scaled down to fit narrow screens.
 * abcjs draws in currentColor, so the notes take the text colour of the theme. With `warnings`,
 * also lists what abcjs couldn't read. If abcjs isn't available or fails, the ABC text is shown instead.
 * @param {HTMLElement} el @param {string} abc @param {{warnings?: boolean}} [options]
 */
export function showSnippet(el, abc, {warnings = false} = {}) {
	el.innerHTML = '<div class="abc"></div>';
	const box = el.firstChild;
	let tune;
	try {
		[tune] = ABCJS.renderAbc(box, abc, OPTIONS);
		// abcjs lays music out on a fixed-width staff (740) and centres the title over all of it, so a
		// short snippet would sit left of its title. Drawn again as wide as the music, they line up.
		const groups = tune?.engraver?.staffgroups ?? [];
		const width = Math.max(...groups.map(g => g.w)) - Math.min(...groups.map(g => g.startx));
		if (width > 0 && width < 740) [tune] = ABCJS.renderAbc(box, abc, {...OPTIONS, staffwidth: Math.ceil(width)});
		// a viewBox lets CSS scale the drawing down (max-width) while it keeps its proportions; the
		// box's fixed height from abcjs would leave a gap below the scaled drawing
		const svg = box.querySelector('svg');
		svg?.setAttribute('viewBox', `0 0 ${svg.getAttribute('width')} ${svg.getAttribute('height')}`);
		box.removeAttribute('style');
	} catch {
		el.innerHTML = `<p class="hint">couldn't draw this snippet</p><pre class="abctext">${esc(abc)}</pre>`;
		return;
	}
	const problems = warnings ? tune?.warnings ?? [] : [];
	if (problems.length) el.insertAdjacentHTML('beforeend', `<ul class="error abcwarn">${problems.map(w => `<li>${esc(plain(w))}</li>`).join('')}</ul>`);
}
