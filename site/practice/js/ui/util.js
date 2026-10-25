// Small formatting helpers shared by the views.

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

const pad = n => String(n).padStart(2, '0');
// 330 → "5:30", 3930 → "1:05:30"
export const fmtDuration = sec => sec >= 3600
	? `${Math.floor(sec / 3600)}:${pad(Math.floor(sec / 60) % 60)}:${pad(sec % 60)}`
	: `${Math.floor(sec / 60)}:${pad(sec % 60)}`;
// "5:30" → 330, "5" → 300 (minutes), "1:05:30" → 3930, "" → null; anything else → NaN
export function parseDuration(s) {
	if (!s.trim()) return null;
	const m = s.trim().match(/^(\d+)(?::(\d{1,2}))?(?::(\d{1,2}))?$/);
	if (!m) return NaN;
	return m[3] != null ? +m[1] * 3600 + +m[2] * 60 + +m[3] : +m[1] * 60 + +(m[2] ?? 0);
}
export const fmtDate = iso => new Date(iso).toLocaleDateString(undefined, {year: 'numeric', month: 'short', day: 'numeric'});
export const fmtDateTime = iso => new Date(iso).toLocaleString(undefined, {year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'});
// "Fri 14:57"
export const fmtDayTime = iso => new Date(iso).toLocaleString(undefined, {weekday: 'short', hour: '2-digit', minute: '2-digit'});
// Local midnight of the day of `ms`, and whole calendar days between two such days.
export const startOfDay = ms => new Date(ms).setHours(0, 0, 0, 0);
export const daysBetween = (a, b) => Math.round((startOfDay(b) - startOfDay(a)) / 864e5);

export const byName = (a, b) => a.name.localeCompare(b.name, undefined, {sensitivity: 'base'});
export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
// a plain object (not null, not an array), e.g. a parsed JSON object
export const isObject = v => v != null && typeof v === 'object' && !Array.isArray(v);
// "A", "A and B", "A, B and C"
export const list = names => names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names.at(-1);
