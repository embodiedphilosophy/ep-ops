// Program Design's front page as a short list: programs made of parts stay as they are; standalone programs of one kind (Special Events, Living Room
// Lectures, or a category you added) fold into one row for that kind; single events with no program fold into one row of their own. Each folded row
// opens to show what is inside. Pure: nothing is written, nothing changes on the schedule.
import { rollup, keyOf } from './parts';

export const SINGLES = 'Single events, not part of a program';

// rows: the front page's top-level rows (key, series, group, title, parts, container, tentative, stages, next, launch, date). label: category id → its name.
export function groupRows({ rows, label }) {
  const keep = [], by = new Map(), order = [];
  const taken = new Set(rows.filter(r => r.container || (r.parts || []).length).map(r => keyOf(r.title)));
  const put = (id, title, r) => { if (!by.has(id)) { by.set(id, { id, title, rows: [] }); order.push(id); } by.get(id).rows.push(r); };
  for (const r of rows) {
    if (r.container || (r.parts || []).length || r.tentative) { keep.push(r); continue; }
    const g = r.group && r.group !== 'other' && r.group !== 'all' ? label(r.group) : '';
    if (g && !taken.has(keyOf(g))) put(`cat-${r.group}`, g, r);
    else if (!r.series && !g) put('singles', SINGLES, r);
    else keep.push(r);
  }
  const nodes = order.map(id => {
    const { title, rows: m } = by.get(id), dates = m.map(x => x.date).filter(Boolean).sort(), launches = m.map(x => x.launch).filter(Boolean).sort();
    return { key: `group:${id}`, isGroup: true, container: true, series: '', title, href: '', parts: m, sub: `${m.length} ${id === 'singles' ? `event${m.length === 1 ? '' : 's'}` : `program${m.length === 1 ? '' : 's'}`}`,
      shape: '', by: '', stages: rollup(m.map(x => x.stages)), next: m.find(x => x.next)?.next || '', launch: launches[0] || '', date: dates[0] || '' };
  });
  return [...keep, ...nodes];
}
