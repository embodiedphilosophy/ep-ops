// Programs › Year: every program in the coming 12 months on one timeline, a lane per school, so overlaps show at a glance.
// Pure rules only (no network), so scripts/ops-test/programs-year.mjs can test them. The rows are Programs' own
// (lib/ops/readiness.js readinessRows, with groupOf from lib/ops/programindex.js).
//
// What goes where:
// - a program (sessions sharing a series) or anything lasting more than a day: a bar from its first day to its last
// - sessions on their own day that repeat under one name (Meditation Mondays, the weekend workshops, the lectures): one row of dots
// - a one-off on a single day: a diamond with its name
// Every name sits inside its bar when it fits and beside it when it doesn't, and rows are packed so a name never runs
// into the next bar: that was the trouble with the first Ads timeline ("Wisdom Schoo").

export const YEAR_LANES = [
  ['sadhana', 'Sādhana School'], ['sahridaya', 'Sahṛdaya Upāya'], ['wisdom', 'Wisdom School'], ['meditation', 'Meditation Pass'],
  ['lrl', 'Living Room Lectures'], ['special', 'Special Events'], ['other', 'Other'],
];
// The plot's drawn width in pixels (the page scrolls sideways below it) and the rough width of one character of the 12px label
export const PLOT_PX = 520;
const CH_PX = 6.7, PAD_PX = 14, GAP_PX = 8;

const ms = d => Date.parse(`${d}T00:00:00Z`);
const iso = t => new Date(t).toISOString().slice(0, 10);
const DAY = 864e5;
const short = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
export const span = (a, b) => (a === b ? short(a) : `${short(a)} – ${short(b)}`);

// The window: the first of this month to the last day of the month eleven months on
export function yearRange(today) {
  const [y, m] = today.split('-').map(Number);
  const end = new Date(Date.UTC(y, m - 1 + 12, 0));
  return [`${y}-${String(m).padStart(2, '0')}-01`, iso(end.getTime())];
}

// Sessions of a recurring track share one row of dots, whatever each one's own title (Jake, 15 Dec 2026: the monthly
// lectures each have a title, so as one-offs they filled ten lines). Each dot keeps its own title for the tooltip.
const TRACK_ROW = { WSML: 'Monthly lecture', WSQ: 'Quarterly seminar', LRL: 'Living Room Lecture', SSWW: 'Weekend workshop', MM: 'Meditation Mondays' };
// The name a repeating session goes under: "Meditation Monday: Stillness" → "Meditation Monday"
const baseOf = t => String(t || '').split(/[:–—|]/)[0].replace(/\s*\(\d+ sessions?\)\s*$/, '').trim();

