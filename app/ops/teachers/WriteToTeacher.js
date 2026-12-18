'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { LETTERS, fillLetter } from '@/lib/ops/inviteletters';

// Teacher Outreach › Write to a teacher: the informal first email, before any formal invitation. Pick the program, start from one of the
// pre-written letters (they fill in the name, program and dates) and change anything. It goes from team@, or from Jacob's or Floss's own
// Gmail (senders), with nothing for them to click; their reply lands on the conversation either way, and the formal invitation (fee,
// agreement, Yes) is sent from there once they're interested.
// A program with several sessions (Dec 18 2026) can be offered whole or one session at a time, so each module can have its own teacher:
// the program is chosen first, then which session (or the whole program). An invitation to one session puts its teacher on that session only.
// a session's own name, with its program's in front unless it already says it ("Open Session 2", not "Open Session 1: Open Session 2")
export const partTitle = (o, p) => (p.title.toLowerCase().startsWith(o.title.replace(/\s+\d+$/, '').toLowerCase()) ? p.title : `${o.title}: ${p.title}`);
export const findOffering = (offerings, key) => {
  for (const o of offerings) { if (o.key === key) return o; const p = (o.parts || []).find(x => x.key === key); if (p) return { key, title: partTitle(o, p), dates: [p.date] }; }
  return null;
};
const programOf = (offerings, key) => offerings.find(o => o.key === key || (o.parts || []).some(x => x.key === key))?.key || '';

