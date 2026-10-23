// Embedded PDFs (exercise detail and player): each PDF is fetched through storage.js and shown
// with the browser's PDF viewer.
import {pdfUrl} from './storage.js';
import {esc} from './util.js';

/** @typedef {import('./types.js').Attachment} Attachment */

/**
 * Fills `el` with one embedded viewer per attachment. Returns a function that revokes the PDFs'
 * object URLs; call it before `el` is filled again or left.
 * @param {HTMLElement} el @param {Attachment[]} attachments
 */
export function showPdfs(el, attachments) {
	let urls = [], gone = false;
	el.innerHTML = attachments.map((a, i) => `
		<figure class="pdf">
			<figcaption><span>${esc(a.label)}</span><a hidden target="_blank" rel="noopener" data-pdf-link="${i}">open ↗</a></figcaption>
			<iframe title="${esc(a.label)}" data-pdf="${i}"></iframe>
		</figure>`).join('');
	attachments.forEach(async (a, i) => {
		let url;
		try {url = await pdfUrl(a.fileName);}
		catch {
			if (!gone) el.querySelector(`[data-pdf="${i}"]`).replaceWith(Object.assign(document.createElement('p'), {className: 'empty', textContent: "couldn't load this PDF"}));
			return;
		}
		if (gone) return URL.revokeObjectURL(url);  // left meanwhile
		urls.push(url);
		el.querySelector(`[data-pdf="${i}"]`).src = url;
		Object.assign(el.querySelector(`[data-pdf-link="${i}"]`), {href: url, hidden: false});
	});
	return () => {
		gone = true;
		urls.forEach(URL.revokeObjectURL);
		urls = [];
	};
}
