// Programs › Sādhana School / Wisdom School / Special Events as an outline (Jake, 9 Dec 2026): the program's own shape, each
// item unfolding to edit it in place (app/ops/programs/Outline.js). Pure: the Programs page passes its rows in.
//   Sādhana School  → the seasons (each a series: Fall, Winter, Spring, Summer), then the weekend workshops (their own section,
//                     app/ops/programs/Weekends.js), then anything else
//   Wisdom School   → by year (the year's project: 2026 The Pilgrimage Project, 2027 The Attention Project), then monthly
//                     lectures (WSML), quarterly workshops (WSQ), learning pathways (a multi-session course) and anything else
//   Special Events  → one-off events and sādhanas (track EVENT, or Part of = Special Events), by year
//   All             → every program by the month it starts, soonest first (the Living Room Lectures and the Wisdom School monthly
//                     lectures each one card, placed by its next lecture); or (bySession) every session by the month and day
//   Enrollment opens → folded into the Sādhana School season it opens (every view but By session)
//   Meditation Pass → by year, then one item per month holding that month's Mondays (whatever series each belongs to)
import { isWeekend } from './programindex';

// The Wisdom School year's project (shown as "2027 · The Attention Project"); a year not here shows as "Wisdom School 2028"
export const WS_YEARS = { 2026: 'The Pilgrimage Project', 2027: 'The Attention Project' };
const seasonOf = d => { const m = Number(String(d).slice(5, 7)); return m >= 9 ? 'Fall' : m <= 3 ? 'Winter' : m <= 6 ? 'Spring' : 'Summer'; };
// The Sādhana School year runs Fall to Summer: Fall 2026 to Summer 2027 is "2026–27"
const ssYear = d => { const y = Number(String(d).slice(0, 4)), m = Number(String(d).slice(5, 7)); return m >= 9 ? `${y}–${String(y + 1).slice(2)}` : `${y - 1}–${String(y).slice(2)}`; };
const byDate = (a, b) => String(a.date || '9999').localeCompare(String(b.date || '9999'));

export function wsKind(r) {
  const t = `${r.title || ''} ${r.parent || ''}`, tr = String(r.track || '').toUpperCase();
  if (tr === 'WSML' || /monthly lecture/i.test(t)) return 'monthly';
  if (tr === 'WSQ' || /quarterly|weekend seminar/i.test(t)) return 'quarterly';
  if (/pathway/i.test(t) || (r.program && (r.allSessions || r.events?.length || 0) > 1)) return 'pathway';
  return 'other';
}