// rows: Programs' rows, each with { key, title, date, end_date, program, events, group }; href(row) → the program's page
export function yearTimeline(rows, today, { href = () => '', from: f0, to: t0 } = {}) {
  const [from, to] = f0 && t0 ? [f0, t0] : yearRange(today);
  const a = ms(from), b = ms(to) + DAY, len = b - a;
  const pct = d => Math.max(0, Math.min(100, ((ms(d) - a) / len) * 100));
  const pctEnd = d => Math.max(0, Math.min(100, ((ms(d) + DAY - a) / len) * 100));
  const px = p => (p / 100) * PLOT_PX, pp = x => (x / PLOT_PX) * 100;
  const inRange = (s, e) => e >= from && s <= to;

  const items = [];
  const singles = new Map(); // lane|base → { lane, name, dates: [{date, title, href}] }
  for (const r of rows) {
    if (r.campaign) continue;
    const lane = YEAR_LANES.some(([k]) => k === r.group) ? r.group : 'other';
    const start = r.date, end = r.end_date || r.date;
    if (!start || !inRange(start, end)) continue;
    // A program, or one event lasting several days (a retreat), is a bar; a month of weekly sessions is its sessions
    const evs = r.events || [];
    if (r.program || (end > start && evs.length <= 1)) {
      const n = r.allSessions || (r.events || []).length || 1;
      items.push({ kind: 'bar', lane, key: r.key, name: r.title, start, end, href: href(r), sessions: n, running: start <= today && end >= today, past: end < today });
    } else {
      for (const ev of evs.length ? evs : [{ date: start, title: r.title }]) {
        if (!inRange(ev.date, ev.date)) continue;
        const track = String(ev.track || r.track || '').toUpperCase();
        const base = TRACK_ROW[track] || baseOf(ev.title || r.title) || r.title;
        const k = `${lane}|${base}`;
        if (!singles.has(k)) singles.set(k, { lane, name: base, dates: [] });
        singles.get(k).dates.push({ date: ev.date, title: ev.title || r.title, href: href(r) });
      }
    }
  }
  // Three or more under one name make a row of dots; fewer are one-offs, each with its own name
  for (const s of singles.values()) {
    const dates = [...new Map(s.dates.map(d => [d.date, d])).values()].sort((x, y) => x.date.localeCompare(y.date));
    if (dates.length >= 3) items.push({ kind: 'dots', lane: s.lane, key: `dots-${s.lane}-${s.name}`, name: s.name, start: dates[0].date, end: dates[dates.length - 1].date, dates });
    else for (const d of dates) items.push({ kind: 'one', lane: s.lane, key: `one-${d.date}-${d.title}`, name: d.title, start: d.date, end: d.date, href: d.href, past: d.date < today });
  }

  // Where each item and its name sit, in percent, and what stretch of the row they take up (so nothing overlaps)
  const placed = items.map(it => {
    const l = pct(it.start), r = Math.max(pctEnd(it.end), l + pp(it.kind === 'bar' ? 6 : 10));
    const when = span(it.start, it.end);
    const textPx = (it.name.length + (it.kind === 'dots' ? 0 : when.length + 3)) * CH_PX;
    if (it.kind === 'dots') {
      // The name sits on the row just above its first dot, so the dots can run the whole year
      const lab = Math.min(l, 100 - pp(textPx));
      return { ...it, left: l, width: r - l, labelLeft: lab, inside: false, when, occ: [Math.min(l, lab), Math.max(r, lab + pp(textPx))],
        dots: it.dates.map(d => ({ ...d, left: (pct(d.date) + pctEnd(d.date)) / 2 })) };
    }
    const w = r - l;
    if (it.kind === 'bar' && px(w) >= textPx + PAD_PX) return { ...it, left: l, width: w, inside: true, when, occ: [l, r] };
    // Inside without its dates (they are in the tooltip and on the program's page) rather than outside
    if (it.kind === 'bar' && px(w) >= it.name.length * CH_PX + PAD_PX) return { ...it, left: l, width: w, inside: true, noDates: true, when, occ: [l, r] };
    // A bar too short for its name: the name starts inside the bar and runs on past its end, as long as it stays inside the year
    const nameEnd = l + pp(textPx + PAD_PX);
    if (it.kind === 'bar' && nameEnd <= 100) return { ...it, left: l, width: w, inside: false, side: 'over', labelLeft: l + pp(PAD_PX / 2 + 3), when, occ: [l, Math.max(r, nameEnd)] };
    // Beside it: to the right if there is room before the edge, otherwise to the left
    const after = r + pp(GAP_PX), room = 100 - after;
    if (px(room) >= textPx) return { ...it, left: l, width: w, inside: false, side: 'right', labelLeft: after, when, occ: [l, after + pp(textPx)] };
    const lab = Math.max(0, l - pp(GAP_PX + textPx));
    return { ...it, left: l, width: w, inside: false, side: 'left', labelLeft: lab, when, occ: [lab, r] };
  });

  const lanes = YEAR_LANES.map(([key, name]) => {
    // Dots first (each needs its row), then bars and one-offs by start, each on the first row where it fits
    const mine = placed.filter(p => p.lane === key).sort((x, y) => (x.kind === 'dots') === (y.kind === 'dots') ? x.start.localeCompare(y.start) || y.end.localeCompare(x.end) : x.kind === 'dots' ? -1 : 1);
    const lines = [];
    for (const p of mine) {
      let i = lines.findIndex(segs => segs.every(([s, e]) => p.occ[0] >= e + 0.3 || p.occ[1] <= s - 0.3));
      if (i < 0) { i = lines.length; lines.push([]); }
      lines[i].push(p.occ); p.line = i;
    }
    return { key, name, lines: lines.length, items: mine };
  }).filter(l => l.items.length);

  // How many programs are on in each week: a program counts for every week it spans, a repeating session for the weeks it meets
  const weeks = [];
  for (let t = a; t < b; t += 7 * DAY) {
    const ws = iso(t), we = iso(Math.min(t + 6 * DAY, b - DAY));
    const on = placed.filter(p => p.kind === 'dots' ? p.dates.some(d => d.date >= ws && d.date <= we) : p.start <= we && p.end >= ws);
    weeks.push({ start: ws, end: we, left: pct(ws), width: pctEnd(we) - pct(ws), count: on.length, names: on.map(p => p.name) });
  }

  const months = [];
  let [y, m] = from.split('-').map(Number);
  for (;;) {
    const s = `${y}-${String(m).padStart(2, '0')}-01`; if (s > to) break;
    const next = new Date(Date.UTC(y, m, 1)).getTime();
    months.push({ start: s, left: pct(s), width: pct(iso(Math.min(next, b))) - pct(s) || 100 - pct(s), name: new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }), year: m === 1 || s === from ? y : null });
    if (++m > 12) { m = 1; y++; }
  }
  return { from, to, today: today >= from && today <= to ? pct(today) : null, months, weeks, busiest: Math.max(1, ...weeks.map(w => w.count)), lanes };
}
