'use client';
import { useState } from 'react';

// Program Details › Tiers: what each way of joining holds (Wisdom School; Wisdom School Plus, which adds the Library). A record of what was decided,
// saved on the program's entry in Ops: prices and Circle access stay where they are set now.
const blank = { name: '', price: '', includes: '' };
export default function Tiers({ series, start = [], suggest = [], updated = '', editable }) {
  const [rows, setRows] = useState(start.length ? start : suggest), [upd, setUpd] = useState(updated), [msg, setMsg] = useState(''), [dirty, setDirty] = useState(!start.length && suggest.length > 0), [busy, setBusy] = useState(false);
  const set = (i, k, v) => { setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r))); setDirty(true); setMsg(''); };
  const save = async () => {
    setBusy(true); setMsg('');
    const r = await fetch('/api/ops/program', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'tiers', series, tiers: rows, before: upd }) }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    setBusy(false);
    if (!r?.ok) return setMsg(j?.error || 'Couldn’t save. Try again.');
    setUpd(j.updated_at); setRows(j.tiers); setDirty(false); setMsg('Saved');
  };
  return (
    <section className="pf-panel pc-promo tr"><h2>Tiers</h2>
      <p className="pc-note">What each way of joining holds. This records what you’ve decided; prices and Circle access stay where they are set now.{!start.length && suggest.length > 0 && ' This is a starting point: nothing is saved until you press Save.'}</p>
      {rows.map((t, i) => (
        <div key={i} className="tr-row">
          <input className="pf-in" aria-label={`Tier ${i + 1} name`} placeholder="Name, such as Wisdom School Plus" value={t.name} disabled={!editable} onChange={e => set(i, 'name', e.target.value)} />
          <input className="pf-in tr-price" aria-label={`Tier ${i + 1} price`} placeholder="Price, such as $497 a year" value={t.price} disabled={!editable} onChange={e => set(i, 'price', e.target.value)} />
          <textarea className="pf-in" rows={2} aria-label={`What tier ${i + 1} includes`} placeholder="What it includes" value={t.includes} disabled={!editable} onChange={e => set(i, 'includes', e.target.value)} />
          {editable && <button type="button" className="pk-x" onClick={() => { setRows(rows.filter((_, j) => j !== i)); setDirty(true); }}>Remove</button>}
        </div>))}
      {editable && <div className="tr-acts"><button type="button" className="pf-add" onClick={() => { setRows([...rows, { ...blank }]); setDirty(true); }}>+ Add a tier</button>
        <button type="button" className="pk-send" disabled={busy || !dirty} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
        <span className="pf-saved" role="status" aria-live="polite">{msg || (dirty ? 'Not saved yet' : '')}</span></div>}
    </section>);
}
