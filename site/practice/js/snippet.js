// Snippets (exercise detail and player): a short piece of music in ABC notation, drawn as sheet
// music by abcjs (vendor/abcjs-basic-min.js, loaded by index.html as window.ABCJS).
import {esc} from './util.js';

// abcjs warnings are HTML (they underline the bad character); only their text is shown.
const plain = html => new DOMParser().parseFromString(html, 'text/html').body.textContent;

/**
 * Fills `el` with the snippet drawn as sheet music. abcjs draws in currentColor, so the notes take
 * the text colour of the theme. With `warnings`, also lists what abcjs couldn't read. If abcjs
 * isn't available or fails, the ABC text is shown instead.
 * @param {HTMLElement} el @param {string} abc @param {{warnings?: boolean}} [options]
 */
export function showSnippet(el, abc, {warnings = false} = {}) {
	el.innerHTML = '<div class="abc"></div>';
	let tune;
	try {[tune] = ABCJS.renderAbc(el.firstChild, abc, {responsive: 'resize', selectTypes: false});}
	catch {
		el.innerHTML = `<p class="hint">couldn't draw this snippet</p><pre class="abctext">${esc(abc)}</pre>`;
		return;
	}
	const problems = warnings ? tune?.warnings ?? [] : [];
	if (problems.length) el.insertAdjacentHTML('beforeend', `<ul class="error abcwarn">${problems.map(w => `<li>${esc(plain(w))}</li>`).join('')}</ul>`);
}
