'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { KINDS } from '@/lib/ops/moments';

const post = async body => {
  const res = await fetch('/api/ops/program', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  return { ok: !!res?.ok, j: (await res?.json().catch(() => ({}))) || {} };
};

// Tidy up: attach an event to the program it belongs to (mode "attach"), or take it back out ("take"). Only a note changes; the event is untouched.
export default function MomentPick({ mode = 'attach', sid, options = [], program = '', kind = 'other' }) {
  const router = useRouter();
  const [p, setP] = useState(program), [k, setK] = useState(kind), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const run = async body => { setBusy(true); setMsg(''); const r = await post(body); setBusy(false); if (r.ok) router.refresh(); else setMsg(r.j.error || 'Couldn’t save that.'); };
  if (mode === 'take') return <button type="button" className="pt-take" disabled={busy} onClick={() => run({ action: 'unmoment', sid })}>Take out{msg && ` (${msg})`}</button>;
  return (
    <div className="tu-pick">
      <select aria-label="Which program it belongs to" value={p} onChange={e => setP(e.target.value)}><option value="">Belongs to…</option>{options.map(o => <option key={o.key} value={o.key}>{o.title}</option>)}</select>
      <select aria-label="What kind of event it is" value={k} onChange={e => setK(e.target.value)}>{KINDS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
      <button type="button" className="ph-sbtn" disabled={busy || !p} onClick={() => run({ action: 'moment', sid, program: p, kind: k })}>Attach</button>{msg && <span role="alert">{msg}</span>}
    </div>);
}
