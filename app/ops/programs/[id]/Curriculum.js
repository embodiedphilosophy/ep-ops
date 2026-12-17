'use client';
import { useState } from 'react';
import { BASE_TYPES, genreOf, summaryOf, typeLabel } from '@/lib/ops/curriculum';
import { GENRES } from '@/lib/ops/foundation';

const PRESETS = [['One lecture', [{ type: 'lecture', count: 1 }]], ['One workshop', [{ type: 'workshop', count: 1 }]], ['One course', [{ type: 'course', count: 1, modules: 8 }]],
  ['A lecture series', [{ type: 'lecture', count: 12 }]]];
const NEW = '__new';
const Step = ({ v, set, min = 1, label }) => (
  <span className="cu-step"><button type="button" aria-label={`One fewer ${label}`} onClick={() => set(Math.max(min, v - 1))}>−</button><b>{v}</b><button type="button" aria-label={`One more ${label}`} onClick={() => set(Math.min(99, v + 1))}>+</button></span>);

// Step 2 · Curriculum (was Structure and Parts): what the program is made of. Saved on the program's entry as it is changed. It plans only: nothing is made on the schedule.
export default function Curriculum({ series, start, custom, startUpdated, editable, themes = [] }) {
  const [items, setItems] = useState(start), [types, setTypes] = useState(custom), [upd, setUpd] = useState(startUpdated), [msg, setMsg] = useState(''), [naming, setNaming] = useState(''), [name, setName] = useState('');
  const save = async next => {
    setItems(next); setMsg('');
    if (!editable) return;
    const res = await fetch('/api/ops/program', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'foundation', series, changes: { curriculum: next }, before: upd }) }).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    if (!res?.ok) return setMsg(j?.error || 'Couldn’t save. Try again.');
    setUpd(j.updated_at); setMsg('Saved');
  };
  const patch = (id, p) => save(items.map(c => (c.id === id ? { ...c, ...p } : c)));
  const add = (c = { type: 'lecture', count: 1 }) => save([...items, { id: `c${Date.now().toString(36)}${items.length}`, label: '', modules: 0, note: '', ...c }]);
  const pick = (c, v) => {
    if (v === NEW) { setNaming(c.id); setName(''); return; }
    patch(c.id, { type: v, label: types.find(t => t[0] === v)?.[1] || '', modules: v === 'course' ? c.modules || 8 : 0 });
  };
  const makeType = c => {
    const label = name.trim(); if (!label) return setNaming('');
    const id = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (!types.some(t => t[0] === id)) setTypes([...types, [id, label]]);
    setNaming(''); patch(c.id, { type: id, label, modules: 0 });
  };
  const genre = (GENRES.find(g => g[0] === genreOf(items))?.[1]) || '';
  return (
    <section className="pf-panel cu">
      <div className="cu-hd"><h2>Curriculum</h2><span className="pf-sub">What this program is made of, from one lecture to a year of different kinds of session</span></div>
      {items.length === 0 && editable && <div className="cu-start"><span>Start from</span>{PRESETS.map(([t, list]) => <button key={t} type="button" className="pk-btn" onClick={() => save(list.map((c, i) => ({ id: `c${Date.now().toString(36)}${i}`, label: '', modules: 0, note: '', ...c })))}>{t}</button>)}</div>}
      {items.length === 0 && !editable && <p className="pk-none">Nothing planned yet.</p>}
      <ul className="cu-rows">
        {items.map(c => (
          <li key={c.id} className="cu-row">
            <Step v={c.count} set={n => editable && patch(c.id, { count: n })} label={typeLabel(c.type, types, c.label).toLowerCase()} />
            {naming === c.id
              ? <span className="cu-new"><input className="pf-in" autoFocus aria-label="Name of the new type" placeholder="Name the new type, such as Retreat" value={name} onChange={e => setName(e.target.value)} onKeyDown={e => e.key === 'Enter' && makeType(c)} />
                <button type="button" className="pk-btn" onClick={() => makeType(c)}>Add type</button></span>
              : <select className="pf-in" aria-label="Kind of session" value={c.type} disabled={!editable} onChange={e => pick(c, e.target.value)}>
                {BASE_TYPES.map(t => <option key={t[0]} value={t[0]}>{t[1]}</option>)}
                {types.map(t => <option key={t[0]} value={t[0]}>{t[1]}</option>)}
                {!BASE_TYPES.some(t => t[0] === c.type) && !types.some(t => t[0] === c.type) && <option value={c.type}>{c.label || c.type}</option>}
                {editable && <option value={NEW}>+ New type…</option>}</select>}
            {c.type === 'course' && <span className="cu-mods">with <Step v={c.modules || 8} set={n => editable && patch(c.id, { modules: n })} label="module" /> modules each</span>}
            <input className="pf-in cu-note" aria-label="A note on this line" placeholder="A note, such as “first Tuesday, 6pm ET”" defaultValue={c.note} disabled={!editable} onBlur={e => e.target.value !== c.note && patch(c.id, { note: e.target.value })} />
            {editable && <button type="button" className="pk-x" onClick={() => save(items.filter(x => x.id !== c.id))}>Remove</button>}
          </li>))}
      </ul>
      {themes.length > 0 && <div><span className="pf-lbl">Themes of the year</span><ol className="cu-themes">{themes.map(t => <li key={t.title}><b>{t.title}</b>{t.question && <span> · {t.question}</span>}</li>)}</ol></div>}
      {editable && items.length > 0 && <button type="button" className="pf-add" onClick={() => add()}>+ Add another kind of session</button>}
      {items.length > 0 && <p className="cu-sum"><b>{summaryOf(items, types)}</b>{genre && <span> · counts as a {genre.toLowerCase()}</span>}</p>}
      <p className="pf-help">This plans the program. It doesn’t add anything to the schedule or the website; the real dates and sessions are made below, the way they always have been.</p>
      <div className="pf-saved" role="status" aria-live="polite">{msg}</div>
    </section>);
}
