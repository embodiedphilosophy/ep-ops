// When a session happens, as one sortable order (Dec 18 2026, Jake: "change a module's date and it moves up or down the list, and the
// order changes everywhere"). Every list of a program's sessions (Program Design's modules, the landing page facts, Circle's lessons and
// session numbers) sorts with byWhen: the date, then the time of day ("9am ET", "7:30pm ET"), then the sheet's row order.
// No imports: the website has the same rule in its lib/lp/sessionsof.js.

// "9am ET" → 540, "7:30pm" → 1170, "noon" → 720; anything else (blank: the track default) sorts after the timed sessions of its day
export function minutesOf(time) {
  const s = String(time || '').trim().toLowerCase();
  if (/^noon\b/.test(s)) return 720;
  const m = s.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/);
  if (!m) return 24 * 60;
  const h = Number(m[1]) % 12 + (m[3] === 'pm' ? 12 : 0);
  return h * 60 + Number(m[2] || 0);
}
export const byWhen = (a, b) => String(a.date).localeCompare(String(b.date)) || minutesOf(a.time) - minutesOf(b.time) || (Number(a._row) || 0) - (Number(b._row) || 0);

// The time box's "HH:MM" (24-hour) ↔ the sheet's "9:30am ET"
export function sheetTime(hhmm) {
  const m = String(hhmm || '').match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return '';
  const h = Number(m[1]), min = m[2], ap = h >= 12 ? 'pm' : 'am', h12 = h % 12 || 12;
  return `${h12}${min === '00' ? '' : `:${min}`}${ap} ET`;
}
export function boxTime(time) {
  const n = minutesOf(time);
  return n >= 24 * 60 ? '' : `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
}
