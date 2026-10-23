// Small formatting helpers shared by the views.

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

// 330 → "5:30"
export const fmtDuration = sec => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
export const fmtDate = iso => new Date(iso).toLocaleDateString(undefined, {year: 'numeric', month: 'short', day: 'numeric'});

export const byName = (a, b) => a.name.localeCompare(b.name, undefined, {sensitivity: 'base'});
export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
// "A", "A and B", "A, B and C"
export const list = names => names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names.at(-1);
