'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { OPENS, FORGET } from '@/lib/ops/foundation';
import { opensText, modWord } from '@/lib/ops/structure';
import { sheetTime, boxTime } from '@/lib/ops/when';
import FacultyPicker from '../FacultyPicker';

const post = async (url, body) => {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  const j = await res?.json().catch(() => ({}));
  return { ok: !!res?.ok, j: j || {} };
};

const dayWords = d => d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) : 'No date';

// When a module happens: its date and time, changed together (Dec 18 2026). Saving puts the module in its new place in the list, and
// the same order on the landing page and in Circle (app/api/ops/event › when).
function When({ m, first, editable, onSaved, onErr }) {
  const [open, setOpen] = useState(false), [d, setD] = useState(m.date), [t, setT] = useState(boxTime(m.time)), [busy, setBusy] = useState(false);
  const reset = () => { setD(m.date); setT(boxTime(m.time)); setOpen(false); };
  const save = async () => {
    if (!d) return onErr('Pick a date.');
    if (d === m.date && t === boxTime(m.time)) return setOpen(false);
    setBusy(true);
    const r = await post('/api/ops/event', { action: 'when', id: m.id, date: d, time: t ? sheetTime(t) : '', before: { date: m.date } });
    setBusy(false);
    if (!r.ok) return onErr(r.j.error || 'Couldn’t save the date.');
    setOpen(false); onSaved(r.j.message || 'Saved', m.id);
  };
  if (open) return (
    <div className="ps-when-edit">
      <input type="date" className="pf-in" aria-label={`Module ${m.n} date`} value={d} onChange={e => setD(e.target.value)} />
      <input type="time" className="pf-in" aria-label={`Module ${m.n} time (Eastern)`} value={t} step="900" onChange={e => setT(e.target.value)} />
      <span className="ps-when-acts"><button type="button" className="pf-add" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button><button type="button" className="ps-link" onClick={reset}>Cancel</button></span>
      <small>Eastern time. The list re-sorts when you save.</small>
    </div>);
  return (
    <button type="button" className="pf-in ps-btn ps-when" disabled={!editable} onClick={() => setOpen(true)} aria-label={`Module ${m.n}: ${dayWords(m.date)}${m.time ? `, ${m.time}` : ''}. Change the date or time`}>
      <b>{dayWords(m.date)}{m.time ? ` · ${m.time}` : ''}</b><small>{m.date && first ? opensText(m.date, first) : ''}</small>
    </button>);
}

