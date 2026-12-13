'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

const post = async body => {
  const res = await fetch('/api/ops/person-email', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  const j = await res?.json().catch(() => ({}));
  return res?.ok ? j : { error: j?.error || 'Couldn’t reach Ops. Try again.' };
};

// The person's email with a Change link (directors and the GM). Type the new address, Check shows everything that will move
// (and whether it folds this record into someone already there), then Change it does it and opens the record at its new address.
export default function ChangeEmail({ email, name }) {
  const router = useRouter();
  const [open, setOpen] = useState(false), [to, setTo] = useState(''), [plan, setPlan] = useState(null), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const reset = () => { setOpen(false); setTo(''); setPlan(null); setErr(''); };
  const check = async e => {
    e.preventDefault(); setBusy(true); setErr('');
    const j = await post({ action: 'preview', from: email, to }); setBusy(false);
    if (j.error) return setErr(j.error);
    setPlan(j);
  };
  const go = async () => {
    setBusy(true); setErr('');
    const j = await post({ action: 'change', from: email, to: plan.to }); setBusy(false);
    if (j.error) return setErr(j.error);
    router.push(`/ops/staff/${encodeURIComponent(j.to)}`); router.refresh();
  };
  if (!open) return <><a href={`mailto:${email}`}>{email}</a> <button type="button" className="chip" onClick={() => setOpen(true)}>Change</button></>;
  return (
    <div className="ops-edit ce-box">
      {!plan ? (
        <form onSubmit={check}>
          <label className="ce-title" htmlFor="ce-to">New email for {name || email}</label>
          <input id="ce-to" type="email" required autoFocus value={to} onChange={e => setTo(e.target.value)} placeholder="name@example.com" />
          <p className="ops-meta">Now {email}. Next you’ll see everything that moves before anything changes.</p>
          <span className="acts"><button className="chip primary" disabled={busy || !to.trim()}>{busy ? 'Checking…' : 'Check'}</button><button type="button" className="chip" onClick={reset}>Cancel</button></span>
        </form>
      ) : (
        <div>
          <p className="ce-title">{email} → {plan.to}</p>
          {plan.merge && <p className="ops-note">{plan.mergeName || plan.to} is already in Ops under {plan.to}. This record will be folded into theirs, so they become one person.</p>}
          {plan.places.length ? (
            <ul className="pg-ready">{plan.places.map(p => <li key={p.key}><span>{p.label}{p.note ? <small className="ops-meta"> · {p.note}</small> : null}</span><span className="pg-gap">{p.count}</span></li>)}</ul>
          ) : <p className="ops-empty">Nothing in Ops is filed under {email}.</p>}
          <p className="ops-meta">Gusto and Kit keep the old address: change it there too if they use it.</p>
          <span className="acts">
            {plan.places.length > 0 && <button type="button" className="chip primary" disabled={busy} onClick={go}>{busy ? 'Changing…' : plan.merge ? 'Merge and change email' : 'Change email'}</button>}
            <button type="button" className="chip" disabled={busy} onClick={() => setPlan(null)}>Back</button>
            <button type="button" className="chip" disabled={busy} onClick={reset}>Cancel</button>
          </span>
        </div>
      )}
      {err && <p className="hint err" role="alert">{err}</p>}
    </div>
  );
}
