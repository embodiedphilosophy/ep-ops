'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { KINDS } from '@/lib/ops/moments';

const post = async body => {
  const res = await fetch('/api/ops/program', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  return { ok: !!res?.ok, j: (await res?.json().catch(() => ({}))) || {} };
};
const NEW = '__new__';

// Tidy up: attach an event to the program it belongs to (mode "attach"), or take it back out ("take"). Only a note changes; the event is untouched.
// Either list can be added to on the spot: "A new program…" (a program with no sessions of its own, which events and parts can belong to) and
// "A new type…" (kept in the list for next time). kinds: the types staff have added, [id, label].
export default function MomentPick({ mode = 'attach', sid, options = [], program = '', kind = 'other', kinds = [] }) {
  const router = useRouter();
  const [p, setP] = useState(program), [k, setK] = useState(kind), [np, setNp] = useState(''), [nk, setNk] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const run = async body => { setBusy(true); setMsg(''); const r = await post(body); setBusy(false); if (r.ok) router.refresh(); else setMsg(r.j.error || 'Couldn’t save that.'); };
  if (mode === 'take') return <button type="button" className="pt-take" disabled={busy} onClick={() => run({ action: 'unmoment', sid })}>Take out{msg && ` (${msg})`}</button>;
  const ready = (p === NEW ? np.trim() : p) && (k !== NEW || nk.trim());
  return (
    <div className="tu-pick">
      <select aria-label="Which program it belongs to" value={p} onChange={e => setP(e.target.value)}><option value="">Belongs to…</option>{options.map(o => <option key={o.key} value={o.key}>{o.title}</option>)}<option value={NEW}>+ A new program…</option></select>
      {p === NEW && <input aria-label="Name of the new program" value={np} onChange={e => setNp(e.target.value)} placeholder="e.g. Wisdom School 2027" maxLength={120} />}
      <select aria-label="What kind of event it is" value={k} onChange={e => setK(e.target.value)}>{[...KINDS, ...kinds].map(([v, t]) => <option key={v} value={v}>{t}</option>)}<option value={NEW}>+ A new type…</option></select>
      {k === NEW && <input aria-label="Name of the new event type" value={nk} onChange={e => setNk(e.target.value)} placeholder="e.g. Welcome call" maxLength={40} />}
      <button type="button" className="ph-sbtn" disabled={busy || !ready} onClick={() => run({ action: 'moment', sid, ...(p === NEW ? { new_program: np } : { program: p }), ...(k === NEW ? { new_kind: nk } : { kind: k }) })}>Attach</button>{msg && <span role="alert">{msg}</span>}
    </div>);
}
