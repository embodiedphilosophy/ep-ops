'use client';
import { useEffect, useState } from 'react';
import { useView } from '../content/SocialEngine';
import SocialCalendar from '../social/SocialCalendar';
import ComposePage from '../social/ComposePage';
import ThisWeek from '../social/ThisWeek';

// Social (Dec 15 2026): one page, the preset week. Everything else is a popup over it: making or opening a post (the composer, with the
// library search inside it) and This Week at EP. Each popup has an address (?view=compose&row=…, ?view=this-week&date=…) that can be shared
// or opened from elsewhere; the browser's Back button closes it.
const fromHref = href => {
  const u = new URL(href, window.location.href), q = u.searchParams;
  if (u.origin !== window.location.origin || u.pathname !== '/ops/publish') return null;
  if (q.get('view') === 'this-week') return { thisWeek: true, date: q.get('date') || '' };
  if (q.get('view') !== 'compose') return null;
  return { row: q.get('row') || '', type: q.get('type') || '', date: q.get('date') || '', kind: q.get('kind') || '', concept: q.get('concept') || '', seeded: q.has('seed') };
};
const toHref = c => c.thisWeek ? `/ops/publish?${new URLSearchParams({ view: 'this-week', ...(c.date && { date: c.date }) })}`
  : `/ops/publish?${new URLSearchParams({ view: 'compose', ...(c.row && { row: c.row }), ...(c.type && { type: c.type }), ...(c.date && { date: c.date }), ...(c.kind && { kind: c.kind }), ...(c.concept && { concept: c.concept }) })}`;
const addD = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

export default function PublishCalendar({ compose = null, canSchedule = false }) {
  const plan = useView('plan');
  const [open, setOpen] = useState(compose);
  const show = c => { setOpen(c); window.history.pushState(null, '', toHref(c)); };
  const close = () => { setOpen(null); window.history.replaceState(null, '', '/ops/publish'); };
  useEffect(() => {
    const pop = () => setOpen(fromHref(window.location.href));
    window.addEventListener('popstate', pop);
    return () => window.removeEventListener('popstate', pop);
  }, []);
  // Escape closes This Week at EP (the composer handles its own Escape, saving an edited post first)
  useEffect(() => {
    if (!open?.thisWeek) return undefined;
    const key = e => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [open?.thisWeek]);
  // Every link on the page that would go to the composer or This Week opens the popup instead (a new-tab click still opens the address)
  const intercept = e => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest?.('a[href]'); if (!a || (a.target && a.target !== '_self')) return;
    const c = fromHref(a.href); if (!c) return;
    e.preventDefault(); show(c);
  };
  const data = plan[0];
  const sunday = open?.thisWeek && /^\d{4}-\d{2}-\d{2}$/.test(open.date || '') ? open.date : null;
  return (
    <div className="pub" onClickCapture={intercept}>
      <SocialCalendar plan={plan} />
      {open && !open.thisWeek && <ComposePage key={toHref(open)} {...open} plan={plan} onClose={close} onOpen={show} />}
      {open?.thisWeek && (
        <div className="ops-se-modal" role="dialog" aria-modal="true" aria-label="This Week at EP" onClick={e => { if (e.target === e.currentTarget) close(); }}>
          <div className="ops-se-comp tw-pop">
            <ThisWeek canEdit={!!data?.canEdit} canSchedule={canSchedule} monday={sunday ? addD(sunday, 1) : undefined} onClose={close} onDone={() => { plan[1](); close(); }} />
          </div>
        </div>)}
    </div>);
}