// Who teaches a module (Dec 18 2026): the same faculty chips as a session's own page. Save writes "Teachers & Hosts" through the event's
// save, so the reminder emails follow the new teacher, the Circle event follows, and the Teachers list beside updates.
function Teach({ m, names, editable, onSaved, onErr }) {
  const [v, setV] = useState(m.teachers), [busy, setBusy] = useState(false);
  const dirty = v.trim() !== String(m.teachers || '').trim();
  const save = async () => {
    setBusy(true);
    // What the sheet holds now: if someone else changed it since the page opened, say so instead of overwriting
    const cur = await fetch(`/api/ops/event?id=${encodeURIComponent(m.id)}`).then(r => r.json()).catch(() => null);
    const now = String(cur?.values?.['Teachers & Hosts'] ?? '');
    if (!cur?.values) { setBusy(false); return onErr('Couldn’t read this module just now. Try again.'); }
    if (now.trim() !== String(m.teachers || '').trim()) { setBusy(false); return onErr(`Someone changed this module’s teachers to “${now || 'nobody'}” since you opened the page. Reload and try again.`); }
    const r = await post('/api/ops/event', { id: m.id, changes: { 'Teachers & Hosts': v.trim() }, before: { 'Teachers & Hosts': now } });
    setBusy(false);
    if (!r.ok) return onErr(Object.values(r.j.errors || {})[0] || r.j.error || 'Couldn’t save the teachers.');
    onSaved(r.j.message || 'Saved');
  };
  return (
    <div className="ps-teachers">
      <FacultyPicker label={`Module ${m.n} faculty`} names={names} value={v} onChange={setV} disabled={!editable || busy} placeholder="Add a teacher" />
      {dirty && <span className="ps-when-acts"><button type="button" className="pf-add" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save teachers'}</button><button type="button" className="ps-link" onClick={() => setV(m.teachers)}>Undo</button></span>}
    </div>);
}

function Module({ m, first, series, editable, onSaved, onErr, flash, names }) {
  const [t, setT] = useState(m.title), [s, setS] = useState(m.summary), [pick, setPick] = useState(false), [rec, setRec] = useState(m.replay);
  const save = async () => {
    if (t === m.title && s === m.summary) return;
    const r = await post('/api/ops/program', { action: 'modules', series, modules: [{ id: m.id, module: t, summary: s }], before: { [m.id]: { module: m.title, summary: m.summary } } });
    if (!r.ok) return onErr(Object.values(r.j.errors || {})[0] || r.j.error || 'Couldn’t save.');
    onSaved('Saved');
  };
  const attach = async () => {
    const v = rec.trim(); if (!v || v === m.replay) return setPick(false);
    const r = await post('/api/ops/event', { id: m.id, changes: { 'Replay Link': v }, before: { 'Replay Link': m.replay } });
    if (!r.ok) return onErr(Object.values(r.j.errors || {})[0] || r.j.error || 'Couldn’t save.');
    setPick(false); onSaved('Saved');
  };
  const has = m.replay || m.video;
  return (
    <div className={`ps-mod${flash ? ' ps-flash' : ''}`} id={`mod-${m.id}`}>
      <span className={`ps-n${t || s ? ' on' : ''}`}>{m.n}</span>
      <div className="ps-text">
        <input className="pf-in ps-title" aria-label={`Module ${m.n} title`} placeholder={`Module ${m.n} · untitled`} value={t} disabled={!editable} onChange={e => setT(e.target.value)} onBlur={save} />
        <input className="pf-in ps-desc" aria-label={`Module ${m.n} description`} placeholder="Description" value={s} disabled={!editable} onChange={e => setS(e.target.value)} onBlur={save} />
        <span className="pf-lbl ps-tlbl">Teacher</span>
        <Teach m={m} names={names} editable={editable} onSaved={onSaved} onErr={onErr} />
      </div>
      <div className="ps-col ps-open"><span className="pf-lbl">When</span><When m={m} first={first} editable={editable} onSaved={onSaved} onErr={onErr} /></div>
      <div className="ps-col ps-content"><span className="pf-lbl">Content</span>
        {has ? <a className="pf-in ps-btn ps-yes" href={m.replay || `https://vimeo.com/${m.video}`} target="_blank" rel="noreferrer">▶ Recording attached</a>
          : pick ? <input className="pf-in" aria-label={`Module ${m.n} recording link`} placeholder="Paste the recording link" value={rec} autoFocus onChange={e => setRec(e.target.value)} onBlur={attach} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
            : <button type="button" className="pf-in ps-btn ps-add" disabled={!editable} onClick={() => setPick(true)}>+ Choose a recording</button>}</div>
    </div>);
}

// Steps 2–3: the modules (the program's sessions), who teaches them, and what is easy to forget for a recorded program
export default function Structure({ series, mods, opens, teachers, forget, editable, names = [] }) {
  const router = useRouter();
  const [mode, setMode] = useState(opens || ''), [ticks, setTicks] = useState(forget), [msg, setMsg] = useState(''), [err, setErr] = useState('');
  const [flash, setFlash] = useState('');
  // After a save the page reloads its modules in their new order; the one just moved is lit for a moment and scrolled into view
  const saved = (m, id = '') => { setErr(''); setMsg(m); router.refresh(); if (id) { setFlash(id); setTimeout(() => document.getElementById(`mod-${id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 900); setTimeout(() => setFlash(''), 4000); } };
  const meta = async patch => { const r = await post('/api/ops/program', { action: 'foundation', series, changes: patch }); if (!r.ok) setErr(r.j.error || 'Couldn’t save.'); };
  const add = async () => { const r = await post('/api/ops/program', { action: 'add-session', series }); if (!r.ok) return setErr(r.j.error || 'Couldn’t add it.'); saved('Added'); };
  const first = mods[0]?.date;
  return (
    <div className="pf">
      <section className="pf-panel ps-list">
        <div className="ps-head"><h2>{mods.length} module{mods.length === 1 ? '' : 's'}</h2>
          <div className="ps-modes"><span>Modules open</span>
            <div className="pf-seg" role="group" aria-label="Modules open">{OPENS.map(([k, t]) => <button key={k} type="button" className={mode === k ? 'on' : undefined} aria-pressed={mode === k} disabled={!editable}
              onClick={() => { const v = mode === k ? '' : k; setMode(v); meta({ opens: v }); }}>{t}</button>)}</div></div></div>
        {mods.map(m => <Module key={m.id + m.date + m.time + m.teachers} m={m} first={first} series={series} editable={editable} onSaved={saved} onErr={setErr} flash={flash === m.id} names={names} />)}
        <div className="ps-foot">{editable && <button type="button" className="pf-add" onClick={add}>+ Add module</button>}<span>· Each module becomes a Circle lesson group, a line on the landing page and a row in the Calendar</span></div>
        <div className="pf-saved" role="status" aria-live="polite">{err ? <span className="ps-err">{err}</span> : msg}</div>
      </section>
      <aside className="pf-side">
        <section className="pf-panel ps-teach"><h2>Teachers</h2>
          {teachers.length === 0 ? <p className="ops-empty">No teacher is named yet. Add one on a module, or ask in Teacher Outreach.</p> : teachers.map(t => (
            <div key={t.name} className="ps-t"><span><b>{t.name}</b><br /><span className="ps-sub">{modWord(t.mods)}{t.ready ? ' · bio and photo on file' : ''}</span></span>
              <span className={`ps-chip ${t.ready ? 'ok' : 'ask'}`}>{t.ready ? 'Ready' : 'Ask permission'}</span></div>))}
          <a href="/ops/teachers" className="ps-btn2">Send permission requests from Teacher Outreach</a></section>
        <section className="ps-forget"><b>Easy to forget for recorded programs</b>
          {FORGET.map((f, i) => <label key={f}><input type="checkbox" checked={!!ticks[i]} disabled={!editable} onChange={e => { const n = ticks.map((x, j) => (j === i ? e.target.checked : x)); setTicks(n); meta({ forget: n }); }} /><span>{f}</span></label>)}</section>
        <section className="ps-live"><b>For live programs</b> this step also asks for each session’s date and time (shown in the student’s time zone), the Zoom link, the host, and whether a replay is posted, which then feeds the Calendar and the reminder emails.</section>
      </aside>
    </div>);
}
