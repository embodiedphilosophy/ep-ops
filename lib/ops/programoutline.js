// Programs › Sādhana School / Wisdom School / Special Events as an outline (Jake, 9 Dec 2026): the program's own shape, each
// item unfolding to edit it in place (app/ops/programs/Outline.js). Pure: the Programs page passes its rows in.
//   Sādhana School  → the seasons (each a series: Fall, Winter, Spring, Summer), then the weekend workshops (their own section,
//                     app/ops/programs/Weekends.js), then anything else
//   Wisdom School   → by year (the year's project: 2026 The Pilgrimage Project, 2027 The Attention Project), then monthly
//                     lectures (WSML), quarterly workshops (WSQ), learning pathways (a multi-session course) and anything else
//   Special Events  → one-off events and sādhanas (track EVENT, or Part of = Special Events), by year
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
export function outlineOf(chip, rows) {
  const list = [...rows].sort(byDate);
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
  if (chip === 'special') {
    list.splice(0, list.length, ...list.filter(r => !isWeekend(r))); // a one-off Open Session or Practicum is Sādhana School's
    const years = [...new Set(list.map(r => String(r.date || '').slice(0, 4)).filter(Boolean))];
    return { sections: years.map(y => ({ id: `se-${y}`, title: `Special events ${y}`, sub: 'Meditation Resolution, Navarātri, one-off sādhanas and the like', groups: [{ title: '', items: list.filter(r => String(r.date || '').slice(0, 4) === y) }] })) };
  }
  return null;
}
