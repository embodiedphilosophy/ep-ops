'use client';
import { useState } from 'react';

// Directors: which revenue the floor asks for. The bare minimum covers the running costs; the target also covers the loan, tax and owner draw. Saved on the Change Log.
export default function FloorBasis({ basis }) {
  const [v, setV] = useState(basis), [msg, setMsg] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const save = async next => {
    setV(next); setBusy(true); setErr(''); setMsg('');
    try {
      const r = await fetch('/api/ops/forecast', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'saveFloorBasis', basis: next }) }), j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'That didn’t save. Try again in a moment.');
      setMsg(j.changed ? 'Saved. Reload the page to see the floor use it.' : 'Nothing changed.');
    } catch (x) { setErr(x.message); setV(basis); } finally { setBusy(false); }
  };
  return (
    <div className="fc-basis" role="group" aria-label="What the floor asks for">
      <span className="fc-sub">The floor asks for:</span>
      {[['bare', 'The bare minimum (running costs)'], ['target', 'The target (everything)']].map(([k, l]) => <button key={k} type="button" className={`fc-pick${v === k ? ' on' : ''}`} aria-pressed={v === k} disabled={busy} onClick={() => v !== k && save(k)}>{l}</button>)}
      {err && <p className="hint err" role="alert">{err}</p>}{msg && <p className="hint" role="status">{msg}</p>}
    </div>);
}
