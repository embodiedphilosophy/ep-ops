'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

// A program made of parts, edited where you see it: make a new part on the spot, and move an event into a part (or back up to the program).
// Only links change: an event's note says which program it belongs to; a part is a program with no sessions of its own. The schedule is untouched.
const post = async body => {
  const res = await fetch('/api/ops/program', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  return { ok: !!res?.ok, j: (await res?.json().catch(() => ({}))) || {} };
};

// "New part": a name, then Make it. The part starts empty, inside this program.
export function NewPart({ parent }) {
  const router = useRouter();
  const [name, setName] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const go = async () => { setBusy(true); setMsg(''); const r = await post({ action: 'container', name, parent }); setBusy(false); if (r.ok) { setName(''); router.refresh(); } else setMsg(r.j.error || 'Couldn’t make that part.'); };
  return (
    <div className="tu-pick pc-newpart">
      <input aria-label="Name of the new part" value={name} onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && name.trim()) go(); }} placeholder="New part, e.g. Monthly Lectures" maxLength={120} />
      <button type="button" className="ph-sbtn" disabled={busy || !name.trim()} onClick={go}>{busy ? 'Making…' : 'Make part'}</button>{msg && <span role="alert"> {msg}</span>}
    </div>);
}

// "Move to…": the event goes into another part of this program, or back up to the program itself. It keeps its kind.
export function MoveEvent({ sid, kind, current, options }) {
  const router = useRouter();
  const [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const go = async program => { if (!program || program === current) return; setBusy(true); setMsg(''); const r = await post({ action: 'moment', sid, program, kind: kind || 'other' }); setBusy(false); if (r.ok) router.refresh(); else setMsg(r.j.error || 'Couldn’t move it.'); };
  const others = options.filter(o => o.key !== current);
  if (!others.length) return null;
  return (
    <span className="pc-move">
      <select aria-label="Move this event to" value="" disabled={busy} onChange={e => go(e.target.value)}>
        <option value="">{busy ? 'Moving…' : 'Move to…'}</option>{others.map(o => <option key={o.key} value={o.key}>{o.title}</option>)}
      </select>{msg && <span role="alert"> {msg}</span>}
    </span>);
}
