'use client';
import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';

// The reply box and the buttons beside a conversation. Replies go from the address the conversation started from (team@, or Jacob's or
// Floss's own Gmail), in the same thread; a private team note is only ever seen by the team.
export function Composer({ thread, from = 'team@embodiedphilosophy.com', name, draft, canSend, snippet }) {
  const router = useRouter();
  const [mode, setMode] = useState('reply'), [text, setText] = useState(draft || ''), [busy, setBusy] = useState(''), [msg, setMsg] = useState('');
  const post = async (action, body, extra = {}) => {
    setBusy(action); setMsg('');
    const r = await fetch('/api/ops/inbox', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, thread, body, ...extra }) });
    const j = await r.json().catch(() => ({})); setBusy('');
    if (!r.ok) return setMsg(j.error || 'That didn’t work. Try again shortly.');
    setText(''); setMsg(j.via ? `Saved to the conversation (${j.via}).` : 'Saved.'); router.refresh();
  };
  const note = mode === 'note';
  return (
    <form className="ib-compose" onSubmit={e => { e.preventDefault(); post(note ? 'note' : 'reply', text); }}>
      <div className="ib-modes">
        <button type="button" className={!note ? 'on' : ''} onClick={() => setMode('reply')}>Reply to {name}</button>
        <button type="button" className={note ? 'on' : ''} onClick={() => setMode('note')}>Team note (private)</button>
      </div>
      <textarea value={text} onChange={e => setText(e.target.value)} rows={4} aria-label={note ? 'Team note' : 'Reply'}
        placeholder={note ? 'Only the team sees this. @name to ask someone.' : `Write your reply from ${from}…`} />
      <div className="ib-compose-foot">
        <span>{snippet.map(([label, t]) => <button type="button" key={label} className="ib-ins" onClick={() => setText(x => (x ? x + '\n\n' : '') + t)}>Insert: {label}</button>)}</span>
        <span>
          {!note && canSend && <button type="button" className="sf-btn" disabled={!!busy || !text.trim()} onClick={() => post('draft', text)}>Save draft</button>}
          <button className="ib-send" disabled={!!busy || !text.trim() || (!note && !canSend)}>{note ? 'Add note' : busy ? 'Sending…' : `Send from ${from.replace(/@.*/, '@')}`}</button>
        </span>
      </div>
      {msg && <p className="ib-msg" role="status">{msg}</p>}
    </form>);
}

