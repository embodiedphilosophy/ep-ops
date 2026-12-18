'use client';
import { useState } from 'react';
import { slotsOf } from '@/lib/ops/addressbook';
import { typeOne } from '@/lib/ops/curriculum';
import { settled } from '@/lib/ops/teacherknown';

const ORD = ['1st choice', '2nd choice', '3rd choice'];
const blank = { name: '', email: '', why: '', new: false };
const mon = d => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');
const day = d => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) : '');
const label = p => `${p.name}${p.email ? ` · ${p.email}` : ''}`;

// Step 3 · Teachers: the address book of everyone who has taught for EP, and for every lecture, workshop, pathway and module a 1st, 2nd and
// 3rd choice. A name that isn't in the book is someone new: their email and a line on why. Saved on the program's entry in Ops with Save.
// Saving puts anyone new into the address book, and their draft in Teacher Outreach is the informal first letter, not the formal invitation.
export default function TeacherPicks({ series, rows, book, start = {}, startUpdated, editable, wisdom = false, events = {}, known = {}, planHref = '' }) {
  const [picks, setPicks] = useState(start), [upd, setUpd] = useState(startUpdated), [msg, setMsg] = useState(''), [dirty, setDirty] = useState(false), [busy, setBusy] = useState(false),
    [q, setQ] = useState(''), [other, setOther] = useState({}), [split, setSplit] = useState(() => Object.fromEntries(rows.filter(r => r.type === 'course' && r.modules.some(m => start[`${r.id}/${m.id}`]?.length)).map(r => [r.id, true])));
  const byLabel = new Map(book.flatMap(p => [[label(p).toLowerCase(), p], [p.name.toLowerCase(), p]]));
  const set = (slot, i, p) => { const list = [...(picks[slot] || [])]; while (list.length <= i) list.push({ ...blank }); list[i] = p; setPicks({ ...picks, [slot]: list }); setDirty(true); setMsg(''); };
  const typed = (slot, i, v) => {
    const t = v.trim(), hit = byLabel.get(t.toLowerCase());
    if (!t) return set(slot, i, { ...blank });
    // someone only added by hand (never taught, never asked) is still new: they get the friendly first letter
    if (hit) return set(slot, i, { name: hit.name, email: hit.email, why: '', new: !hit.last && !hit.invited && !!hit.added });
    const cur = picks[slot]?.[i] || blank;
    set(slot, i, { name: t.split(' · ')[0], email: cur.new ? cur.email : '', why: cur.new ? cur.why : '', new: true });
  };
  const save = async () => {
    setBusy(true); setMsg('');
    const r = await fetch('/api/ops/program', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'picks', series, picks, before: upd }) }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    setBusy(false);
    if (!r?.ok) return setMsg(j?.error || 'Couldn’t save. Try again.');
    setUpd(j.updated_at); setPicks(j.picks); setDirty(false); setMsg(j.message || 'Saved');
  };
  const slots = slotsOf(rows);
  const slotView = s => (
    <div className="tp-picks">
      {ORD.map((o, i) => {
        const p = picks[s.slot]?.[i] || blank;
        return (
          <div key={o} className={`tp-pick${p.new ? ' new' : ''}`}>
            <label>{o}
              <input className="pf-in" list="tp-book" disabled={!editable} defaultValue={p.name ? label(p) : ''} placeholder={i === 0 ? 'Search the address book, or type a new name' : 'If the one before says no'}
                aria-label={`${o} for ${s.module ? `module ${s.module.n} of ` : ''}${s.row.title || 'this row'}`} onBlur={e => typed(s.slot, i, e.target.value)} />
            </label>
            {p.new && <div className="tp-newp"><span className="tp-tag">New · they’ll first get a friendly “would you be interested?” email</span>
              <input className="pf-in" type="email" placeholder="Their email" aria-label={`Email for ${p.name}`} defaultValue={p.email} disabled={!editable} onBlur={e => set(s.slot, i, { ...p, email: e.target.value.trim() })} />
              <input className="pf-in" placeholder="Why them, in a line" aria-label={`Why ${p.name}`} defaultValue={p.why} disabled={!editable} onBlur={e => set(s.slot, i, { ...p, why: e.target.value.trim() })} /></div>}
          </div>);
      })}
    </div>);
  const found = q.trim() ? book.filter(p => `${p.name} ${p.email}`.toLowerCase().includes(q.trim().toLowerCase())) : book;
  return (
    <>
      <section className="pf-panel tp">
        <div className="cu-hd"><h2>Teachers</h2><span className="pf-sub">For every lecture, workshop, pathway and module, a first, second and third choice. The second is only asked if the first says no or doesn’t answer in time, and so on.</span></div>
        <datalist id="tp-book">{book.map(p => <option key={p.key} value={label(p)} />)}</datalist>
        {rows.length === 0 && <p className="pk-none">Nothing in the Curriculum yet. Add rows there first.</p>}
        {rows.map(r => {
          const e = r.sid && events[r.sid], mods = slots.filter(s => s.row.id === r.id && s.module), k = r.sid ? known[r.sid] : null, done = settled(k);
          return (
            <div key={r.id} className="tp-row">
              <h3>{r.title || `An untitled ${typeOne(r.type, [], r.label, wisdom)}`} <span>· {typeOne(r.type, [], r.label, wisdom)}{e?.date ? ` · ${day(e.date)}` : ''}</span></h3>
              {k && (
                <div className={`tp-known${done ? ' done' : ''}`}>
                  {k.on.length > 0 && <p><b>On the event:</b> {k.on.join(', ')}</p>}
                  {k.placed && <p><b>In the faculty plan:</b> {k.placed.name}{k.placed.topic ? ` (“${k.placed.topic}”)` : ''} · {k.placed.status}</p>}
                  {k.offered.length > 0 && <p><b>{k.placed || k.on.length ? 'Also offered this date' : 'Offered this date'} in the faculty plan:</b> {k.offered.map(o => o.name).join(', ')}</p>}
                  {planHref && (k.placed || k.offered.length > 0) && <a href={planHref}>Open the faculty plan →</a>}
                </div>)}
              {done && !other[r.id] && !(picks[r.id] || []).some(p => p?.name)
                ? <p className="tp-same">Nothing to choose: they’re confirmed.{editable && <> <button type="button" className="pf-add" onClick={() => setOther({ ...other, [r.id]: true })}>Choose someone else</button></>}</p>
                : slotView(slots.find(s => s.slot === r.id))}
              {mods.length > 0 && (split[r.id]
                ? <div className="tp-mods">{mods.map(s => <div key={s.slot}><h4>Module {s.module.n}{s.module.title ? ` · ${s.module.title}` : ''}</h4>{slotView(s)}</div>)}
                  {editable && <button type="button" className="pf-add" onClick={() => { setSplit({ ...split, [r.id]: false }); setPicks(Object.fromEntries(Object.entries(picks).filter(([k]) => !k.startsWith(`${r.id}/`)))); setDirty(true); }}>One teacher for the whole {typeOne(r.type, [], r.label, wisdom)}</button>}</div>
                : <p className="tp-same">The same teacher for all {mods.length} modules.{editable && <> <button type="button" className="pf-add" onClick={() => setSplit({ ...split, [r.id]: true })}>Choose for each module</button></>}</p>)}
            </div>);
        })}
        {editable && rows.length > 0 && <div className="tp-save"><button type="button" className="pk-send" disabled={busy || !dirty} onClick={save}>{busy ? 'Saving…' : 'Save the choices'}</button>
          <span className="pf-saved" role="status" aria-live="polite">{msg || (dirty ? 'Not saved yet' : '')}</span></div>}
      </section>
      <section className="pf-panel tp-book">
        <details><summary><b>Address book</b> <span>· {book.length} teachers who have taught for EP or been invited</span></summary>
          <input className="pf-in" placeholder="Search by name or email" aria-label="Search the address book" value={q} onChange={e => setQ(e.target.value)} />
          <ul>{found.slice(0, 200).map(p => <li key={p.key}><b>{p.name}</b>{p.email && <span> · {p.email}</span>}<small>{p.last ? ` · last taught ${mon(p.last)}${p.count > 1 ? ` · ${p.count} sessions` : ''}` : p.invited ? ` · invited ${mon(p.invited)}` : p.added ? ` · added ${mon(p.added)}, not asked yet` : ''}</small></li>)}</ul>
          {found.length === 0 && <p className="pk-none">No one by that name. Type them into a choice above to propose someone new.</p>}
        </details>
      </section>
    </>);
}
