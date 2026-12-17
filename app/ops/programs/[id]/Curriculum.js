'use client';
import { useState } from 'react';
import { genreOf, kindsFor, summaryOf, typeLabel, typeOne, linkEvents, isCourseName, NEW_MODULES, MAX_MODULES } from '@/lib/ops/curriculum';
import { GENRES } from '@/lib/ops/foundation';

const NEW = '__new';
const uid = p => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const blank = type => ({ id: uid('c'), type, label: '', title: '', description: '', sid: '', modules: type === 'course' ? Array.from({ length: NEW_MODULES }, (_, i) => ({ id: `m${i + 1}`, title: '' })) : [] });
const post = async (url, body) => { const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null); return { ok: !!r?.ok, j: (await r?.json().catch(() => ({}))) || {} }; };
const dayOf = d => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');

// Step 2 · Curriculum: what the program is made of, one row per thing, under a heading for each kind. A row with an event is the real event:
// its date and time are set here and go to the schedule (and from there the website), the same as changing them on the event's own page.
// A course (a Learning Pathway in Wisdom School) is one row with its modules under it.
export default function Curriculum({ series, start, custom, startUpdated, editable, wisdom = false, pass = null, library = null, old = false, events = [], tracks = [] }) {
  const linked = linkEvents(start, events, wisdom);
  const [items, setItems] = useState(linked.rows), [types, setTypes] = useState(custom.filter(t => !isCourseName(t[1]))), [upd, setUpd] = useState(startUpdated), [msg, setMsg] = useState(''),
    [pending, setPending] = useState(old || linked.changed), [naming, setNaming] = useState(''), [name, setName] = useState(''), [addKind, setAddKind] = useState(''),
    [evs, setEvs] = useState(() => Object.fromEntries(events.map(e => [e.sid, e]))), [adding, setAdding] = useState(''), [when, setWhen] = useState({ date: '', time: '', track: '' }), [busy, setBusy] = useState('');
  const kinds = kindsFor(wisdom);
  const save = async next => {
    setItems(next); setMsg('');
    if (!editable) return true;
    const { ok, j } = await post('/api/ops/program', { action: 'foundation', series, changes: { curriculum: next }, before: upd });
    if (!ok) { setMsg(j?.error || 'Couldn’t save. Try again.'); return false; }
    setUpd(j.updated_at); setPending(false); setMsg('Saved'); return true;
  };
  const patch = (id, p) => save(items.map(c => (c.id === id ? { ...c, ...p } : c)));
  const setText = (c, key, v) => v !== c[key] && patch(c.id, { [key]: v });
  const add = (type, label = '') => save([...items, { ...blank(type), label }]);
  const remove = async c => {
    if (c.sid && !confirm('Take this out of the curriculum? The event stays on the schedule; cancel it from its own page if it isn’t happening.')) return;
    if (c.sid) await post('/api/ops/program', { action: 'unmoment', sid: c.sid });
    save(items.filter(x => x.id !== c.id));
  };
  const pick = (c, v) => {
    if (v === NEW) { setNaming(c.id); setName(''); return; }
    const label = types.find(t => t[0] === v)?.[1] || '';
    patch(c.id, { type: v, label, modules: v === 'course' ? (c.modules.length ? c.modules : blank('course').modules) : [] });
  };
  const makeType = c => {
    const label = name.trim(); if (!label) return setNaming('');
    setNaming('');
    if (isCourseName(label)) { if (c === NEW) add('course'); else pick(c, 'course'); return; }
    const id = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (!types.some(t => t[0] === id)) setTypes([...types, [id, label]]);
    if (c === NEW) add(id, label); else patch(c.id, { type: id, label, modules: [] });
  };
  const setModules = (c, n) => {
    const want = Math.max(1, Math.min(MAX_MODULES, n));
    if (want < c.modules.length && c.modules.slice(want).some(m => m.title) && !confirm('The last module has a title. Take it away?')) return;
    const mods = want > c.modules.length ? [...c.modules, ...Array.from({ length: want - c.modules.length }, () => ({ id: uid('m'), title: '' }))] : c.modules.slice(0, want);
    patch(c.id, { modules: mods });
  };
  // The event's date and time, saved to the schedule through the same calls as the event's own page
  const move = async (c, date) => {
    const e = evs[c.sid]; if (!date || date === e.date) return;
    setBusy(c.sid); const { ok, j } = await post('/api/ops/event', { action: 'move', id: c.sid, date }); setBusy('');
    if (!ok) return setMsg(j.error || 'Couldn’t move it.');
    setEvs({ ...evs, [c.sid]: { ...e, date } }); setMsg(j.message || 'Moved.');
  };
  const retime = async (c, time) => {
    const e = evs[c.sid]; if (time === (e.raw ?? e.time)) return;
    setBusy(c.sid);
    const now = await fetch(`/api/ops/event?id=${encodeURIComponent(c.sid)}`).then(r => r.json()).catch(() => null);
    const before = now?.values?.Time ?? '';
    if (time === before) { setBusy(''); return; }
    const { ok, j } = await post('/api/ops/event', { id: c.sid, changes: { Time: time }, before: { Time: before } }); setBusy('');
    if (!ok) return setMsg(j.errors?.Time || j.error || 'Couldn’t change the time.');
    setEvs({ ...evs, [c.sid]: { ...e, time: time || e.time, raw: time } }); setMsg(j.message || 'Saved.');
  };
  // A row with no event yet: put it on the schedule, then attach it to this program
  const trackFor = c => evs[items.find(x => x.type === c.type && x.sid && evs[x.sid])?.sid]?.track || Object.values(evs)[0]?.track || tracks[0] || '';
  const schedule = async c => {
    if (!when.date) return setMsg('Pick a date.');
    setBusy(c.id); setMsg('');
    const track = when.track || trackFor(c), one = typeOne(c.type, types, c.label, wisdom);
    const made = await post('/api/ops/event', { action: 'add', date: when.date, time: when.time, track, name: c.title || one.replace(/^./, x => x.toUpperCase()) });
    if (!made.ok) { setBusy(''); return setMsg(made.j.error || 'Couldn’t put it on the schedule.'); }
    const sid = made.j.id;
    const at = await post('/api/ops/program', { action: 'moment', sid, program: series, kind: 'other', new_kind: one.replace(/^./, x => x.toUpperCase()) });
    setBusy('');
    if (!at.ok) return setMsg(`It’s on the schedule as ${sid}, but couldn’t be tied to this program: ${at.j.error || 'try again'}.`);
    setEvs({ ...evs, [sid]: { sid, title: c.title, date: when.date, time: when.time, raw: when.time, track } });
    setAdding(''); setWhen({ date: '', time: '', track: '' });
    if (await save(items.map(x => (x.id === c.id ? { ...x, sid } : x)))) setMsg(`On the schedule as ${sid}. ${made.j.message || 'The website updates within a minute.'}`);
  };
  // Sections: the program's kinds that have rows, in the usual order, then made-up kinds in the order they first appear
  const order = [...kinds.map(k => k[0]), ...types.map(t => t[0])];
  const present = [...new Set(items.map(c => c.type))].sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
  const missing = [...kinds, ...types.map(t => [t[0], t[1]])].filter(k => !present.includes(k[0]));
  const genre = (GENRES.find(g => g[0] === genreOf(items))?.[1]) || '';
  const kindPick = c => (naming === c.id
    ? <span className="cu-new"><input className="pf-in" autoFocus aria-label="Name of the new kind" placeholder="Name the new kind, such as Retreat" value={name} onChange={e => setName(e.target.value)} onKeyDown={e => e.key === 'Enter' && makeType(c)} />
      <button type="button" className="pk-btn" onClick={() => makeType(c)}>Add kind</button></span>
    : <select className="pf-in cu-kind" aria-label="Kind" value={c.type} disabled={!editable} onChange={e => pick(c, e.target.value)}>
      {kinds.map(t => <option key={t[0]} value={t[0]}>{t[2][0].toUpperCase() + t[2].slice(1)}</option>)}
      {types.map(t => <option key={t[0]} value={t[0]}>{t[1]}</option>)}
      {!kinds.some(t => t[0] === c.type) && !types.some(t => t[0] === c.type) && <option value={c.type}>{typeLabel(c.type, types, c.label)}</option>}
      {editable && <option value={NEW}>+ New kind…</option>}</select>);
  const whenOf = c => {
    const e = c.sid && evs[c.sid];
    if (e) return (
      <div className="cu-when">
        <label>Date <input type="date" className="pf-in" defaultValue={e.date} disabled={!editable || busy === c.sid} onBlur={ev => move(c, ev.target.value)} /></label>
        <label>Time <input className="pf-in cu-time" defaultValue={e.raw ?? e.time} placeholder="7pm ET" disabled={!editable || busy === c.sid} onBlur={ev => retime(c, ev.target.value.trim())} /></label>
        <span className="cu-on">{dayOf(e.date)} · {c.sid}</span>
        <a href={`/ops/programs/${encodeURIComponent(c.sid)}`}>Open the event →</a>
      </div>);
    if (c.sid) return <div className="cu-when"><span className="cu-on">{c.sid} isn’t on the schedule any more (cancelled or past).</span></div>;
    if (!editable) return <div className="cu-when"><span className="cu-on">Not on the schedule yet</span></div>;
    if (adding !== c.id) return <div className="cu-when"><button type="button" className="pk-btn" onClick={() => { setAdding(c.id); setWhen({ date: '', time: '', track: trackFor(c) }); }}>Add to the schedule</button></div>;
    return (
      <div className="cu-when cu-adding">
        <label>Date <input type="date" className="pf-in" value={when.date} onChange={ev => setWhen({ ...when, date: ev.target.value })} /></label>
        <label>Time <input className="pf-in cu-time" value={when.time} placeholder="7pm ET" onChange={ev => setWhen({ ...when, time: ev.target.value })} /></label>
        {tracks.length > 0 && <label>Track <select className="pf-in" value={when.track} onChange={ev => setWhen({ ...when, track: ev.target.value })}>{tracks.map(t => <option key={t} value={t}>{t}</option>)}</select></label>}
        <button type="button" className="pk-send" disabled={busy === c.id} onClick={() => schedule(c)}>{busy === c.id ? 'Adding…' : 'Put it on the schedule'}</button>
        <button type="button" className="pk-x" onClick={() => setAdding('')}>Not now</button>
      </div>);
  };
  return (
    <section className="pf-panel cu">
      <div className="cu-hd"><h2>Curriculum</h2><span className="pf-sub">What this program is made of, one thing per row. Change a row’s kind and it moves to that section. A date puts it on the schedule.</span></div>
      {pending && editable && <div className="cu-old" role="status"><span>This is your curriculum with its events{wisdom ? ', the meditations left to the Meditation Pass' : ''}. Nothing is stored until you change something or press Save.</span>
        <button type="button" className="pk-btn" onClick={() => save(items)}>Save</button></div>}
      {(pass || library) && (
        <div className="cu-incl" aria-label="Included"><b>Included</b>
          {pass && <p className="cu-pass">Everyone gets the <a href={`/ops/programs/${encodeURIComponent(pass.key)}?step=2`}>{pass.title} →</a> <span>Its meditations are planned there.</span></p>}
          {library && <p className="cu-pass">Wisdom School Plus adds the <a href={library.href}>Library: {library.count} Learning Pathway{library.count === 1 ? "" : "s"} →</a> <span>The archive of past courses and programs, kept in Website copy › Pathways. Not planned here.</span></p>}
        </div>)}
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
                    {kindPick(c)}
                    {editable && <button type="button" className="pk-x" onClick={() => remove(c)}>Remove</button>}
                  </div>
                  {whenOf(c)}
                  <textarea className="pf-in cu-desc" rows={2} aria-label={`Description of this ${one}`} placeholder="A first description: what it is about, who it is for" defaultValue={c.description} disabled={!editable} onBlur={e => setText(c, 'description', e.target.value.trim())} />
                  {type === 'course' && wisdom && <p className="cu-later">For everyone in Wisdom School while it runs; when it ends, it joins the Wisdom School Plus library.</p>}
                  {type === 'course' && (
                    <div className="cu-mods">
                      <span className="cu-count"><span className="pf-lbl">Modules</span>
                        {editable && <button type="button" aria-label="One module fewer" disabled={c.modules.length <= 1} onClick={() => setModules(c, c.modules.length - 1)}>−</button>}
                        <b>{c.modules.length}</b>
                        {editable && <button type="button" aria-label="One module more" disabled={c.modules.length >= MAX_MODULES} onClick={() => setModules(c, c.modules.length + 1)}>+</button>}</span>
                      <ol>{c.modules.map((m, j) => (
                        <li key={m.id}><input className="pf-in" aria-label={`Module ${j + 1} title`} placeholder={`Module ${j + 1}`} defaultValue={m.title} disabled={!editable}
                          onBlur={e => e.target.value.trim() !== m.title && patch(c.id, { modules: c.modules.map(x => (x.id === m.id ? { ...x, title: e.target.value.trim() } : x)) })} /></li>))}</ol>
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
      <p className="pf-help">A row without a date is a plan. Give it a date and it goes on the schedule and the website, like any event; changing a date or time here is the same as changing it on the event’s page.</p>
      <div className="pf-saved" role="status" aria-live="polite">{msg}</div>
    </section>);
}
