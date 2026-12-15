'use client';
import { useState } from 'react';
import { ACCESS } from '@/lib/ops/library';

async function call(body) {
  const r = await fetch('/api/ops/library', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Something went wrong');
  return j;
}
const day = iso => iso ? new Date(iso).toLocaleDateString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric' }) : '';


export function AddByLink() {
  const [open, setOpen] = useState(false), [url, setUrl] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  async function add(e) {
    e.preventDefault(); setBusy(true); setErr('');
    try { const { offering } = await call({ action: 'add_url', url }); location.href = `/ops/programs/library/${offering.offering_id}`; }
    catch (x) { setErr(x.message); setBusy(false); }
  }
  if (!open) return <button className="btn ghost" onClick={() => setOpen(true)}>Add from a Circle link</button>;
  return (
    <form className="ops-inline" onSubmit={add}>
      <label className="sr" htmlFor="circle-url">Circle course link</label>
      <input id="circle-url" value={url} onChange={e => setUrl(e.target.value)} placeholder="Paste the course address from Circle" required />
      <button className="btn primary" disabled={busy}>Add</button>
      {err && <span className="ops-err" role="alert">{err}</span>}
    </form>
  );
}

const EMPTY = { all: 'Nothing here yet. A program made in Program Design gets its entry straight away.', new: 'Nothing being built.', published: 'Nothing is live yet.', changed: 'Nothing has changed since it was published.', skipped: 'Nothing is off.' };

// The one list (Dec 15 2026): each course with where it is (website, member Library, Circle) and what's missing. A row opens its form.
export default function CourseList({ rows, show }) {
  const [gone, setGone] = useState({}), [err, setErr] = useState('');
  async function act(action, id) {
    setErr('');
    try { await call({ action, id }); setGone(g => ({ ...g, [id]: true })); setTimeout(() => location.reload(), 300); } catch (e) { setErr(e.message); }
  }
  const shown = rows.filter(r => !gone[r.id]);
  if (!shown.length) return <p className="ops-empty-box">{EMPTY[show] || EMPTY.all}</p>;
  return (
    <>
      {err && <p className="ops-err" role="alert">{err}</p>}
      <ul className="ops-course-rows">
        {shown.map(r => (
          <li key={r.id} className="ops-course-row">
            <span className="thumb" aria-hidden="true">{r.cover ? <img src={r.cover} alt="" width="72" height="48" loading="lazy" /> : <small>No cover</small>}</span>
            <span className="body">
              <a className="ttl" href={`/ops/programs/library/${r.id}`}>{r.title}</a>
              <span className="sub">{[r.programme, r.bucket === 'new' && r.next ? `starts ${day(r.next + 'T12:00:00Z')}` : '', r.bucket === 'new' ? (r.missing ? `${r.missing} thing${r.missing === 1 ? '' : 's'} missing` : 'ready to publish') : ''].filter(Boolean).join(' · ')}</span>
              {r.bucket === 'changed' && r.changed.length > 0 && <span className="sub why">Changed: {r.changed.join(', ')}</span>}
            </span>
            <span className="where">
              <span><small>Website</small><span className={`ops-status ${r.website.cls}`}>{r.website.word}</span></span>
              <span><small>Member Library</small><span className={`ops-status ${r.library.cls}`}>{r.library.word}</span></span>
              <span><small>Circle</small><span className={`ops-status ${r.circle.cls}`}>{r.circle.word}</span></span>
            </span>
            <span className="acts">
              <a className="btn primary" href={`/ops/programs/library/${r.id}`}>Open</a>
              {r.bucket === 'new' && <button className="btn ghost" onClick={() => act('skip', r.id)}>Set aside</button>}
              {r.bucket === 'skipped' && <button className="btn ghost" onClick={() => act('unskip', r.id)}>Bring back</button>}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

export function AccessMap({ paywalls }) {
  const [vals, setVals] = useState(() => Object.fromEntries(paywalls.map(p => [p.id, { access: p.access || '', requires: p.requires || '', unlock_note: p.unlock_note || '' }])));
  const [saved, setSaved] = useState(''), [err, setErr] = useState('');
  if (!paywalls.length) return null;
  const unmapped = paywalls.filter(p => !vals[p.id].access).length;
  async function save(p) {
    setErr('');
    try { await call({ action: 'map', circle_id: p.id, title: p.title, ...vals[p.id] }); setSaved(p.id); } catch (e) { setErr(e.message); }
  }
  const set = (id, k, v) => { setSaved(''); setVals(s => ({ ...s, [id]: { ...s[id], [k]: v } })); };
  return (
    <section className="ops-panel" aria-labelledby="map-h">
      <h2 id="map-h">Access map</h2>
      <p className="ops-help">Which Circle paywall unlocks which access level on the site. {unmapped ? <b>{unmapped} still need{unmapped === 1 ? 's' : ''} a mapping.</b> : 'All mapped.'}</p>
      {err && <p className="ops-err" role="alert">{err}</p>}
      <ul className="ops-map">
        {paywalls.map(p => (
          <li key={p.id}>
            <span className="n">{p.title} <small className="mono">#{p.id}</small></span>
            <label className="sr" htmlFor={`a-${p.id}`}>Access for {p.title}</label>
            <select id={`a-${p.id}`} value={vals[p.id].access} onChange={e => set(p.id, 'access', e.target.value)}>
              <option value="">Needs a mapping</option>
              {ACCESS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
            <label className="chk"><input type="checkbox" checked={vals[p.id].requires === 'year_long'} onChange={e => set(p.id, 'requires', e.target.checked ? 'year_long' : '')} /> Year-long students only</label>
            {vals[p.id].requires === 'year_long' && <input aria-label="Unlock note" placeholder="Unlock note, e.g. Opens when your year begins" value={vals[p.id].unlock_note} onChange={e => set(p.id, 'unlock_note', e.target.value)} />}
            <button className="btn ghost" onClick={() => save(p)}>{saved === p.id ? 'Saved' : 'Save'}</button>
          </li>
        ))}
      </ul>
    </section>
  );
}
