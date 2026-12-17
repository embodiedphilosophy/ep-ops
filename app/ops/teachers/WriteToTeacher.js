'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { LETTERS, fillLetter } from '@/lib/ops/inviteletters';

// Teacher Outreach › Write to a teacher: the informal first email, before any formal invitation. Pick the program, start from one of the
// pre-written letters (they fill in the name, program and dates) and change anything. It goes from team@ with nothing for them to click;
// their reply lands on the conversation, and the formal invitation (fee, agreement, Yes) is sent from there once they're interested.
export function WriteToTeacher({ offerings, forOffering = '', prefill, me = '' }) {
  const router = useRouter();
  const start = offerings.some(o => o.key === forOffering) ? forOffering : '';
  const [f, setF] = useState({ name: prefill?.name || '', email: prefill?.email || '', offering: start, letter: LETTERS[0].key });
  const fresh = (x = f) => { const o = offerings.find(o => o.key === x.offering); return fillLetter(LETTERS.find(l => l.key === x.letter) || LETTERS[0], { name: x.name, program: o?.title || '', dates: o?.dates || [], me }); };
  const [mail, setMail] = useState(() => fresh());
  const [edited, setEdited] = useState(false);
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [sent, setSent] = useState(null);
  // name, program or letter changed: the letter follows, unless they've already written in it (then only a new letter replaces it, on a yes)
  const change = k => e => {
    const x = { ...f, [k]: e.target.value };
    if (k === 'letter' && edited && !window.confirm('Start again from this letter? What you’ve written will be replaced.')) return;
    setF(x);
    if (!edited || k === 'letter') { setMail(fresh(x)); if (k === 'letter') setEdited(false); }
  };
  const write = k => e => { setMail(m => ({ ...m, [k]: e.target.value })); setEdited(true); };
  const send = async e => {
    e.preventDefault(); setBusy(true); setErr('');
    const res = await fetch('/api/ops/faculty', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'ask', name: f.name, email: f.email, offering: f.offering, ...mail }) }).catch(() => null);
    const j = await res?.json().catch(() => ({})) || {};
    setBusy(false);
    if (!res?.ok) return setErr(j.error || 'Couldn’t send. Try again.');
    setSent(j); router.refresh();
  };
  if (sent) return (
    <div className="ops-edit">
      <p className="ops-edit-title">{/^sent/.test(sent.email_status) ? `Sent to ${f.name.split(' ')[0]}` : 'Saved, not sent'}</p>
      <p className="hint">{/^sent/.test(sent.email_status) ? 'It went from team@. Their reply lands on the conversation; when they’re interested, send the formal invitation from there.' : `The email didn’t go (${sent.email_status}). The conversation is in the inbox: copy the message into your own email.`}</p>
      <div className="bar">
        <a className="chip primary" href={`/ops/teachers?view=invitations&t=${encodeURIComponent(`inv:${sent.id}`)}`}>Open the conversation</a>
        <button type="button" className="chip" onClick={() => { setSent(null); const x = { ...f, name: '', email: '' }; setF(x); setMail(fresh(x)); setEdited(false); }}>Write to someone else</button>
      </div>
    </div>);
  return (
    <form className="ops-edit ops-add ops-invite-form ib-write" onSubmit={send}>
      <div className="row"><label htmlFor="iv-name">To</label><input id="iv-name" value={f.name} onChange={change('name')} placeholder="Their name" required /></div>
      <div className="row"><label htmlFor="iv-email">Email</label><input id="iv-email" type="email" value={f.email} onChange={e => setF(s => ({ ...s, email: e.target.value }))} required /></div>
      <div className="row"><label htmlFor="iv-off">About</label>
        <select id="iv-off" value={f.offering} onChange={change('offering')} required><option value="">Choose a program or session…</option>{offerings.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}</select>
        <span className="hint">Add the program or session in Programming first.</span></div>
      <div className="row"><span className="lab" id="iv-letters">Start from</span>
        <div className="ib-letters" role="radiogroup" aria-labelledby="iv-letters">{LETTERS.map(l => (
          <label key={l.key} className={f.letter === l.key ? 'on' : ''}><input type="radio" name="iv-letter" value={l.key} checked={f.letter === l.key} onChange={change('letter')} />{l.label}</label>))}</div></div>
      <div className="row"><label htmlFor="iv-subject">Subject</label><input id="iv-subject" value={mail.subject} onChange={write('subject')} required /></div>
      <div className="row"><label htmlFor="iv-body">Message</label><textarea id="iv-body" rows={14} value={mail.body} onChange={write('body')} required />
        <span className="hint">Change anything you like. No fee, agreement or Yes button yet: those come in the formal invitation, once they’re interested.</span></div>
      <div className="bar">
        <button className="chip primary" disabled={busy}>{busy ? 'Sending…' : 'Send the first email'}</button>
        {err && <span className="hint" role="alert">{err}</span>}
      </div>
    </form>);
}
