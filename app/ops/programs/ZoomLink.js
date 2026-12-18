'use client';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';

// Program page › Links › Join: make the Zoom meeting ("Create Zoom link", app/api/ops/zoom), or add or change the session's Zoom link right here (it saves to the session's
// "Zoom link" field, the same one as Sessions → Edit one session), then email it to that session's teachers.
// id: the session (E###) the link goes on; link: the join link shown now; recipients: its Teacher/Host Emails.
// series: the program has several sessions; own: each session has its own meeting ("Zoom: its own meeting");
// missing: coming sessions of an own-meeting series still without a link; circle: the session is taught in Circle now.
export default function ZoomLink({ id, link, recipients, series, title = '', own = false, missing = 0, circle = false, circleLink = '' }) {
  const router = useRouter();
  const [editing, setEditing] = useState(!link);
  const [val, setVal] = useState(link || '');
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState({ text: '', err: false });
  const [draft, setDraft] = useState(null);
  const say = (text, err = false) => setMsg({ text, err });

  const [paste, setPaste] = useState('');
  async function save(e, given = '') {
    e.preventDefault();
    const url = (given || val).trim();
    if (!/^https:\/\/\S+$/.test(url)) return say('Paste the full link, starting https://', true);
    setBusy('save'); say('');
    try {
      let saved = 'Saved.';
      if (series && !own) {
        // One link for the series: the change goes on every coming session that used the old link
        const res = await fetch('/api/ops/zoom', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'set', id, link: url, before: link || '' }) });
        const out = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(out.error || 'Could not save');
        saved = out.message || saved;
      } else {
        // what the sheet holds now, so a change someone else made isn't overwritten
        const cur = await fetch(`/api/ops/event?id=${encodeURIComponent(id)}`).then(r => r.json());
        if (cur.error) throw new Error(cur.error);
        const res = await fetch('/api/ops/event', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id, changes: { 'Zoom Link': url }, before: { 'Zoom Link': cur.values?.['Zoom Link'] ?? '' } }) });
        const out = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(out.errors?.['Zoom Link'] || out.error || 'Could not save');
      }
      setVal(url); setEditing(false);
      say(recipients.length ? `${saved} Send it to the teachers when you’re ready.` : saved);
      router.refresh();
    } catch (err) { say(err.message || 'Could not save. Try again shortly.', true); }
    setBusy('');
  }

  // "Create Zoom link": Ops makes the meeting in Zoom (one recurring meeting for a series) and saves its link here
  async function create(mode) {
    const ask = mode === 'each' ? 'Make its own Zoom meeting for each coming session (and for sessions added later), and save the links?'
      : series ? 'Make one Zoom meeting for every coming session of this series, and save its link here?' : 'Make a Zoom meeting for this session, and save its link here?';
    if (!confirm(circle ? `${ask} The sessions will then run on Zoom instead of a Circle live stream.` : ask)) return;
    setBusy('create'); say('');
    try {
      const res = await fetch('/api/ops/zoom', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, title, mode }) });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error || 'Couldn’t make the meeting.');
      setVal(out.link); setEditing(false);
      say(`${out.message}${recipients.length ? ' Send it to the teachers when you’re ready.' : ''}`);
      router.refresh();
    } catch (err) { say(err.message || 'Couldn’t make the meeting. Try again shortly.', true); }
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

  const making = busy === 'create';
  const makeButtons = (
    <div className="pg-zoom-row">
      {series ? <>
        <button type="button" className="go" disabled={!!busy} onClick={() => create('each')}>{making ? 'Making it in Zoom…' : 'Create a Zoom link for each session'}</button>
        <button type="button" disabled={!!busy} onClick={() => create('series')}>One Zoom link for all sessions</button>
      </> : <button type="button" className="go" disabled={!!busy} onClick={() => create('series')}>{making ? 'Making it in Zoom…' : 'Create Zoom link'}</button>}
    </div>);
  if (circle && !val) return (
    <div className="pg-zoom">
      <span>{circleLink ? <>Circle: <a href={circleLink} target="_blank" rel="noopener">{circleLink}</a></> : 'Circle live stream: the event isn’t made yet'}</span>
      <span className="pg-zoom-msg">Run it on Zoom instead:</span>
      {makeButtons}
      {/* A meeting made by hand already (Meditation Resolution's one link for all ten sessions): paste it, and every coming session uses it */}
      <form className="pg-zoom-row" onSubmit={e => save(e, paste)}>
        <input type="text" inputMode="url" value={paste} onChange={e => setPaste(e.target.value)} placeholder={series ? 'Or paste a Zoom link you already have (it goes on every session)' : 'Or paste a Zoom link you already have'} aria-label="Zoom link you already have" />
        <button type="submit" disabled={!!busy || !paste.trim()}>{busy === 'save' ? 'Saving…' : 'Use this link'}</button>
      </form>
      {msg.text && <span className={`pg-zoom-msg${msg.err ? ' err' : ''}`} role="status">{msg.text}</span>}
    </div>);
  return (
    <div className="pg-zoom">
      {editing && !val && makeButtons}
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
      {series && editing && !own && <span className="pg-zoom-msg">{val ? 'One link here is used for every session in this series.' : 'Or paste a link you made yourself: one link here is used for every session in this series.'}</span>}
      {own && !editing && <span className="pg-zoom-msg">Each session has its own Zoom link (this is the next one). Every session’s link shows under Sessions.</span>}
      {own && missing > 0 && <button type="button" disabled={!!busy} onClick={() => create('each')}>{making ? 'Making them in Zoom…' : `Make the ${missing} missing link${missing === 1 ? '' : 's'}`}</button>}
      {msg.text && <span className={`pg-zoom-msg${msg.err ? ' err' : ''}`} role="status">{msg.text}</span>}
    </div>);
}