// rows: the Programs page's rows for this chip → { sections: [{ id, title, sub, weekends?, groups: [{ title, sub, items }] }] }
// The weekend workshops among rows → one item per weekend: { weekend, key, title, date, events } (the Sunday joins the Saturday before it)
const satOf = d => { const t = new Date(`${d}T12:00:00Z`); if (t.getUTCDay() === 0) t.setUTCDate(t.getUTCDate() - 1); return t.toISOString().slice(0, 10); };
export const workshopTitle = e => String(e.module_title || '').trim() || String(e.title || e.internal_title || '').split(/\s[·:—]\s|:\s/).pop().replace(/^(Open Session|Practicum)\s*\d*\s*/i, '').trim();
export function weekendRows(rows) {
  const seen = new Set(), by = new Map();
  for (const r of rows.filter(x => x.program && isWeekend(x))) for (const e of r.events || []) {
    if (!e.sched_id || !e.date || seen.has(e.sched_id) || /cancel/i.test(e.status || '')) continue;
    seen.add(e.sched_id); const k = satOf(e.date);
    if (!by.has(k)) by.set(k, []); by.get(k).push(e);
  }
  return [...by].map(([sat, evs]) => {
    evs.sort((a, b) => a.date.localeCompare(b.date));
    const t = evs.map(workshopTitle).find(Boolean) || 'Weekend workshop';
    return { weekend: true, key: `wk-${sat}`, title: `${t} (SS Workshop)`, date: sat, events: evs };
  });
}
const mins = t => { const m = String(t || '').match(/(\d{1,2})(?::(\d\d))?\s*(am|pm)/i); return m ? (Number(m[1]) % 12 + (/pm/i.test(m[3]) ? 12 : 0)) * 60 + Number(m[2] || 0) : 9999; };
const monthName = ym => new Date(`${ym}-15T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

// "Enrollment opens — Winter 2027" isn't a program of its own (Jake, 10 Dec 2026): it belongs to the Sādhana School season it opens,
// the next season starting within two months of it, and is shown inside that season's card. One with no season near it stays.
export const isEnrollment = r => !r.program && /enrol?l?ment opens/i.test(String(r.title || ''));
const isSeason = r => r.program && r.date && !isWeekend(r) && ((r.groups || [r.group]).includes('sadhana') || String(r.track || '').toUpperCase() === 'SS');
const daysBetween = (a, b) => (Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5;
export function foldEnrollment(list) {
  const seasons = list.filter(isSeason).sort(byDate), into = new Map();
  const rest = list.filter(r => {
    if (!isEnrollment(r) || !r.date) return true;
    const s = seasons.find(x => x.date >= r.date && daysBetween(r.date, x.date) <= 60);
    if (!s) return true;
    into.set(s.key, [...(into.get(s.key) || []), r]); return false;
  });
  return rest.map(r => into.has(r.key) ? { ...r, enrollment: into.get(r.key) } : r);
}
// All › By program (Jake, 10 Dec 2026): the Living Room Lectures are one card, and so are the Wisdom School monthly lectures, each
// lecture unfolding inside it; the card sits where its next lecture falls, so the order keeps itself up to date.
const COLLECTIONS = [
  ['lrl', 'Living Room Lectures', r => !r.program && (r.group === 'lrl' || String(r.track || '').toUpperCase() === 'LRL')],
  ['wsml', 'Wisdom School Monthly Lectures', r => !r.program && r.group !== 'lrl' && wsKind(r) === 'monthly'],
];
export function collect(list, today = '') {
  let rest = list; const cards = [];
  for (const [id, title, test] of COLLECTIONS) {
    const mine = rest.filter(r => r.date && test(r)).sort(byDate);
    if (mine.length < 2) continue;
    rest = rest.filter(r => !mine.includes(r));
    const next = mine.find(r => (r.end_date || r.date) >= today) || mine[mine.length - 1];
    cards.push({ collection: id, key: `col-${id}`, title, date: next.date, rows: mine });
  }
  return [...rest, ...cards];
}

export function outlineOf(chip, rows, { bySession = false, today = '' } = {}) {
  const list = bySession ? [...rows].sort(byDate) : foldEnrollment([...rows]).sort(byDate);
  // Sessions: whichever programs are showing, every session by the month and day
  if (bySession) {
    const seen = new Set(), evs = [];
    for (const r of list) for (const e of r.events || []) {
      if (!e.sched_id || !e.date || seen.has(e.sched_id) || /cancel/i.test(e.status || '')) continue;
      // a multi-day row standing for a program that has its own sessions (Meditation Resolution) isn't a session of its own
      if (e.end_date && e.end_date !== e.date && (r.events || []).filter(x => x.sched_id).length > 1) continue;
      seen.add(e.sched_id); evs.push({ ev: e, row: r });
    }
    evs.sort((a, b) => a.ev.date.localeCompare(b.ev.date) || mins(a.ev.time) - mins(b.ev.time));
    const months = [...new Set(evs.map(x => x.ev.date.slice(0, 7)))];
    return { sections: months.map(m => { const its = evs.filter(x => x.ev.date.startsWith(m)); return { id: `all-${m}`, title: monthName(m), sub: `${its.length} session${its.length === 1 ? '' : 's'}`, groups: [{ title: '', items: its }] }; }) };
  }
  if (chip === 'all') {
    // A weekend workshop is one row: its Saturday Open Session and Sunday Practicum together, named by its title (Jake, 9 Dec 2026:
    // "Tasting the Real (SS Workshop)", not two rows called Open Session and Practicum running all year)
    const rest = collect(list.filter(r => !(r.program && isWeekend(r))), today);
    const dated = [...rest.filter(r => r.date), ...weekendRows(list)].sort(byDate), months = [...new Set(dated.map(r => r.date.slice(0, 7)))];
    return { sections: [
      ...months.map(m => { const its = dated.filter(r => r.date.startsWith(m)); return { id: `all-${m}`, title: monthName(m), sub: `${its.length} starting`, groups: [{ title: '', items: its }] }; }),
      ...(list.some(r => !r.date) ? [{ id: 'all-undated', title: 'No dates yet', sub: '', groups: [{ title: '', items: list.filter(r => !r.date) }] }] : []),
    ] };
  }
  if (chip === 'sadhana') {
    const seasons = list.filter(r => r.program && r.date && !isWeekend(r)), weekend = list.filter(isWeekend), rest = list.filter(r => !r.program && !isWeekend(r));
    const years = [...new Set(seasons.map(r => ssYear(r.date)))];
    return { sections: [
      ...years.map(y => ({ id: `ss-${y}`, title: `Sādhana School ${y}`, sub: 'The seasons, one by one', groups: [{ title: 'Seasons', items: seasons.filter(r => ssYear(r.date) === y).map(r => ({ ...r, label: `${seasonOf(r.date)} ${r.date.slice(0, 4)}` })) }] })),
      ...(weekend.length ? [{ id: 'ss-weekends', title: 'Weekend workshops', sub: 'The Saturday Open Sessions and the Sunday Practicums', weekends: [...new Set(weekend.filter(r => r.program).map(r => r.program))], groups: [] }] : []),
      ...(rest.length ? [{ id: 'ss-other', title: 'Also in Sādhana School', sub: 'Orientations and single sessions', groups: [{ title: '', items: rest }] }] : []),
    ] };
  }
  if (chip === 'wisdom') {
    const years = [...new Set(list.map(r => String(r.date || '').slice(0, 4)).filter(Boolean))];
    const KIND = [['monthly', 'Monthly lectures', 'Twelve a year'], ['quarterly', 'Quarterly workshops', 'Four a year'], ['pathway', 'Learning pathways', 'Four-module courses'], ['other', 'Also in Wisdom School', '']];
    return { sections: years.map(y => {
      const mine = list.filter(r => String(r.date || '').slice(0, 4) === y);
      return { id: `ws-${y}`, title: WS_YEARS[y] ? `${y} · ${WS_YEARS[y]}` : `Wisdom School ${y}`, sub: `${mine.length} coming`,
        groups: KIND.map(([k, title, sub]) => ({ title, sub, items: mine.filter(r => wsKind(r) === k) })).filter(g => g.items.length) };
    }) };
  }
  if (chip === 'meditation') {
    const seen = new Set(), evs = [];
    for (const r of list) for (const e of r.events || []) if (e.sched_id && !seen.has(e.sched_id) && !/cancel/i.test(e.status || '')) { seen.add(e.sched_id); evs.push(e); }
    evs.sort((a, b) => a.date.localeCompare(b.date));
    const months = [...new Set(evs.map(e => e.date.slice(0, 7)))];
    const years = [...new Set(months.map(m => m.slice(0, 4)))];
    return { sections: years.map(y => ({ id: `mp-${y}`, title: `Meditation Pass ${y}`, sub: 'Meditation Mondays, a month at a time',
      groups: [{ title: '', items: months.filter(m => m.startsWith(y)).map(m => ({ month: m, key: `mm-${m}`, title: monthName(m), date: `${m}-01`, events: evs.filter(e => e.date.startsWith(m)) })) }] })) };
  }
  if (chip === 'lrl') {
    // Living Room Lectures (Jake, 9 Dec 2026): a year at a time, each lecture on its own line named by its month, editable in place
    const years = [...new Set(list.map(r => String(r.date || '').slice(0, 4)).filter(Boolean))];
    const month = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' });
    return { sections: [
      ...years.map(y => { const its = list.filter(r => String(r.date || '').slice(0, 4) === y); return { id: `lrl-${y}`, title: `Living Room Lectures ${y}`, sub: `${its.length} lecture${its.length === 1 ? '' : 's'}, one a month`, groups: [{ title: '', items: its.map(r => ({ ...r, label: month(r.date) })) }] }; }),
      ...(list.some(r => !r.date) ? [{ id: 'lrl-undated', title: 'No dates yet', sub: '', groups: [{ title: '', items: list.filter(r => !r.date) }] }] : []),
    ] };
  }
  if (chip === 'special') {
    list.splice(0, list.length, ...list.filter(r => !isWeekend(r))); // a one-off Open Session or Practicum is Sādhana School's
    const years = [...new Set(list.map(r => String(r.date || '').slice(0, 4)).filter(Boolean))];
    return { sections: years.map(y => ({ id: `se-${y}`, title: `Special events ${y}`, sub: 'Meditation Resolution, Navarātri, one-off sādhanas and the like', groups: [{ title: '', items: list.filter(r => String(r.date || '').slice(0, 4) === y) }] })) };
  }
  return null;
}
