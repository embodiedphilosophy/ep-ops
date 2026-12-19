'use client';
import { useEffect, useState } from 'react';
import { useView } from '../content/SocialEngine';
import SocialCalendar from '../social/SocialCalendar';
import ComposePage from '../social/ComposePage';
import ThisWeek from '../social/ThisWeek';
import PostMaker from '../social/PostMaker';
import CreatePost from '../social/CreatePost';
import LibraryPage from '../social/LibraryPage';
import { FEED_TYPES, GENERAL_TYPES, typeOf, generalOf, typesWith, planFeed, archAllowed } from '@/lib/ops/feedplan';

// Social (Dec 15 2026): one page, the preset week. Everything else is a popup over it: making or opening a post (the composer, with the
// library search inside it) and This Week at EP. Each popup has an address (?view=compose&row=…, ?view=this-week&date=…) that can be shared
// or opened from elsewhere; the browser's Back button closes it.
const fromHref = href => {
  const u = new URL(href, window.location.href), q = u.searchParams;
  if (u.origin !== window.location.origin || u.pathname !== '/ops/publish') return null;
  if (q.get('view') === 'this-week') return { thisWeek: true, date: q.get('date') || '' };
  // Create Post: the chooser and example pages (?view=create&type=… opens on that type's example)
  // Media (Dec 18 2026): the Library as a popup
  if (q.get('view') === 'media') return { media: true };
  if (q.get('view') === 'create') return { create: true, type: q.get('type') || '' };
  if (q.get('view') !== 'compose') return null;
  return { row: q.get('row') || '', type: q.get('type') || '', date: q.get('date') || '', kind: q.get('kind') || '', concept: q.get('concept') || '', seeded: q.has('seed'), make: q.get('make') || '', full: q.has('full'), created: q.get('from') === 'create' };
};
const toHref = c => c.media ? '/ops/publish?view=media' : c.create ? `/ops/publish?${new URLSearchParams({ view: 'create', ...(c.type && { type: c.type }) })}` : c.thisWeek ? `/ops/publish?${new URLSearchParams({ view: 'this-week', ...(c.date && { date: c.date }) })}`
  : `/ops/publish?${new URLSearchParams({ view: 'compose', ...(c.make && { make: c.make }), ...(c.created && { from: 'create' }), ...(c.row && { row: c.row }), ...(c.type && { type: c.type }), ...(c.date && { date: c.date }), ...(c.kind && { kind: c.kind }), ...(c.concept && { concept: c.concept }), ...(c.full && { full: '1' }) })}`;
const addD = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

