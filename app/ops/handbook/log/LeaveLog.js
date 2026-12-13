'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { KINDS, AREAS } from '@/lib/ops/leavemath';

const day = d => /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : '';

// One entry's words: used to add a new one and (for the interim lead and directors) to edit one
function EntryForm({ start, lead, onDone, onCancel, save, label }) {
  const [f, setF] = useState(start), [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  const set = k => e => setF(x => ({ ...x, [k]: e.target.value }));
  const go = async e => { e.preventDefault(); setBusy(true); setMsg(''); const err = await save(f); setBusy(false); if (err) setMsg(err); else onDone(); };
  return (
    <form className="ops-form ll-form" onSubmit={go}>
      <div className="row">
        <label>What kind<select value={f.kind} onChange={set('kind')}>{KINDS.map(k => <option key={k}>{k}</option>)}</select></label>
        <label>Area<select value={f.area} onChange={set('area')}>{AREAS.map(k => <option key={k}>{k}</option>)}</select></label>
        <label>Who<input value={f.who} onChange={set('who')} /></label>
        <label>When<input type="date" value={f.when} onChange={set('when')} /></label>
        {lead && <label>Cost, if any<input inputMode="decimal" value={f.cost} onChange={set('cost')} placeholder="0" /></label>}
      </div>
      <label>What, in a line<input value={f.what} onChange={set('what')} maxLength={200} required /></label>
      <label>More detail, if it helps<textarea rows={3} value={f.detail} onChange={set('detail')} /></label>
      <div className="bar"><button className="chip primary" disabled={busy}>{busy ? 'Saving…' : label}</button>
        {onCancel && <button type="button" className="chip" onClick={onCancel}>Cancel</button>}{msg && <span className="hint" role="alert">{msg}</span>}</div>
    </form>);
}

export default function LeaveLog({ entries, lead, me, today }) {
  const router = useRouter();
  const [adding, setAdding] = useState(false), [editing, setEditing] = useState(''), [err, setErr] = useState('');
  const call = async body => { const r = await fetch('/api/ops/leavelog', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const j = await r.json().catch(() => ({})); if (!r.ok) return j.error || 'That didn’t work. Try again shortly.'; router.refresh(); return ''; };
  const blank = { kind: 'Decision', area: 'Programs', who: me, when: today, what: '', detail: '', cost: '' };
  return (
    <div className="ll">
      {adding ? <EntryForm start={blank} lead={lead} label="Add to the log" onCancel={() => setAdding(false)} onDone={() => setAdding(false)} save={f => call({ action: 'add', entry: f })} />
        : <button className="chip primary" onClick={() => setAdding(true)}>+ Add an entry</button>}
      {err && <p className="hint" role="alert">{err}</p>}
      {entries.length === 0 && <p className="ops-empty">Nothing here yet.</p>}
      <ul className="ll-list">{entries.map(e => (
        <li key={e.id} className={e.status === 'Done' ? 'done' : ''}>
          {editing === e.id ? <EntryForm start={{ kind: e.kind, area: e.area, who: e.who, when: e.when, what: e.what, detail: e.detail, cost: e.cost || '' }} lead label="Save changes" onCancel={() => setEditing('')} onDone={() => setEditing('')}
              save={f => call({ action: 'edit', id: e.id, entry: f, before: { what: e.what, detail: e.detail, kind: e.kind, area: e.area, status: e.status } })} />
            : (<>
              <div className="t"><span className={e.kind === 'Waiting for Jake' ? 'll-kind wait' : 'll-kind'}>{e.kind}</span> <b>{e.what}</b>{e.status === 'Done' && <span className="ll-done"> · done{e.closed_by ? ` by ${e.closed_by}` : ''}</span>}
                {e.detail && <p>{e.detail}</p>}
                <small>{[e.area, e.who, day(e.when), lead && e.cost ? `$${e.cost}` : ''].filter(Boolean).join(' · ')}</small></div>
              <div className="acts">
                {e.can.close && <button className="chip" onClick={async () => setErr(await call({ action: e.status === 'Done' ? 'reopen' : 'close', id: e.id, before: { status: e.status } }))}>{e.status === 'Done' ? 'Reopen' : 'Mark done'}</button>}
                {e.can.edit && <button className="chip" onClick={() => setEditing(e.id)}>Edit</button>}
              </div></>)}
        </li>))}</ul>
    </div>);
}
