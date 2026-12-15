'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { CIRCLE_HOMES } from '@/lib/ops/library';

// Program page › Course Library & Circle (Dec 15 2026): the program's Course Library entry (one form for the website card, the member
// Library and Circle). Here: whether it lives in Circle as a course or a space, what's still missing, and a way in to the form.
async function call(body) {
  const res = await fetch('/api/ops/library', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  const j = await res?.json().catch(() => ({}));
  if (!res?.ok) throw new Error(j?.error || 'Couldn’t do that. Try again.');
  return j;
}

export function CircleHome({ id, initial = '' }) {
  const [v, setV] = useState(initial), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  // shown at once, put back if the save fails
  const pick = async k => { const was = v; setV(k); setBusy(true); setMsg(''); try { await call({ action: 'save', id, changes: { circle_home: k } }); setMsg('Saved.'); } catch (e) { setV(was); setMsg(e.message); } setBusy(false); };
  return (
    <fieldset className="pg-home" aria-label="In Circle, this program is">
      <legend>In Circle, this program is</legend>
      {CIRCLE_HOMES.map(([k, label, help]) => (
        <label key={k} className={`pg-home-opt${v === k ? ' on' : ''}`}>
          <input type="radio" name={`home-${id}`} value={k} checked={v === k} disabled={busy} onChange={() => pick(k)} />
          <span><b>{label}</b><span className="sub">{help}</span></span>
        </label>))}
      {msg && <span className="hint" role="status">{msg}</span>}
    </fieldset>
  );
}

export function MakeEntry({ series, title, track, teachers, start }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  const go = async () => { if (busy) return; setBusy(true); setMsg(''); try { await call({ action: 'entry_for', series, title, track, teachers, start }); router.refresh(); } catch (e) { setMsg(e.message); setBusy(false); } };
  return <p><button type="button" className="chip primary" disabled={busy} onClick={go}>{busy ? 'Making it…' : 'Make its Course Library entry'}</button>{msg && <span className="hint" role="alert"> {msg}</span>}</p>;
}
