'use client';
import { useId, useState } from 'react';

// Who teaches, as name chips: × takes a name off, the box adds one (pick from the list or type a new name, then Enter).
// value / onChange carry the sheet's comma-separated "Teachers & Hosts" text, so nothing about how it is saved changes.
// A name that isn't in the faculty list yet asks for their email right here, adds them as a teacher (the Team tab, so
// reminders and sign-in find them) and can send their onboarding email; ✉ on a chip sends a teacher's onboarding email.
const split = s => String(s || '').split(',').map(x => x.trim()).filter(Boolean);
const EMAIL = /^[^\s@,]+@[^\s@,]+\.[a-z]{2,}$/i;
async function post(body) {
  const res = await fetch('/api/ops/faculty', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  const j = await res?.json().catch(() => ({}));
  return res?.ok ? j : { error: j?.error || 'Couldn’t reach the dashboard. Try again.', noEmail: !!j?.noEmail };
}

export default function FacultyPicker({ value, onChange, names = [], placeholder = 'Add a teacher', disabled = false, label = 'Faculty' }) {
  const list = useId();
  const [draft, setDraft] = useState('');
  const [added, setAdded] = useState([]); // people added from here, so they stop counting as new
  const [fresh, setFresh] = useState(null); // { name, email } waiting for an email address
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  const chosen = split(value);
  const known = [...names, ...added];
  const isKnown = n => known.some(k => k.toLowerCase() === n.toLowerCase() || k.split(' ')[0].toLowerCase() === n.toLowerCase());
  const add = raw => {
    const n = String(raw || '').trim();
    setDraft('');
    if (!n || chosen.some(c => c.toLowerCase() === n.toLowerCase())) return;
    onChange([...chosen, n].join(', '));
    if (!isKnown(n) && !EMAIL.test(n)) { setFresh({ name: n, email: '' }); setMsg(''); }
  };
  const remove = n => { onChange(chosen.filter(c => c !== n).join(', ')); if (fresh?.name === n) setFresh(null); };
  const addPerson = async onboard => {
    if (!EMAIL.test(fresh.email.trim())) return setMsg('A valid email address, please.');
    setBusy(true); setMsg('');
    const j = await post({ action: 'addPerson', name: fresh.name, email: fresh.email.trim(), type: 'teacher', onboard });
    setBusy(false);
    if (j.error) return setMsg(j.error);
    setAdded(a => [...a, fresh.name]); setFresh(null);
    setMsg(`${j.message} Save the session so their reminders go to them.`);
  };
  const onboard = async n => {
    if (!confirm(`Send ${n} their onboarding email? It signs them in to their faculty dashboard to set up their profile.`)) return;
    setBusy(true); setMsg('');
    const j = await post({ action: 'onboardName', name: n });
    setBusy(false);
    // Someone on the session the dashboard has no address for: ask for it here, then set them up and send it
    if (j.noEmail) { setFresh({ name: n, email: '', missing: true }); return setMsg(''); }
    setMsg(j.error || j.message);
  };
  return (
    <div className="fp-wrap">
      <div className="fp" role="group" aria-label={label}>
        {chosen.map(n => (
          <span key={n} className="fp-chip">{n}
            {!disabled && <button type="button" className="fp-mail" onClick={() => onboard(n)} disabled={busy} aria-label={`Send ${n} their onboarding email`} title="Send their onboarding email">✉</button>}
            {!disabled && <button type="button" onClick={() => remove(n)} aria-label={`Take ${n} off`}>×</button>}
          </span>))}
        {!disabled && <input list={list} value={draft} placeholder={chosen.length ? '+ Add' : placeholder} aria-label={`${label}: add a teacher`}
          onChange={e => { const v = e.target.value; if (known.includes(v)) add(v); else setDraft(v); }}
          onKeyDown={e => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(draft); } else if (e.key === 'Backspace' && !draft && chosen.length) remove(chosen.at(-1)); }}
          onBlur={() => draft && add(draft)} />}
        <datalist id={list}>{known.filter(n => !chosen.includes(n)).map(n => <option key={n} value={n} />)}</datalist>
      </div>
      {fresh && !disabled && (
        <div className="fp-new" role="group" aria-label={`Add ${fresh.name} to the faculty`}>
          <span className="hint"><b>{fresh.name}</b> {fresh.missing || isKnown(fresh.name) ? 'has no email address here yet' : 'is new to us'}. Add their email to set them up as a teacher (so they can sign in and get their reminders):</span>
          <input type="email" value={fresh.email} placeholder="name@example.com" aria-label={`${fresh.name}’s email`} disabled={busy}
            onChange={e => setFresh(f => ({ ...f, email: e.target.value }))} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addPerson(false); } }} />
          <button type="button" className="chip primary" disabled={busy} onClick={() => addPerson(true)}>{busy ? 'Adding…' : 'Add and send onboarding email'}</button>
          <button type="button" className="chip" disabled={busy} onClick={() => addPerson(false)}>Just add</button>
          <button type="button" className="chip" disabled={busy} onClick={() => setFresh(null)}>Not now</button>
        </div>)}
      {msg && <span className="hint fp-msg" role="status">{msg}</span>}
    </div>);
}