export default function PublishCalendar({ compose = null, canSchedule = false, canEditMedia = false, director = false, ads = false }) {
  const plan = useView('plan');
  const [open, setOpen] = useState(compose);
  const [note, setNote] = useState('');
  const show = c => { setOpen(c); window.history.pushState(null, '', toHref(c)); };
  const close = () => { setOpen(null); window.history.replaceState(null, '', '/ops/publish'); };
  useEffect(() => {
    const pop = () => setOpen(fromHref(window.location.href));
    window.addEventListener('popstate', pop);
    return () => window.removeEventListener('popstate', pop);
  }, []);
  // Escape closes This Week at EP (the composer handles its own Escape, saving an edited post first)
  useEffect(() => {
    if (!open?.thisWeek && !open?.media) return undefined;
    // the Library's own Add in bulk popup takes Escape first
    const key = e => { if (e.key === 'Escape' && !document.querySelector('.ba')) close(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [open?.thisWeek, open?.media]);
  // Every link on the page that would go to the composer or This Week opens the popup instead (a new-tab click still opens the address)
  const intercept = e => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest?.('a[href]'); if (!a || (a.target && a.target !== '_self')) return;
    const c = fromHref(a.href); if (!c) return;
    e.preventDefault(); show(c);
  };
  const data = plan[0];
  // A grid post of the painted feed opens its guided pop-up (a new one from its day's type, or one already made from its template);
  // stories and older posts open the full form, and so does "Open the full post form" (directors)
  const rows = data?.rows || [], posts = rows.map(r => ({ ...r.values, status: r.display_status || r.values.status, _row: r.row, _raw: r.values }));
  const editPost = open?.row && !open.full ? posts.find(p => p._row === Number(open.row)) : null;
  const editGeneral = editPost ? generalOf(editPost) : '';
  const editType = editGeneral || (editPost && FEED_TYPES[typeOf(editPost)] && editPost.media_kind !== 'story' && String(editPost.template_id || '') && (FEED_TYPES[typeOf(editPost)].template === editPost.template_id || typeOf(editPost) === editPost.template_id) ? typeOf(editPost) : '');
  const makeType = open && !open.thisWeek && !open.create && !open.media && !open.full ? (FEED_TYPES[open.make] || GENERAL_TYPES[open.make] ? open.make : editType) : '';
  // A clip sent from Videos (Dec 2026): ?make=reel&seed=1 opens the Reel maker with the clip already in Drive (sessionStorage 'ep-reel-seed'),
  // on the date asked for or else the next day the feed plan gives to a Reel
  const [reelSeed, setReelSeed] = useState(null);
  useEffect(() => {
    if (open?.make !== 'reel' || !open.seeded) return;
    try { const v = JSON.parse(sessionStorage.getItem('ep-reel-seed') || 'null'); if (v?.video?.id) setReelSeed(v); } catch {}
  }, [open?.make, open?.seeded]);
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  // With no day asked for, a feed type starts on the next day the plan gives to it (a Reel sent from Videos, or Create Post); a general
  // type on tomorrow. Either can be changed in the last step.
  const nextOf = makeType && !editPost && !open?.date && data && !data.error ? (FEED_TYPES[makeType] ? planFeed({ posts, from: today, days: 21, weights: data.feedWeights, today }).find(d => d.planned && d.type === makeType)?.date || '' : addD(today, 1)) : '';
  const makeDate = editPost?.publish_date || open?.date || nextOf || '';
  // What the feed plan suggests for a day (asked in the post maker's last step), leaving out the post being edited
  const names = typesWith(data?.feedNames || {});
  const advice = date => {
    if (!data || data.error) return null;
    const d = planFeed({ posts: posts.filter(p => p._row !== editPost?._row), from: date, days: 1, weights: data.feedWeights, today })[0];
    return d?.planned && d.type ? { type: d.type, name: names[d.type].name, plain: names[d.type].plain } : null;
  };
  const archOk = makeType === 'rsi' && data && !data.error && /^\d{4}-\d{2}-\d{2}$/.test(makeDate) ? archAllowed(planFeed({ posts: [...posts, ...(data.past || []).map(r => r.values)].filter(p => p._row !== editPost?._row), from: addD(makeDate, -7), days: 15, weights: data.feedWeights }), makeDate) : true;
  const sunday = open?.thisWeek && /^\d{4}-\d{2}-\d{2}$/.test(open.date || '') ? open.date : null;
  return (
    <div className="pub" onClickCapture={intercept}>
      {note && <p className="hint pm-done" role="status">{note}</p>}
      <SocialCalendar plan={plan} />
      {open && !open.thisWeek && makeType && data && !data.error && (
        <PostMaker key={`${toHref(open)}${reelSeed ? '-seed' : ''}${makeDate}`} type={makeType} date={makeDate} post={editPost} seed={makeType === 'reel' && !editPost ? reelSeed : null} canPublish={!!data.canPublish} director={!!data.director} archOk={archOk} names={data.feedNames || {}}
          fullHref={editPost ? toHref({ row: String(editPost._row), full: true }) : null} onClose={close} advice={advice}
          onBack={open.created && !editPost ? () => show({ create: true, type: makeType }) : undefined} onDone={m => { try { sessionStorage.removeItem('ep-reel-seed'); } catch {} plan[1](); close(); setNote(m); }} />)}
      {open?.create && data && !data.error && <CreatePost key={open.type || 'new'} examples={data.feedExamples} names={data.feedNames || {}} initial={open.type} onClose={close} onPick={type => show({ make: type, created: true })} />}
      {open && !open.thisWeek && !open.create && !open.media && !makeType && <ComposePage key={toHref(open)} {...open} plan={plan} onClose={close} onOpen={show} />}
      {open?.media && (
        <div className="ops-se-modal" role="dialog" aria-modal="true" aria-label="Media" onClick={e => { if (e.target === e.currentTarget) close(); }}>
          <div className="ops-se-comp tw-pop media-pop">
            <LibraryPage canEdit={canEditMedia} director={director} ads={ads} onClose={close} />
          </div>
        </div>)}
      {open?.thisWeek && (
        <div className="ops-se-modal" role="dialog" aria-modal="true" aria-label="This Week at EP" onClick={e => { if (e.target === e.currentTarget) close(); }}>
          <div className="ops-se-comp tw-pop">
            <ThisWeek canEdit={!!data?.canEdit} canSchedule={canSchedule} monday={sunday ? addD(sunday, 1) : undefined} onClose={close} onDone={() => { plan[1](); close(); }} />
          </div>
        </div>)}
    </div>);
}
