'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

// Tasks & Workflows › All tasks: add a kind of program, and move programs between kinds (app/api/ops/task-groups, lib/ops/taskgroups.js).
// A grouping for tasks only: the Master Schedule's tracks don't change.
async function post(body) {
  const res = await fetch('/api/ops/task-groups', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  const j = await res?.json().catch(() => ({}));
  return { ok: !!res?.ok, j: j || {} };
}

// "+ New kind" at the foot of the list of kinds
export function NewKind({ base }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  if (!open) return <button type="button" className="wf-newkind" onClick={() => { setName(''); setErr(''); setOpen(true); }}>+ New kind</button>;
  const save = async e => {
    e.preventDefault();
    setBusy(true); setErr('');
    const r = await post({ action: 'add-kind', name });
    setBusy(false);
    if (!r.ok) return setErr(r.j.error || 'Couldn’t add it. Try again.');
    // A full load, so the list on the left reads the new kind
    window.location.assign(`${base}${base.includes('?') ? '&' : '?'}kind=${encodeURIComponent(r.j.code)}`);
  };
  return (
    <form className="wf-newkind-form" onSubmit={save}>
      <input aria-label="Name of the new kind" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Seasonal Sādhana" maxLength={60} autoFocus disabled={busy}
        onKeyDown={e => { if (e.key === 'Escape') setOpen(false); }} />
      <div className="row">
        <button type="submit" className="chip primary" disabled={busy || !name.trim()}>{busy ? 'Adding…' : 'Add'}</button>
        <button type="button" className="chip" disabled={busy} onClick={() => setOpen(false)}>Cancel</button>
      </div>
      {err && <span className="pg-zoom-msg err" role="alert">{err}</span>}
    </form>
  );
}

// The programs in the kind picked on the left, each with where it sits; and the programs in other kinds, to bring one in.
// here: [{ key, name, dates, sessions, track }]; others: the same with `kindName`; kinds: [{ key, name }]; kind: the one picked
export function ProgramMover({ kind, kindName, here, others, kinds, edit }) {
  const router = useRouter();
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [bring, setBring] = useState('');
  const move = async (key, to) => {
    setBusy(key); setErr('');
    const r = await post({ action: 'assign', key, kind: to });
    setBusy('');
    if (!r.ok) return setErr(r.j.error || 'Couldn’t move it. Try again.');
    setBring(''); router.refresh();
  };
  return (
    <details className="tg-programs" open={here.length === 0 || undefined}>
      <summary>Programs in {kindName} <span className="n">{here.length}</span></summary>
      <p className="hint">Programs coming up, each with its sessions. Moving one only changes where its tasks are grouped here; its track on the Master Schedule stays as it is.</p>
      {here.length === 0 && <p className="ops-empty">None yet{edit ? '. Bring one in below.' : '.'}</p>}
      <ul className="tg-list">
        {here.map(p => (
          <li key={p.key}>
            <span><b>{p.name}</b><span className="meta"> · {p.dates} · {p.sessions === 1 ? '1 session' : `${p.sessions} sessions`}</span></span>
            {edit && (
              <select aria-label={`Kind for ${p.name}`} value={kind} disabled={!!busy} onChange={e => move(p.key, e.target.value)}>
                {kinds.map(k => <option key={k.key} value={k.key}>{k.key === p.track && k.key !== kind ? `${k.name} (its track)` : k.name}</option>)}
              </select>
            )}
          </li>
        ))}
      </ul>
      {edit && others.length > 0 && (
        <div className="tg-bring">
          <select aria-label={`Bring a program into ${kindName}`} value={bring} disabled={!!busy} onChange={e => setBring(e.target.value)}>
            <option value="">Bring a program into {kindName}…</option>
            {[...new Set(others.map(o => o.kindName))].map(g => (
              <optgroup key={g} label={g}>{others.filter(o => o.kindName === g).map(o => <option key={o.key} value={o.key}>{o.name} · {o.dates}</option>)}</optgroup>
            ))}
          </select>
          <button type="button" className="chip" disabled={!bring || !!busy} onClick={() => move(bring, kind)}>{busy && busy === bring ? 'Moving…' : 'Move here'}</button>
        </div>
      )}
      {err && <span className="pg-zoom-msg err" role="alert">{err}</span>}
    </details>
  );
}