export function Rail({ thread, offerHref, canEdit, status, assigned, team, archived, nextDate, who = null }) {
  const router = useRouter();
  const [msg, setMsg] = useState(''), [busy, setBusy] = useState('');
  const go = async (action, extra = {}, ask) => {
    if (ask && !window.confirm(ask)) return;
    setBusy(action); setMsg('');
    const r = await fetch('/api/ops/inbox', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, thread, ...extra }) });
    const j = await r.json().catch(() => ({})); setBusy('');
    if (!r.ok) return setMsg(j.error || 'That didn’t work. Try again shortly.');
    if (action === 'delete') return router.push('/ops/teachers?view=invitations');
    router.refresh();
  };
  return (
    <div>
      <label className="ib-lab" htmlFor="ib-assign">Assigned to</label>
      <select id="ib-assign" defaultValue={assigned} onChange={e => go('assign', { to: e.target.value })}>
        {[...new Set([assigned, ...team])].map(n => <option key={n}>{n}</option>)}
      </select>
      {/* Agreed by email or in person (Dec 18 2026): record the yes without the invitation, nothing sent, and open their onboarding */}
      {canEdit && ['asked', 'sent'].includes(status) && who?.email && <button className="ib-big" disabled={!!busy} onClick={async () => {
        if (!window.confirm(`Record that ${who.name.split(' ')[0]} has agreed by email or in person? They go on the session${status === 'sent' ? '' : ' without the formal invitation'}, nothing is sent to them, and their onboarding opens for you to look over and send.`)) return;
        setBusy('agreed'); setMsg('');
        const r = await fetch('/api/ops/faculty', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'agreed', name: who.name, email: who.email, offering: who.offering }) });
        const j = await r.json().catch(() => ({})); setBusy('');
        if (!r.ok) return setMsg(j.error || 'That didn’t work. Try again shortly.');
        router.push(`/ops/teachers?view=invitations&t=${encodeURIComponent(`inv:${j.id}`)}&ob=1`);
      }}>{busy === 'agreed' ? 'Recording…' : 'They’ve agreed by email: go to onboarding'}</button>}
      {canEdit && status === 'asked' && <>
        <a className="ib-big primary" href={offerHref}>Send the formal invitation</a>
        <button className="ib-big" disabled={!!busy} onClick={() => go('decline', {}, 'Record that they’re not teaching this one? Nothing is sent to them.')}>They’re not available</button></>}
      {canEdit && status === 'sent' && <>
        <button className="ib-big primary" disabled={!!busy} onClick={() => go('confirm', {}, 'Mark this teacher as confirmed? They are added to the sessions and sent their onboarding link.')}>Mark as confirmed</button>
        <button className="ib-big" disabled={!!busy} onClick={() => go('decline', {}, 'Record this as declined? Nothing is sent to them.')}>Decline politely</button></>}
      <button className="ib-big" disabled={!!busy} onClick={() => go(archived ? 'unarchive' : 'archive')}>{archived ? 'Move back to the inbox' : 'Archive'}</button>
      {canEdit && !['accepted', 'signed'].includes(status) && <button className="ib-big ib-delete" disabled={!!busy} onClick={() => go('delete', {}, 'Delete this invitation? It comes off the inbox and its link stops working. Nothing is sent to them.')}>{busy === 'delete' ? 'Deleting…' : 'Delete this invitation'}</button>}
      {msg && <p className="ib-msg" role="alert">{msg}</p>}
    </div>);
}

// Looks in the team mailbox for teachers' answers when the page opens, and again on request
export function SyncMailbox() {
  const router = useRouter();
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  const run = async quiet => {
    setBusy(true); if (!quiet) setMsg('');
    const r = await fetch('/api/ops/inbox', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'sync', check: !quiet }) });
    const j = await r.json().catch(() => ({})); setBusy(false);
    if (!r.ok) return setMsg(j.error || 'Couldn’t check the team mailbox just now.');
    setMsg(j.added ? `${j.added} new repl${j.added === 1 ? 'y' : 'ies'}.` : quiet ? '' : `Connected to ${j.address}. No new replies.`); if (j.added) router.refresh();
  };
  useEffect(() => { run(true); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <span className="ib-sync"><button type="button" className="sf-btn" disabled={busy} onClick={() => run(false)}>{busy ? 'Checking…' : 'Check for replies'}</button>{msg && <small role="status">{msg}</small>}</span>;
}

// "Write to a teacher", a conversation's formal invitation, and Sessions to fill (wide) as pop-ups over the inbox. The page still opens it from the address (?new=1 or ?for=…), so links from Gaps
// and Programs keep working; closing it (×, Esc, or a click on the dimmed background) goes back to the inbox address.
export function InvitePop({ closeHref, label = 'Write to a teacher', wide = false, children }) {
  const router = useRouter(), dlg = useRef(null);
  useEffect(() => { const d = dlg.current; if (d && !d.open) { d.showModal(); d.querySelector('.ops-invite-form input, .ops-invite-form select')?.focus(); } }, []);
  const close = () => router.push(closeHref, { scroll: false });
  return (
    <dialog ref={dlg} className={`ib-pop${wide ? ' wide' : ''}`} aria-label={label} onCancel={e => { e.preventDefault(); close(); }}
      onClick={e => { if (e.target === dlg.current) close(); }}>
      <div className="ib-pop-in">
        <button type="button" className="close" aria-label="Close" onClick={close}>×</button>
        {children}
      </div>
    </dialog>);
}
