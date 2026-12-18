// Where each program lives on Program Design's front page (Jacob, 18 Dec 2026): a program made of parts (Meditation Pass, Sahṛdaya Upāya, a
// Sādhana School year, a Wisdom School year) holds the programs that belong to it, so nothing it runs stands on its own beside it.
//   Meditation Pass       every weekly Meditation Monday (one row per Monday; there are no monthly programs)
//   Sahṛdaya Upāya        the weekend immersions: the Saturday Open Session and the Sunday Practicum (the landing page's "eight immersions").
//                         The one-to-ones are not put here.
//   Sādhana School year   the seasons and anything else filed as Sādhana School, by date (Sādhana School 2026-2027 runs Sept 2026 to Aug 2027)
//   Wisdom School year    anything filed as Wisdom School in that calendar year
// Only where things are shown changes: no session, date, teacher, email or Circle event moves. Pure helpers.
import { rollup } from './parts';

const ONE_TO_ONE = /one[\s-]*(to|on)[\s-]*one|1\s*[:-]\s*1/i;
const WEEKEND = /practicum|open session/i;

// The programs that can hold others: [{ key, kind, from, to }] from the front page's container rows ({ key, title })
export function homesOf(containers = []) {
  const out = [];
  for (const c of containers) {
    const t = String(c.title || '').trim();
    if (/^meditation pass$/i.test(t)) out.push({ key: c.key, kind: 'meditation' });
    else if (/sah[ṛr]daya\s+up[āa]ya/i.test(t)) out.push({ key: c.key, kind: 'sahridaya' });
    else if (/s[āa]dhana\s+school/i.test(t)) {
      const m = t.match(/(20\d{2})\s*[-–]\s*(20\d{2})/);
      if (m) out.push({ key: c.key, kind: 'sadhana', from: `${m[1]}-09-01`, to: `${m[2]}-08-31` });
    } else if (/wisdom\s+school/i.test(t)) {
      const m = t.match(/(20\d{2})/);
      if (m) out.push({ key: c.key, kind: 'wisdom', from: `${m[1]}-01-01`, to: `${m[1]}-12-31` });
    }
  }
  return out;
}

// The key of the program a row belongs to, or '' when it stands on its own.
// row: { track, group (its category), title, series, date }
export function homeFor(row, homes) {
  const of = kind => homes.filter(h => h.kind === kind);
  const dated = kind => of(kind).find(h => row.date && row.date >= h.from && row.date <= h.to)?.key || '';
  const text = `${row.title || ''} ${row.series || ''}`;
  if (String(row.track || '').toUpperCase() === 'MM' || row.group === 'meditation') return of('meditation')[0]?.key || '';
  if (ONE_TO_ONE.test(text)) return '';
  if (WEEKEND.test(text) || row.group === 'sahridaya') return of('sahridaya')[0]?.key || '';
  if (row.group === 'sadhana') return dated('sadhana');
  if (row.group === 'wisdom') return dated('wisdom');
  return '';
}

// rows: the front page's top-level rows (containers carry container: true, parts and moments). Each row with a home is moved inside it, and the
// home's progress, next thing and dates are worked out again from everything it now holds.
export function foldIntoHomes(rows) {
  const homes = homesOf(rows.filter(r => r.container && !r.isGroup && r.key));
  if (!homes.length) return rows;
  const into = new Map(), top = [];
  for (const r of rows) {
    const h = r.container || r.tentative ? '' : homeFor(r, homes);
    if (h && h !== r.key) into.set(h, [...(into.get(h) || []), r]); else top.push(r);
  }
  return top.map(r => {
    const add = into.get(r.key);
    if (!add) return r;
    const parts = [...(r.parts || []), ...add].sort((a, b) => String(a.date || '9').localeCompare(String(b.date || '9')));
    const all = [...parts, ...(r.moments || [])];
    const dates = all.map(x => x.date).filter(Boolean).sort(), launches = all.map(x => x.launch).filter(Boolean).sort();
    return { ...r, parts, stages: rollup(all.map(x => x.stages || [])), next: all.find(x => x.next)?.next || r.next || '',
      date: r.date || dates[0] || '', launch: r.launch || launches[0] || '' };
  });
}

// The weekly track that belongs to the Meditation Pass, so its page can list every Monday
export const isPassTitle = t => /^meditation pass$/i.test(String(t || '').trim());
