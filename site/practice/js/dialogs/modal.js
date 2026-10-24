// Modal dialogs (exercise form, log entry editor, import): a <dialog class="modal"> whose card fills it.
// Escape closes them natively; this adds a click on the backdrop and navigation (back button).
// Closing never saves; each dialog cleans up in its own 'close' listener.

/** Wires the backdrop click and navigation to close `dialog`. @param {HTMLDialogElement} dialog */
export function closeOnBackdrop(dialog) {
	// A click on the backdrop lands on the <dialog> itself. Requiring the press to start there too
	// keeps a text selection dragged out of the card from closing it.
	let pressedBackdrop = false;
	dialog.addEventListener('pointerdown', e => pressedBackdrop = e.target === dialog);
	dialog.addEventListener('click', e => {
		if (pressedBackdrop && e.target === dialog) dialog.close();
	});
	addEventListener('hashchange', () => {if (dialog.open) dialog.close();});
}
