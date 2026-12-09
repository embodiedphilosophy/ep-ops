// A program with a row standing for the whole of it (Jake, 9 Dec 2026: Meditation Resolution). E051, "Meditation Resolution
// (Jan 01–Jan 05)", is the website listing, carries the promo emails tagged [E051] and the Circle event; the program's own
// sessions (a meditation and a lecture each day) share its series. The promotion belongs to the whole: the sessions only get
// what each session needs (a teacher, their bio, readings, slides), not ten sets of promo emails.
const multiDay = e => !!(e.end_date && e.end_date !== e.date);

// calendar → Set of event IDs that are sessions under such a row (not the row itself)
export function underWhole(cal) {
  const by = new Map();
  for (const e of cal) if (e.series) { if (!by.has(e.series)) by.set(e.series, []); by.get(e.series).push(e); }
  const out = new Set();
  for (const evs of by.values()) if (evs.length > 1 && evs.some(multiDay)) for (const e of evs) if (!multiDay(e)) out.add(e.id);
  return out;
}
