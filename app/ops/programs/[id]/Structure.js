'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { OPENS, FORGET } from '@/lib/ops/foundation';
import { opensText, modWord } from '@/lib/ops/structure';

const post = async (url, body) => {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  const j = await res?.json().catch(() => ({}));
  return { ok: !!res?.ok, j: j || {} };
};

function Module({ m, first, series, editable, onSaved, onErr }) {
  const [t, setT] = useState(m.title), [s, setS] = useState(m.summary), [day, setDay] = useState(false), [pick, setPick] = useState(false), [rec, setRec] = useState(m.replay);
  const save = async () => {
    if (t === m.title && s === m.summary) return;
    const r = await post('/api/ops/program', { action: 'modules', series, modules: [{ id: m.id, module: t, summary: s }], before: { [m.id]: { module: m.title, summary: m.summary } } });
    if (!r.ok) return onErr(Object.values(r.j.errors || {})[0] || r.j.error || 'Couldn’t save.');
    onSaved('Saved');
  };
  const move = async d => {
    if (!d || d === m.date) return setDay(false);
    const r = await post('/api/ops/event', { action: 'move', id: m.id, date: d });
    if (!r.ok) return onErr(r.j.error || 'Couldn’t move it.');
    setDay(false); onSaved(r.j.message || 'Moved');
  };
  const attach = async () => {
    const v = rec.trim(); if (!v || v === m.replay) return setPick(false);
    const r = await post('/api/ops/event', { id: m.id, changes: { 'Replay Link': v }, before: { 'Replay Link': m.replay } });
    if (!r.ok) return onErr(Object.values(r.j.errors || {})[0] || r.j.error || 'Couldn’t save.');
    setPick(false); onSaved('Saved');
  };
  const has = m.replay || m.video;
  return (
    <div className="ps-mod">
      <span className={`ps-n${t || s ? ' on' : ''}`}>{m.n}</span>
      <div className="ps-text">
        <input className="pf-in ps-title" aria-label={`Module ${m.n} title`} placeholder={`Module ${m.n} · untitled`} value={t} disabled={!editable} onChange={e => setT(e.target.value)} onBlur={save} />
        <input className="pf-in ps-desc" aria-label={`Module ${m.n} description`} placeholder="Description" value={s} disabled={!editable} onChange={e => setS(e.target.value)} onBlur={save} />
      </div>
      <div className="ps-col ps-open"><span className="pf-lbl">Opens</span>
        {day ? <input type="date" className="pf-in" aria-label={`Module ${m.n} opens`} defaultValue={m.date} autoFocus onChange={e => move(e.target.value)} onBlur={() => setDay(false)} />
          : <button type="button" className="pf-in ps-btn" disabled={!editable} title={m.date} onClick={() => setDay(true)}>{opensText(m.date, first)}</button>}</div>
      <div className="ps-col ps-content"><span className="pf-lbl">Content</span>
        {has ? <a className="pf-in ps-btn ps-yes" href={m.replay || `https://vimeo.com/${m.video}`} target="_blank" rel="noreferrer">▶ Recording attached</a>
          : pick ? <input className="pf-in" aria-label={`Module ${m.n} recording link`} placeholder="Paste the recording link" value={rec} autoFocus onChange={e => setRec(e.target.value)} onBlur={attach} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
            : <button type="button" className="pf-in ps-btn ps-add" disabled={!editable} onClick={() => setPick(true)}>+ Choose a recording</button>}</div>
    </div>);
}

// Steps 2–3: the modules (the program's sessions), who teaches them, and what is easy to forget for a recorded program
export default function Structure({ series, mods, opens, teachers, forget, editable }) {
  const router = useRouter();
  const [mode, setMode] = useState(opens || ''), [ticks, setTicks] = useState(forget), [msg, setMsg] = useState(''), [err, setErr] = useState('');
  const saved = m => { setErr(''); setMsg(m); router.refresh(); };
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
        {mods.map(m => <Module key={m.id + m.date} m={m} first={first} series={series} editable={editable} onSaved={saved} onErr={setErr} />)}
        <div className="ps-foot">{editable && <button type="button" className="pf-add" onClick={add}>+ Add module</button>}<span>· Each module becomes a Circle lesson group, a line on the landing page and a row in the Master Schedule</span></div>
        <div className="pf-saved" role="status" aria-live="polite">{err ? <span className="ps-err">{err}</span> : msg}</div>
      </section>
      <aside className="pf-side">
        <section className="pf-panel ps-teach"><h2>Teachers</h2>
          {teachers.length === 0 ? <p className="ops-empty">No teacher is named yet. Name one on a session, or ask in Teacher Outreach.</p> : teachers.map(t => (
            <div key={t.name} className="ps-t"><span><b>{t.name}</b><br /><span className="ps-sub">{modWord(t.mods)}{t.ready ? ' · bio and photo on file' : ''}</span></span>
              <span className={`ps-chip ${t.ready ? 'ok' : 'ask'}`}>{t.ready ? 'Ready' : 'Ask permission'}</span></div>))}
          <a href="/ops/teachers" className="ps-btn2">Send permission requests from Teacher Outreach</a></section>
        <section className="ps-forget"><b>Easy to forget for recorded programs</b>
          {FORGET.map((f, i) => <label key={f}><input type="checkbox" checked={!!ticks[i]} disabled={!editable} onChange={e => { const n = ticks.map((x, j) => (j === i ? e.target.checked : x)); setTicks(n); meta({ forget: n }); }} /><span>{f}</span></label>)}</section>
        <section className="ps-live"><b>For live programs</b> this step also asks for each session’s date and time (shown in the student’s time zone), the Zoom link, the host, and whether a replay is posted, which then feeds the Master Schedule and the reminder emails.</section>
      </aside>
    </div>);
}
