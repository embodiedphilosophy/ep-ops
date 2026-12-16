'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

const post = async body => {
  const res = await fetch('/api/ops/program', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  return { ok: !!res?.ok, j: (await res?.json().catch(() => ({}))) || {} };
};

// mode "parent": on a program's own page, which program it is a part of. mode "add": on a program that holds parts, add one.
// mode "take": take one part back out. Only the link changes; sessions, dates and teachers stay exactly where they are.
export default function PartPick({ mode, series, current = '', options = [], label = '' }) {
  const router = useRouter();
  const [v, setV] = useState(current), [name, setName] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const run = async body => {
    setBusy(true); setMsg('');
    const r = await post(body); setBusy(false);
    if (r.ok) router.refresh(); else setMsg(r.j.error || 'Couldn’t save that.');
  };
  if (mode === 'take') return <button type="button" className="pt-take" disabled={busy} onClick={() => run({ action: 'partof', series, parent: '' })}>Take out{msg && ` (${msg})`}</button>;
  if (mode === 'add') return (
    <div className="pt-add"><select aria-label="Add a program as a part" value={v} onChange={e => setV(e.target.value)}><option value="">Add a program as a part…</option>{options.map(o => <option key={o.key} value={o.key}>{o.title}</option>)}</select>
      <button type="button" className="ph-sbtn" disabled={busy || !v} onClick={() => run({ action: 'partof', series: v, parent: series })}>Add</button>{msg && <span role="alert">{msg}</span>}</div>);
  return (
    <div className="pt-partof"><span>{current ? <>Part of <b>{label}</b></> : 'On its own'}</span>
      <select aria-label="Which program this is a part of" value={v} onChange={e => setV(e.target.value)}><option value="">On its own</option>{options.map(o => <option key={o.key} value={o.key}>Part of {o.title}</option>)}<option value="__new__">+ A new program…</option></select>
      {v === '__new__' && <input aria-label="Name of the new program" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Wisdom School 2026" maxLength={120} />}
      <button type="button" className="ph-sbtn" disabled={busy || (v === '__new__' ? !name.trim() : v === current)} onClick={async () => {
        if (v !== '__new__') return run({ action: 'partof', series, parent: v });
        setBusy(true); setMsg('');
        const made = await post({ action: 'container', name });
        if (!made.ok || !made.j.series) { setBusy(false); return setMsg(made.j.error || 'Couldn’t make it.'); }
        setBusy(false); run({ action: 'partof', series, parent: made.j.series });
      }}>Save</button>{msg && <span role="alert">{msg}</span>}</div>);
}
