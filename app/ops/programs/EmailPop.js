'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { EmailEditor } from '../email/EmailEditor';
import { Editor as IssueEditor } from '../email/Newsletter';
import MoveItem from './MoveItem';
import { Warnings } from './CalendarInfo';
import '../social/social.css';
import '../email/email.css';
import '../publish/publish.css';

// Master Schedule calendar (17 Dec 2026): a promo email opens here, like an issue on The Scaffolding page: the formatted
// email beside its words, edited and saved in place, sent to Kit as a draft, checked and scheduled. It is the same editor as
// Email Promotions (email/EmailEditor.js), so every save goes through the same checks, Change Log and Kit rules. Moving the
// email with the rest of its launch is still the Move… button (MoveItem.js). A Scaffolding issue (issue = its Sunday) opens the
// Scaffolding editor (email/Newsletter.js) the same way, and a Sunday not started yet offers to start it. The calendar refreshes when the pop-up closes; closing with unsaved changes asks first.
export default function EmailPop({ id = '', issue = '', title, cls, move = null, kit = '', warn = [], assign = null, children }) {
  const router = useRouter(), dlg = useRef(null);
  const [open, setOpen] = useState(false), dirty = useRef(false);
  useEffect(() => { const el = dlg.current; if (!el) return; if (open && !el.open) el.showModal(); if (!open && el.open) el.close(); }, [open]);
  const close = () => { dirty.current = false; setOpen(false); router.refresh(); };
  const ask = () => !dirty.current || confirm(`Close without saving?\n\nYour changes to this ${issue ? 'issue' : 'email'} aren’t saved yet.`);
  return (
    <>
      <button type="button" className={cls} title={title} onClick={() => setOpen(true)}>{children}</button>
      <dialog ref={dlg} className="pg-pop em-pop" aria-label={title} onCancel={e => { e.preventDefault(); if (ask()) close(); }} onClose={() => open && close()}>
        {open && (<>
          <div className="em-pop-head">
            <h3>{title}</h3>
            <span className="em-pop-acts">
              {move && <MoveItem move={move} title={title} cls="chip" kit={kit}>Move…</MoveItem>}
              {issue && kit && <a className="chip" href={kit} target="_blank" rel="noopener">Open in Kit ↗</a>}
              <a className="chip" href={issue ? `/ops/scaffolding?date=${issue}` : `/ops/emails?view=compose-email&id=${encodeURIComponent(id)}`}>Open the full page</a>
              <button type="button" className="chip" onClick={() => ask() && close()}>Close</button>
            </span>
          </div>
          <Warnings warn={warn} />
          {assign && <div className="ops-edit em-pop-assign">{assign}</div>}
          <div className={issue ? 'em-pop-issue' : 'pub-compose k-email'}>{issue ? <IssueEditor date={issue} embedded onDone={close} onDirty={v => { dirty.current = v; }} />
            : <EmailEditor id={id} embedded onDone={close} onDirty={v => { dirty.current = v; }} />}</div>
        </>)}
      </dialog>
    </>);
}
