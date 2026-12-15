'use client';
import { useEffect, useState } from 'react';
import { useView } from '../content/SocialEngine';
import SocialCalendar from '../social/SocialCalendar';
import ComposePage from '../social/ComposePage';

// Social › Calendar (Dec 2026: social only), the first tab of Social. The full Social calendar (drag to move, day categories, the grid and
// feed views) on the one read of the Weekly Plan. Compose is a popup over it, not a page: New post, "+ Create post", a post, a draft or a
// "Never used yet" pill opens it here, and its address (?view=compose&row=…) can be shared or opened from Review, the Library or a launch.
// Emails have their own calendar in Marketing › Campaigns, and YouTube cuts are in YouTube.
const fromHref = href => {
  const u = new URL(href, window.location.href), q = u.searchParams;
  if (u.origin !== window.location.origin || u.pathname !== '/ops/publish' || q.get('view') !== 'compose') return null;
  return { row: q.get('row') || '', type: q.get('type') || '', date: q.get('date') || '', seeded: q.has('seed') };
};
const toHref = c => `/ops/publish?${new URLSearchParams({ view: 'compose', ...(c.row && { row: c.row }), ...(c.type && { type: c.type }), ...(c.date && { date: c.date }) })}`;

export default function PublishCalendar({ socialProps, compose = null }) {
  const plan = useView('plan');
  const [open, setOpen] = useState(compose);
  const show = c => { setOpen(c); window.history.pushState(null, '', toHref(c)); };
  const close = () => { setOpen(null); window.history.replaceState(null, '', '/ops/publish'); };
  // The browser's Back button closes the popup (or reopens the post it came from)
  useEffect(() => {
    const pop = () => setOpen(fromHref(window.location.href));
    window.addEventListener('popstate', pop);
    return () => window.removeEventListener('popstate', pop);
  }, []);
  // Every link on the calendar that would go to the composer opens the popup instead (a new-tab click still opens the address)
  const intercept = e => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest?.('a[href]'); if (!a || (a.target && a.target !== '_self')) return;
    const c = fromHref(a.href); if (!c) return;
    e.preventDefault(); show(c);
  };
  return (
    <div className="pub" onClickCapture={intercept}>
      <SocialCalendar {...socialProps} plan={plan} />
      {open && <ComposePage key={toHref(open)} {...open} plan={plan} onClose={close} onOpen={show} />}
    </div>);
}