export function WriteToTeacher({ offerings, forOffering = '', prefill, me = '', meEmail = '', senders = [] }) {
  const router = useRouter();
  const start = findOffering(offerings, forOffering) ? forOffering : '';
  const own = senders.find(s => !s.team && s.email === String(meEmail).toLowerCase());
  const [f, setF] = useState({ name: prefill?.name || '', email: prefill?.email || '', offering: start, letter: LETTERS[0].key, from: own?.email || senders.find(s => s.team)?.email || '' });
  // the letter is signed by whoever it goes from: the person, or (from the team) whoever is writing
  const signer = x => { const s = senders.find(y => y.email === x.from); return s && !s.team ? s.name : me; };
  const fresh = (x = f) => { const o = findOffering(offerings, x.offering); return fillLetter(LETTERS.find(l => l.key === x.letter) || LETTERS[0], { name: x.name, program: o?.title || '', dates: o?.dates || [], me: signer(x) }); };
  const [mail, setMail] = useState(() => fresh());
  const [edited, setEdited] = useState(false);
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [sent, setSent] = useState(null);
  // Already agreed by email or in person (Dec 18 2026, Jake): skip the first email and the invitation, record the yes, and go straight to their onboarding
  const [mode, setMode] = useState('write'), [fee, setFee] = useState({ fee: '', fee_unit: 'session' });
  const agreed = async e => {
    e.preventDefault(); setBusy(true); setErr('');
    const res = await fetch('/api/ops/faculty', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'agreed', name: f.name, email: f.email, offering: f.offering, ...fee }) }).catch(() => null);
    const j = await res?.json().catch(() => ({})) || {};
    if (!res?.ok) { setBusy(false); return setErr(j.error || 'Couldn’t record it. Try again.'); }
    router.push(`/ops/teachers?view=invitations&t=${encodeURIComponent(`inv:${j.id}`)}&ob=1`);
  };
  // name, program or letter changed: the letter follows, unless they've already written in it (then only a new letter replaces it, on a yes)
  const change = k => e => {
    const x = { ...f, [k]: e.target.value };
    if (k === 'letter' && edited && !window.confirm('Start again from this letter? What you’ve written will be replaced.')) return;
    setF(x);
    if (!edited || k === 'letter') { setMail(fresh(x)); if (k === 'letter') setEdited(false); return; }
    // already written in, and now from someone else: only the signature changes (their first name where the old one signed off)
    if (k === 'from') { const was = signer(f).split(' ')[0], now = signer(x).split(' ')[0]; if (was && now && was !== now) setMail(m => ({ ...m, body: m.body.replace(new RegExp(`\\n${was}(\\n|$)(?![\\s\\S]*\\n${was}(\\n|$))`), `\n${now}$1`) })); }
  };
  const write = k => e => { setMail(m => ({ ...m, [k]: e.target.value })); setEdited(true); };
  const send = async e => {
    e.preventDefault(); setBusy(true); setErr('');
    const res = await fetch('/api/ops/faculty', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'ask', name: f.name, email: f.email, offering: f.offering, from: senders.find(s => s.email === f.from && !s.team) ? f.from : '', ...mail }) }).catch(() => null);
    const j = await res?.json().catch(() => ({})) || {};
    setBusy(false);
    if (!res?.ok) return setErr(j.error || 'Couldn’t send. Try again.');
    setSent(j); router.refresh();
  };
  if (sent) return (
    <div className="ops-edit">
      <p className="ops-edit-title">{/^sent/.test(sent.email_status) ? `Sent to ${f.name.split(' ')[0]}` : 'Saved, not sent'}</p>
      <p className="hint">{/^sent/.test(sent.email_status) ? `${sent.email_status.replace(/^sent/, 'It went')}. Their reply lands on the conversation; when they’re interested, send the formal invitation from there.` : `The email didn’t go (${sent.email_status}). The conversation is in the inbox: copy the message into your own email.`}</p>
      <div className="bar">
        <a className="chip primary" href={`/ops/teachers?view=invitations&t=${encodeURIComponent(`inv:${sent.id}`)}`}>Open the conversation</a>
        <button type="button" className="chip" onClick={() => { setSent(null); const x = { ...f, name: '', email: '' }; setF(x); setMail(fresh(x)); setEdited(false); }}>Write to someone else</button>
      </div>
    </div>);
  return (
    <form className="ops-edit ops-add ops-invite-form ib-write" onSubmit={mode === 'agreed' ? agreed : send}>
      <div className="row"><span className="lab" id="iv-mode">Where are you</span>
        <div className="ib-letters" role="radiogroup" aria-labelledby="iv-mode">
          <label className={mode === 'write' ? 'on' : ''}><input type="radio" name="iv-mode" checked={mode === 'write'} onChange={() => setMode('write')} />Start the conversation here</label>
          <label className={mode === 'agreed' ? 'on' : ''}><input type="radio" name="iv-mode" checked={mode === 'agreed'} onChange={() => setMode('agreed')} />Already agreed, by email or in person</label></div>
        {mode === 'agreed' && <span className="hint">No first email and no invitation: their yes is recorded, they go on the session, and their onboarding opens for you to look over, fill in what we have, and send. Nothing goes to them until you send it.</span>}</div>
      {mode === 'write' && senders.length > 1 && (
        <div className="row"><label htmlFor="iv-from">From</label>
          <select id="iv-from" value={f.from} onChange={change('from')}>{senders.map(s => <option key={s.email} value={s.email}>{s.label}</option>)}</select>
          <span className="hint">{(s => !s || s.team ? 'Their reply comes to team@ and into this inbox.' : `It goes from ${s.name.split(' ')[0]}’s own Gmail and sits in its Sent folder. The teacher’s reply comes back to ${s.name.split(' ')[0]}, and Ops brings this one conversation into the inbox here (nothing else in that mailbox is read).`)(senders.find(s => s.email === f.from))}</span></div>)}
      <div className="row"><label htmlFor="iv-name">To</label><input id="iv-name" value={f.name} onChange={change('name')} placeholder="Their name" required /></div>
      <div className="row"><label htmlFor="iv-email">Email</label><input id="iv-email" type="email" value={f.email} onChange={e => setF(s => ({ ...s, email: e.target.value }))} required /></div>
      <div className="row"><label htmlFor="iv-off">About</label>
        <select id="iv-off" value={programOf(offerings, f.offering)} onChange={change('offering')} required><option value="">Choose a program or session…</option>{offerings.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}</select>
        <span className="hint">Add the program or session in Programming first.</span></div>
      {(parts => parts.length > 1 && (
        <div className="row"><label htmlFor="iv-part">Which session</label>
          <select id="iv-part" value={f.offering} onChange={change('offering')}>
            <option value={programOf(offerings, f.offering)}>The whole program · {parts.length} sessions</option>
            {parts.map(x => <option key={x.key} value={x.key}>{x.label}</option>)}</select>
          <span className="hint">Choose one session to invite them to that module only; each session can have its own teacher.</span></div>))((offerings.find(o => o.key === programOf(offerings, f.offering))?.parts) || [])}
      {mode === 'agreed' && (
        <div className="row"><label htmlFor="iv-fee">Fee (optional)</label>
          <span className="ib-fee"><input id="iv-fee" inputMode="decimal" placeholder="$" value={fee.fee} onChange={e => setFee(x => ({ ...x, fee: e.target.value }))} />
            <select aria-label="Per session or for the whole offering" value={fee.fee_unit} onChange={e => setFee(x => ({ ...x, fee_unit: e.target.value }))}><option value="session">per session</option><option value="flat">for the whole offering</option></select></span>
          <span className="hint">What you agreed, so it reaches Payroll. Leave it blank if it’s still to be settled.</span></div>)}
      {mode === 'write' && <>
      <div className="row"><span className="lab" id="iv-letters">Start from</span>
        <div className="ib-letters" role="radiogroup" aria-labelledby="iv-letters">{LETTERS.map(l => (
          <label key={l.key} className={f.letter === l.key ? 'on' : ''}><input type="radio" name="iv-letter" value={l.key} checked={f.letter === l.key} onChange={change('letter')} />{l.label}</label>))}</div></div>
      <div className="row"><label htmlFor="iv-subject">Subject</label><input id="iv-subject" value={mail.subject} onChange={write('subject')} required /></div>
      <div className="row"><label htmlFor="iv-body">Message</label><textarea id="iv-body" rows={14} value={mail.body} onChange={write('body')} required />
        <span className="hint">Change anything you like. No fee, agreement or Yes button yet: those come in the formal invitation, once they’re interested.</span></div>
      </>}
      <div className="bar">
        <button className="chip primary" disabled={busy}>{mode === 'agreed' ? (busy ? 'Recording…' : 'Record their yes and open onboarding') : busy ? 'Sending…' : 'Send the first email'}</button>
        {err && <span className="hint" role="alert">{err}</span>}
      </div>
    </form>);
}
