'use client';
import { useState } from 'react';
import { genreOf, kindsFor, summaryOf, typeLabel, typeOne, NEW_MODULES, MAX_MODULES } from '@/lib/ops/curriculum';
import { GENRES } from '@/lib/ops/foundation';

const NEW = '__new';
const uid = p => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const blank = type => ({ id: uid('c'), type, label: '', title: '', description: '', modules: type === 'course' ? Array.from({ length: NEW_MODULES }, (_, i) => ({ id: `m${i + 1}`, title: '' })) : [] });

// Step 2 · Curriculum: what the program is made of, one row per thing, under a heading for each kind. A course (a Learning Pathway in Wisdom
// School) is one row with its modules under it. Saved on the program's entry as it is changed. It plans only: nothing is made on the schedule.
export default function Curriculum({ series, start, custom, startUpdated, editable, wisdom = false, pass = null, old = false }) {
  const [items, setItems] = useState(start), [types, setTypes] = useState(custom), [upd, setUpd] = useState(startUpdated), [msg, setMsg] = useState(''),
    [pending, setPending] = useState(old), [naming, setNaming] = useState(''), [name, setName] = useState(''), [addKind, setAddKind] = useState('');
  const kinds = kindsFor(wisdom);
  const save = async next => {
    setItems(next); setMsg('');
    if (!editable) return;
    const res = await fetch('/api/ops/program', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'foundation', series, changes: { curriculum: next }, before: upd }) }).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    if (!res?.ok) return setMsg(j?.error || 'Couldn’t save. Try again.');
    setUpd(j.updated_at); setPending(false); setMsg('Saved');
  };
  const patch = (id, p) => save(items.map(c => (c.id === id ? { ...c, ...p } : c)));
  const setText = (c, key, v) => v !== c[key] && patch(c.id, { [key]: v });
  const add = (type, label = '') => save([...items, { ...blank(type), label }]);
  const pick = (c, v) => {
    if (v === NEW) { setNaming(c.id); setName(''); return; }
    const label = types.find(t => t[0] === v)?.[1] || '';
    patch(c.id, { type: v, label, modules: v === 'course' ? (c.modules.length ? c.modules : blank('course').modules) : [] });
  };
  const makeType = c => {
    const label = name.trim(); if (!label) return setNaming('');
    const id = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (!types.some(t => t[0] === id)) setTypes([...types, [id, label]]);
    setNaming('');
    if (c === NEW) add(id, label); else patch(c.id, { type: id, label, modules: [] });
  };
  const modPatch = (c, mods) => patch(c.id, { modules: mods });
  // Sections: the program's kinds that have rows, in the usual order, then made-up kinds in the order they first appear
  const order = [...kinds.map(k => k[0]), ...types.map(t => t[0])];
  const present = [...new Set(items.map(c => c.type))].sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
  const missing = [...kinds, ...types.map(t => [t[0], t[1]])].filter(k => !present.includes(k[0]));
  const genre = (GENRES.find(g => g[0] === genreOf(items))?.[1]) || '';
  const Kind = ({ c }) => naming === c.id
    ? <span className="cu-new"><input className="pf-in" autoFocus aria-label="Name of the new kind" placeholder="Name the new kind, such as Retreat" value={name} onChange={e => setName(e.target.value)} onKeyDown={e => e.key === 'Enter' && makeType(c)} />
      <button type="button" className="pk-btn" onClick={() => makeType(c)}>Add kind</button></span>
    : <select className="pf-in cu-kind" aria-label="Kind" value={c.type} disabled={!editable} onChange={e => pick(c, e.target.value)}>
      {kinds.map(t => <option key={t[0]} value={t[0]}>{t[2][0].toUpperCase() + t[2].slice(1)}</option>)}
      {types.map(t => <option key={t[0]} value={t[0]}>{t[1]}</option>)}
      {!kinds.some(t => t[0] === c.type) && !types.some(t => t[0] === c.type) && <option value={c.type}>{typeLabel(c.type, types, c.label)}</option>}
      {editable && <option value={NEW}>+ New kind…</option>}</select>;
  return (
    <section className="pf-panel cu">
      <div className="cu-hd"><h2>Curriculum</h2><span className="pf-sub">What this program is made of, one thing per row. Change a row’s kind and it moves to that section.</span></div>
      {pending && editable && <div className="cu-old" role="status"><span>This is your curriculum in the new layout, one row per thing{wisdom ? ', with the meditations left to the Meditation Pass' : ''}. Nothing is stored until you change something or press Save.</span>
        <button type="button" className="pk-btn" onClick={() => save(items)}>Save</button></div>}
      {pass && <p className="cu-pass">Includes the <a href={`/ops/programs/${encodeURIComponent(pass.key)}?step=2`}>{pass.title} →</a> <span>Its meditations are planned there. Everyone who joins {wisdom ? 'Wisdom School' : 'this program'} gets it too.</span></p>}
      {items.length === 0 && editable && <div className="cu-start"><span>Start with</span>{kinds.map(k => <button key={k[0]} type="button" className="pk-btn" onClick={() => add(k[0])}>A {k[2]}</button>)}</div>}
      {items.length === 0 && !editable && <p className="pk-none">Nothing planned yet.</p>}
      {present.map(type => {
        const rows = items.filter(c => c.type === type), one = typeOne(type, types, rows[0]?.label, wisdom);
        return (
          <div key={type} className="cu-sec">
            <h3>{typeLabel(type, types, rows[0]?.label, wisdom)} <span>· {rows.length}</span></h3>
            <ol className="cu-rows">
              {rows.map(c => (
                <li key={c.id} className="cu-row">
                  <div className="cu-line">
                    <input className="pf-in cu-title" aria-label={`Title of this ${one}`} placeholder={`Title of this ${one}`} defaultValue={c.title} disabled={!editable} onBlur={e => setText(c, 'title', e.target.value.trim())} />
                    <Kind c={c} />
                    {editable && <button type="button" className="pk-x" onClick={() => save(items.filter(x => x.id !== c.id))}>Remove</button>}
                  </div>
                  <textarea className="pf-in cu-desc" rows={2} aria-label={`Description of this ${one}`} placeholder="A first description: what it is about, who it is for" defaultValue={c.description} disabled={!editable} onBlur={e => setText(c, 'description', e.target.value.trim())} />
                  {type === 'course' && (
                    <div className="cu-mods"><span className="pf-lbl">{c.modules.length} module{c.modules.length === 1 ? '' : 's'}</span>
                      <ol>{c.modules.map((m, j) => (
                        <li key={m.id}><input className="pf-in" aria-label={`Module ${j + 1} title`} placeholder={`Module ${j + 1}`} defaultValue={m.title} disabled={!editable}
                          onBlur={e => e.target.value.trim() !== m.title && modPatch(c, c.modules.map(x => (x.id === m.id ? { ...x, title: e.target.value.trim() } : x)))} />
                          {editable && c.modules.length > 1 && <button type="button" className="pk-x" aria-label={`Remove module ${j + 1}`} onClick={() => modPatch(c, c.modules.filter(x => x.id !== m.id))}>×</button>}</li>))}</ol>
                      {editable && c.modules.length < MAX_MODULES && <button type="button" className="pf-add" onClick={() => modPatch(c, [...c.modules, { id: uid('m'), title: '' }])}>+ Add a module</button>}
                    </div>)}
                </li>))}
            </ol>
            {editable && <button type="button" className="pf-add" onClick={() => add(type, rows[0]?.label || '')}>+ Add a {one}</button>}
          </div>);
      })}
      {editable && items.length > 0 && (naming === NEW
        ? <span className="cu-new"><input className="pf-in" autoFocus aria-label="Name of the new kind" placeholder="Name the new kind, such as Retreat" value={name} onChange={e => setName(e.target.value)} onKeyDown={e => e.key === 'Enter' && makeType(NEW)} />
          <button type="button" className="pk-btn" onClick={() => makeType(NEW)}>Add kind</button></span>
        : <div className="cu-start"><span>Add a section</span>
          <select className="pf-in cu-kind" aria-label="Kind of section to add" value={addKind} onChange={e => setAddKind(e.target.value)}>
            <option value="">Choose a kind…</option>{missing.map(k => <option key={k[0]} value={k[0]}>{k[1]}</option>)}<option value={NEW}>+ New kind…</option></select>
          <button type="button" className="pk-btn" disabled={!addKind} onClick={() => { if (addKind === NEW) { setNaming(NEW); setName(''); } else add(addKind, types.find(t => t[0] === addKind)?.[1] || ''); setAddKind(''); }}>Add</button></div>)}
      {items.length > 0 && <p className="cu-sum"><b>{summaryOf(items, types, wisdom)}</b>{genre && <span> · counts as a {genre.toLowerCase()}</span>}</p>}
      <p className="pf-help">This plans the program. It doesn’t add anything to the schedule or the website; the real dates and sessions are made below, the way they always have been.</p>
      <div className="pf-saved" role="status" aria-live="polite">{msg}</div>
    </section>);
}
