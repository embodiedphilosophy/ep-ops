'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

const day = d => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');
const post = async body => { const r = await fetch('/api/ops/faculty', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null); return { ok: !!r?.ok, j: (await r?.json().catch(() => ({}))) || {} }; };

// An invitation made from a program's choices (Program Design › Teachers): edit it, choose who it comes from and the reply-by date, then send it.
// A held one (a 2nd or 3rd choice) can be written ahead and saved; it becomes a draft when the choice before says no or doesn't answer in time.
export default function InviteDraft({ inv, senders = [], before = [], replyBy, editable, programHref }) {
  const router = useRouter();
  const held = inv.status === 'held', first = inv.step === 'ask'; // first: someone new, asked informally before any formal invitation
  const team = senders.find(s => s.team)?.email || '';
  const [f, setF] = useState({ name: inv.name, email: inv.email, from: inv.sent_from || team, subject: inv.subject || '', body: inv.message || '', reply_by: inv.reply_by || replyBy });
  const [msg, setMsg] = useState(''), [busy, setBusy] = useState('');
  const set = k => e => { setF({ ...f, [k]: e.target.value }); setMsg(''); };
  const go = async action => {
    if (action === 'draft-send' && !confirm(`Send this ${first ? 'first email' : 'invitation'} to ${f.name} (${f.email}) now?`)) return;
    setBusy(action); setMsg('');
    const { ok, j } = await post({ action, id: inv.id, ...f });
    setBusy('');
    if (!ok) return setMsg(j.error || 'Couldn’t do that. Try again.');
    // a first email leaves Drafts for Waiting on them: open the conversation there, where the formal invitation is sent once they're interested
    if (action === 'draft-send' && first) return router.push(`/ops/teachers?view=invitations&t=${encodeURIComponent(`inv:${inv.id}`)}`);
    if (action === 'draft-send') { setMsg(`Sent (${j.email_status}). They’re asked to answer by ${day(j.reply_by)}.`); router.refresh(); }
    else setMsg('Saved');
  };
  const cancel = async () => {
    if (!confirm('Take this draft away? The choice stays in Program Design; save the choices there again to make a new one.')) return;
    const { ok, j } = await post({ action: 'cancel', id: inv.id });
    if (!ok) return setMsg(j.error || 'Couldn’t take it away.');
    router.refresh();
  };
  return (
    <div className="idr">
      <p className={`idr-state${held ? '' : ' ready'}`}>
        {held ? <>Held back · choice {inv.pick}. It becomes a draft to send if {before.length ? before.map(b => b.name).join(', then ') : 'the choice before'} {before.length > 1 ? 'all say' : 'says'} no, or {before.length > 1 ? 'don’t' : 'doesn’t'} answer by the reply-by date. You can write it now.</>
          : <>Draft · choice {inv.pick || 1}.{before.length > 0 && <> {before.map(b => `${b.name} ${b.status === 'expired' ? 'didn’t answer in time' : 'said no'}`).join('; ')}.</>} Nothing goes until you press Send.</>}
        {' '}<a href={programHref}>The choices in Program Design →</a>
      </p>
      <div className="idr-grid">
        <label>To <input className="pf-in" value={f.name} onChange={set('name')} disabled={!editable} /></label>
        <label>Email <input className="pf-in" type="email" value={f.email} onChange={set('email')} disabled={!editable} /></label>
        <label>From <select className="pf-in" value={f.from} onChange={set('from')} disabled={!editable || senders.length === 0}>
          {senders.length === 0 && <option value="">The team mailbox</option>}
          {senders.map(s => <option key={s.email} value={s.email}>{s.label}</option>)}</select></label>
        <label>Reply by <input className="pf-in" type="date" value={f.reply_by} onChange={set('reply_by')} disabled={!editable} /></label>
      </div>
      <label className="idr-full">Subject <input className="pf-in" value={f.subject} onChange={set('subject')} disabled={!editable} /></label>
      <label className="idr-full">Message <textarea className="pf-in" rows={12} value={f.body} onChange={set('body')} disabled={!editable} /></label>
      <p className="idr-note">{first
        ? <>{f.name.split(' ')[0] || 'They'} {f.name ? 'is' : 'are'} new to EP, so this is the friendly first email to see whether it interests them: nothing to click, no fee or agreement yet. Their reply comes into this conversation, and the formal invitation goes from here once they’re interested. If they’re not, mark it “They’re not available” and the next choice is lined up.</>
        : <>The “Yes, I’d love to” and “Not this time” links and the reply-by date are added below your message when it goes. A yes puts them on the event; a no, or no answer by the reply-by date, lines up the next choice.</>}</p>
      {editable && <div className="idr-acts">
        {!held && <button type="button" className="pk-send" disabled={!!busy} onClick={() => go('draft-send')}>{busy === 'draft-send' ? 'Sending…' : first ? 'Send the first email' : 'Send the invitation'}</button>}
        <button type="button" className="pk-btn" disabled={!!busy} onClick={() => go('draft-save')}>{busy === 'draft-save' ? 'Saving…' : 'Save the draft'}</button>
        <button type="button" className="pk-x" onClick={cancel}>Take it away</button>
        <span className="pf-saved" role="status" aria-live="polite">{msg}</span></div>}
    </div>);
}
