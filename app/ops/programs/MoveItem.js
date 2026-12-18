'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Warnings } from './CalendarInfo';

// Master Schedule calendar: a promo email, post, page, task or ad that belongs to a launch opens this to be moved to another day. When the launch has
// other dated items it shows what would move with it and asks: move all, or just this one. Nothing is sent or scheduled; an email already scheduled
// or sent in Kit stays where it is. Saves through /api/ops/email/launches (the same checks and Change Log as the launch board).
const nice = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const post = async body => {
  const res = await fetch('/api/ops/email/launches', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  return { ok: !!res?.ok, j: (await res?.json().catch(() => ({}))) || {} };
};

export default function MoveItem({ move, title, cls, href, kit = '', warn = [], assign = null, children }) {
  const router = useRouter(), dlg = useRef(null);
  const [open, setOpen] = useState(false), [date, setDate] = useState(move.date), [mode, setMode] = useState('one'), [pre, setPre] = useState(null), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { const el = dlg.current; if (!el) return; if (open && !el.open) el.showModal(); if (!open && el.open) el.close(); }, [open]);
  const base = { launch: move.launch, kind: move.kind, ref: move.ref, date };
  useEffect(() => {
    if (!open || !date || date === move.date) { setPre(null); return; }
    let live = true;
    post({ action: 'movePreview', ...base, mode: 'all' }).then(r => { if (live) { setPre(r.ok ? r.j : null); setMsg(r.ok ? '' : r.j.error || ''); } });
    return () => { live = false; };
  }, [open, date]); // eslint-disable-line react-hooks/exhaustive-deps
  const others = pre ? pre.moves.filter(m => !(m.kind === move.kind && String(m.ref) === String(move.ref))) : [];
  const save = async () => {
    setBusy(true); setMsg('');
    const r = await post({ action: 'move', ...base, mode });
    setBusy(false);
    if (r.ok) { setOpen(false); router.refresh(); } else setMsg(r.j.error || 'Couldn’t save that.');
  };
  return (
    <>
      <button type="button" className={cls} title="Move to another day" onClick={() => setOpen(true)}>{children}</button>
      <dialog ref={dlg} className="pg-pop mv" onClose={() => setOpen(false)}>
        <h3>{title}</h3>
        <Warnings warn={warn} />
        {assign && <div className="ops-edit">{assign}</div>}
        <p className="mv-sub">Now on {nice(move.date)}. Nothing is sent or scheduled by moving it.</p>
        <label>Move to <input type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
        {others.length > 0 && (
          <fieldset className="mv-rel"><legend>{others.length} other item{others.length === 1 ? '' : 's'} in this launch would move by the same number of days</legend>
            <ul>{others.slice(0, 8).map(m => <li key={`${m.kind}-${m.ref}`}>{m.label}: {nice(m.from)} → {nice(m.to)}</li>)}{others.length > 8 && <li>and {others.length - 8} more</li>}</ul>
            {pre.stay.length > 0 && <p className="mv-stay">Staying put: {pre.stay.map(x => `${x.label} (${x.why})`).join(', ')}.</p>}
            <label><input type="radio" name="mv-mode" checked={mode === 'all'} onChange={() => setMode('all')} /> Move all of them</label>
            <label><input type="radio" name="mv-mode" checked={mode === 'one'} onChange={() => setMode('one')} /> Just this one</label>
          </fieldset>)}
        {msg && <p role="alert" className="mv-err">{msg}</p>}
        <div className="mv-btns"><button type="button" className="ph-sbtn" onClick={() => setOpen(false)}>Cancel</button>
          <button type="button" className="ph-sbtn primary" disabled={busy || !date || date === move.date} onClick={save}>{busy ? 'Saving…' : 'Move'}</button>
          {href && <a href={href} className="mv-open">Open the launch</a>}
          {kit && <a href={kit} className="mv-open" target="_blank" rel="noopener">Open in Kit ↗</a>}</div>
      </dialog>
    </>);
}
