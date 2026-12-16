'use client';
import { useState } from 'react';
import { stageWords } from '@/lib/ops/programstages';
import { kindLabel } from '@/lib/ops/moments';

const dayShort = d => (/^\d{4}-\d{2}-\d{2}$/.test(d || '') ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : d || '—');
const PLANNED = { house: ['In house', ''], hybrid: ['Hybrid', 'soon'], teacher: ['Teacher', 'soon'] };
const kids = r => [...(r.parts || []), ...(r.moments || [])];

function Row({ r, part, depth = part ? 1 : 0, open, toggle }) {
  const n = kids(r).length;
  return (
    <tr className={part ? 'ph-part' : undefined} style={depth > 1 ? { '--ph-depth': depth - 1 } : undefined}>
      <td>{part && <span className="ph-in" aria-hidden="true">↳ </span>}{n > 0 && <button type="button" className="ph-tog" aria-expanded={open} aria-label={`${open ? 'Hide' : 'Show'} what is inside ${r.title}`} onClick={toggle}>{open ? '▾' : '▸'}</button>}
        {r.isGroup ? <b className="ph-grp">{r.title}</b> : <a href={r.href}>{r.title}{r.tentative && <span className="ph-tent"> (tentative)</span>}</a>}
        {r.kind && <span className="ph-tag">{r.kindText || kindLabel(r.kind)}</span>}{r.container && !r.isGroup && <span className="ph-tag">Program · {r.parts.length} part{r.parts.length === 1 ? '' : 's'}{(r.moments || []).length > 0 && ` · ${r.moments.length} event${r.moments.length === 1 ? '' : 's'}`}</span>}<br />
        <span className="ph-sub">{r.note ? `${r.note} · ` : ''}{r.isGroup ? r.sub : r.container ? 'Holds its parts; no sessions of its own' : r.sub}</span></td>
      <td>{r.shape}</td>
      <td><span className="st" role="img" aria-label={stageWords(r.stages)}>{r.stages.map((s, i) => <i key={i} className={s} />)}</span></td>
      <td>{r.next}</td>
      <td>{r.by ? <span className={`ph-chip ${PLANNED[r.by][1]}`}>{PLANNED[r.by][0]}</span> : <span className="ph-sub">—</span>}</td>
      <td>{dayShort(r.launch)}</td>
    </tr>);
}

// Program Design's list as a tree: programs, the groups and parts inside them, and their events, each folded away until opened
const allKeys = (rows, path = '') => rows.flatMap(r => { const k = `${path}/${r.key}`; return kids(r).length ? [k, ...allKeys(kids(r), k)] : []; });
export default function HomeTable({ rows, openAll = false }) {
  const every = allKeys(rows);
  const [open, setOpen] = useState(() => new Set(openAll ? every : []));
  const flip = k => setOpen(o => { const n = new Set(o); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const branch = (r, path, depth) => {
    const k = `${path}/${r.key}`, isOpen = open.has(k);
    return [<Row key={k} r={r} part={depth > 0} depth={depth} open={isOpen} toggle={() => flip(k)} />, ...(isOpen ? kids(r).flatMap(c => branch(c, k, depth + 1)) : [])];
  };
  return (
    <>
      {every.length > 0 && <div className="ph-fold"><button type="button" className="ph-sbtn" onClick={() => setOpen(open.size ? new Set() : new Set(every))}>{open.size ? 'Fold everything away' : 'Open everything'}</button></div>}
      <table>
        <thead><tr><th>Program</th><th>Shape</th><th>Progress through the 8 stages</th><th>Next thing it needs</th><th>Planned by</th><th>Launch</th></tr></thead>
        <tbody>{rows.flatMap(r => branch(r, '', 0))}</tbody>
      </table>
    </>);
}
