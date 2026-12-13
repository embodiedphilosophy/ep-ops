'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

// Settings → Team and roles → Away: who is away, until when, who covers, and what to do in an emergency. Today shows it to everyone while it is on.
export default function AwaySettings({ initial }) {
  const router = useRouter();
  const [f, setF] = useState({ active: /^(true|yes|on)$/i.test(initial.active || ''), who: initial.who || '', from: initial.from || '', until: initial.until || '', possibly_until: initial.possibly_until || '', covering: initial.covering || '', rule: initial.rule || '' });
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  const set = k => e => setF(x => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const save = async e => {
    e.preventDefault(); setBusy(true); setMsg('');
    const r = await fetch('/api/ops/away', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(f) });
    const j = await r.json().catch(() => ({})); setBusy(false);
    if (!r.ok) return setMsg(j.error || 'That didn’t work. Try again shortly.');
    setMsg('Saved. Today shows it to everyone while it is on.'); router.refresh();
  };
  return (
    <form className="ops-form" onSubmit={save}>
      <p className="ops-meta">When this is on, Today shows a short banner to everyone and gives the person covering the week’s standing duties. Waiting-for-Jake items stay out of the director’s Today until it ends.</p>
      <label className="row"><input type="checkbox" checked={f.active} onChange={set('active')} /> <b>Someone is away</b></label>
      <label>Who is away<input value={f.who} onChange={set('who')} placeholder="Jacob Kyle" /></label>
      <div className="row"><label>From<input type="date" value={f.from} onChange={set('from')} /></label>
        <label>Until<input type="date" value={f.until} onChange={set('until')} /></label>
        <label>Possibly until<input type="date" value={f.possibly_until} onChange={set('possibly_until')} /></label></div>
      <label>Who is covering<input value={f.covering} onChange={set('covering')} placeholder="Matt Bramble" /></label>
      <label>The emergency rule (shown to the team, in your words)<textarea rows={4} value={f.rule} onChange={set('rule')} /></label>
      <div className="bar"><button className="chip primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>{msg && <span className="hint" role="status">{msg}</span>}</div>
    </form>);
}
