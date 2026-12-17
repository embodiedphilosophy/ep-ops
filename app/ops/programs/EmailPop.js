'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { EmailEditor } from '../email/EmailEditor';
import MoveItem from './MoveItem';
import { Warnings } from './CalendarInfo';
import '../social/social.css';
import '../email/email.css';
import '../publish/publish.css';

// Master Schedule calendar (17 Dec 2026): a promo email opens here, like an issue on The Scaffolding page: the formatted
// email beside its words, edited and saved in place, sent to Kit as a draft, checked and scheduled. It is the same editor as
// Email Promotions (email/EmailEditor.js), so every save goes through the same checks, Change Log and Kit rules. Moving the
// email with the rest of its launch is still the Move… button (MoveItem.js). The calendar refreshes when the pop-up closes; closing with unsaved changes asks first.
export default function EmailPop({ id, title, cls, move = null, kit = '', warn = [], children }) {
  const router = useRouter(), dlg = useRef(null);
  const [open, setOpen] = useState(false), dirty = useRef(false);
  useEffect(() => { const el = dlg.current; if (!el) return; if (open && !el.open) el.showModal(); if (!open && el.open) el.close(); }, [open]);
  const close = () => { dirty.current = false; setOpen(false); router.refresh(); };
  const ask = () => !dirty.current || confirm('Close without saving?\n\nYour changes to this email aren’t saved yet.');
  return (
    <>
      <button type="button" className={cls} title={title} onClick={() => setOpen(true)}>{children}</button>
      <dialog ref={dlg} className="pg-pop em-pop" aria-label={title} onCancel={e => { e.preventDefault(); if (ask()) close(); }} onClose={() => open && close()}>
        {open && (<>
          <div className="em-pop-head">
            <h3>{title}</h3>
            <span className="em-pop-acts">
              {move && <MoveItem move={move} title={title} cls="chip" kit={kit}>Move…</MoveItem>}
              <a className="chip" href={`/ops/emails?view=compose-email&id=${encodeURIComponent(id)}`}>Open the full page</a>
              <button type="button" className="chip" onClick={() => ask() && close()}>Close</button>
            </span>
          </div>
          <Warnings warn={warn} />
          <div className="pub-compose k-email"><EmailEditor id={id} embedded onDone={close} onDirty={v => { dirty.current = v; }} /></div>
        </>)}
      </dialog>
    </>);
}
