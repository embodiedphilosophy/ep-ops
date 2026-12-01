'use client';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';

// Program page › Overview › Links: add or change the session's Zoom link right here (it saves to the session's
// "Zoom link" field, the same one as Sessions → Edit one session), then email it to that session's teachers.
// id: the session (E###) the link goes on; link: the join link shown now; recipients: its Teacher/Host Emails.
export default function ZoomLink({ id, link, recipients, series }) {
  const router = useRouter();
  const [editing, setEditing] = useState(!link);
  const [val, setVal] = useState(link || '');
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState({ text: '', err: false });
  const [draft, setDraft] = useState(null);
  const say = (text, err = false) => setMsg({ text, err });

  async function save(e) {
    e.preventDefault();
    const url = val.trim();
    if (!/^https:\/\/\S+$/.test(url)) return say('Paste the full link, starting https://', true);
    setBusy('save'); say('');
    try {
      // what the sheet holds now, so a change someone else made isn't overwritten
      const cur = await fetch(`/api/ops/event?id=${encodeURIComponent(id)}`).then(r => r.json());
      if (cur.error) throw new Error(cur.error);
      const res = await fetch('/api/ops/event', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, changes: { 'Zoom Link': url }, before: { 'Zoom Link': cur.values?.['Zoom Link'] ?? '' } }) });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.errors?.['Zoom Link'] || out.error || 'Could not save');
      setEditing(false);
      say(recipients.length ? 'Saved. Send it to the teachers when you’re ready.' : 'Saved.');
      router.refresh();
    } catch (err) { say(err.message || 'Could not save. Try again shortly.', true); }
    setBusy('');
  }

  // Esc closes the email pop-up
  useEffect(() => {
    if (!draft) return;
    const k = e => { if (e.key === 'Escape' && !busy) setDraft(null); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [draft, busy]);

  // "Send teachers the link" opens the email first, with the standard wording to change if you like
  async function compose() {
    setBusy('load'); say('');
    try {
      const d = await fetch(`/api/ops/teacher-reminder?id=${encodeURIComponent(id)}`).then(r => r.json());
      if (d.error) throw new Error(d.error);
      if (!d.link) throw new Error('Save the link first.');
      setDraft({ to: d.to, subject: d.subject, message: d.message });
    } catch (err) { say(err.message || 'Could not open the email. Try again shortly.', true); }
    setBusy('');
  }
  async function send() {
    setBusy('send'); say('');
    try {
      const res = await fetch('/api/ops/teacher-reminder', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, subject: draft.subject, message: draft.message }) });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error || 'Could not send');
      setDraft(null);
      say(out.failed?.length ? `Sent to ${out.sent.length}. Didn’t go to: ${out.failed.join(', ')}.` : `Sent to ${out.sent.join(', ')}.`, !!out.failed?.length);
    } catch (err) { say(err.message || 'Could not send. Try again shortly.', true); }
    setBusy('');
  }

  return (
    <div className="pg-zoom">
      {editing ? (
        <form className="pg-zoom-row" onSubmit={save}>
          <input type="text" inputMode="url" value={val} onChange={e => setVal(e.target.value)} placeholder="Paste the Zoom link" aria-label="Zoom link" autoFocus={!!link} />
          <button type="submit" className="go" disabled={!!busy || !val.trim()}>{busy === 'save' ? 'Saving…' : 'Save'}</button>
          {link && <button type="button" disabled={!!busy} onClick={() => { setEditing(false); setVal(link); say(''); }}>Cancel</button>}
        </form>
      ) : (
        <div className="pg-zoom-row">
          <a href={val} target="_blank" rel="noopener">{val}</a>
          <button type="button" disabled={!!busy} onClick={() => { setEditing(true); say(''); }}>Change</button>
          {recipients.length > 0 && !draft && <button type="button" className="go" disabled={!!busy} onClick={compose}>{busy === 'load' ? 'Opening…' : 'Send teachers the link'}</button>}
        </div>)}
      {draft && (
        <div className="pg-zoom-overlay" onClick={e => { if (e.target === e.currentTarget && !busy) setDraft(null); }}>
          <form className="pg-zoom-mail" role="dialog" aria-modal="true" aria-label="Email to the teachers" onSubmit={e => { e.preventDefault(); send(); }}>
            <h2>Email the link to the teachers</h2>
            <p className="pg-zoom-to"><b>To</b> {draft.to.join(', ')} <span className="pg-zoom-msg">(nobody else)</span></p>
            <label>Subject<input type="text" value={draft.subject} maxLength={200} onChange={e => setDraft(d => ({ ...d, subject: e.target.value }))} /></label>
            <label>Message<textarea rows={10} value={draft.message} maxLength={5000} onChange={e => setDraft(d => ({ ...d, message: e.target.value }))} /></label>
            <span className="pg-zoom-msg">“{'{first name}'}” becomes each teacher’s first name.</span>
            <div className="pg-zoom-row pg-zoom-end">
              <button type="button" disabled={!!busy} onClick={() => setDraft(null)}>Cancel</button>
              <button type="submit" className="go" disabled={!!busy || !draft.subject.trim() || !draft.message.trim()}>{busy === 'send' ? 'Sending…' : `Send to ${draft.to.length}`}</button>
            </div>
            {msg.text && msg.err && <span className="pg-zoom-msg err" role="alert">{msg.text}</span>}
          </form>
        </div>)}
      {series && editing && <span className="pg-zoom-msg">One link here is used for every session in this series.</span>}
      {msg.text && <span className={`pg-zoom-msg${msg.err ? ' err' : ''}`} role="status">{msg.text}</span>}
    </div>);
}
