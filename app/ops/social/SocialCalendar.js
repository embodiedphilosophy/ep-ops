'use client';
import { createContext, useContext, useState } from 'react';
import { api, day, time, kindLabel } from '../content/SocialEngine';
import { isFeed, timeKey } from '@/lib/ops/socialengine';
import { SCHEDULED, postHref, promosFor, isThisWeekPost } from '@/lib/ops/socialweek';
import { planFeed, FEED_TYPES, TYPE_KEYS, RULES_TEXT, RULES_CHECK, weeklyTotal, DEFAULT_WEIGHTS, EXAMPLE_GRID, examplesOf, typesWith } from '@/lib/ops/feedplan';
import PostMaker from './PostMaker';
import LinkInBio from './LinkInBio';

const nyToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
const addD = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const monOf = d => addD(d, -((new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7));
const long = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const short = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const dow = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' });
const title = p => String(p.caption || '').split('\n').find(Boolean) || 'No caption yet';
const gone = p => ['Deleted', 'Skip'].includes(p.status);
const out = p => ['Posted', 'Manual'].includes(p.status);
const WORD = { Approved: 'Scheduled', Manual: 'Post by hand', Posted: 'Posted', Unconfirmed: 'Checking', Publishing: 'Posting', Proposed: 'Not scheduled', Draft: 'Not scheduled', 'Needs edit': 'Not scheduled', Expired: 'Missed', Failed: 'Failed' };
const MODES = [['grid', 'Grid'], ['feed', 'Feed'], ['weeks', 'Week'], ['month', 'Month']];
const WEEKS = 2; // always at least this week and the next
// The guided pop-up for a planned day (PostMaker, opened by PublishCalendar)
// The post types with any renames (Rules tab), for every part of the page
const Types = createContext(FEED_TYPES);
export const makeHref = (type, date) => `/ops/publish?${new URLSearchParams({ view: 'compose', make: type, date })}`;

// Social (Dec 16 2026): the painted feed. The page opens on the look: an example grid to study, with the guidelines and the seven post
// types beside it. "Schedule posts" moves to the working view: the grid with the planned days in it and, beside it, the next two weeks
// (each day's type decided by lib/ops/feedplan.js from the mix and the grid rule, each opening the guided pop-up for that type). Feed shows how it reads when scrolled; Week the same plan as two weeks of days; Month a whole month at a glance. One line at the top if
// anything failed to publish. Stories (This Week at EP, course promos) go out beside the grid, not in it.
export default function SocialCalendar({ plan }) {
  const [data, reload] = plan;
  const [start, setStart] = useState(monOf(nyToday()));
  const [month, setMonth] = useState(nyToday().slice(0, 7)); // the Month view's month, YYYY-MM
  const [stage, setStage] = useState('look'); // 'look' (study the feed) or 'schedule' (make and schedule posts)
  const [mode, setMode] = useState('grid');
  const [msg, setMsg] = useState('');
  const t = nyToday();
  const posts = data && !data.error ? [...data.rows, ...(data.past || [])].filter((r, i, a) => a.findIndex(x => x.row === r.row) === i)
    .map(r => ({ ...r.values, status: r.display_status || r.values.status, _row: r.row, _thumb: r.thumb, _raw: r.values })) : [];
  // The mix just saved here shows straight away (the sheet read is cached for a while)
  const [weights, setWeights] = useState(null);
  const [names, setNames] = useState(null);
  const TY = typesWith(names || data?.feedNames || {});
  const mix = weights || data?.feedWeights || DEFAULT_WEIGHTS;
  // The two weeks shown while scheduling: this week and next, moved later a week at a time with the arrows (drafting ahead)
  const [ahead0, setAhead0] = useState(0);
  const winStart = addD(monOf(t), 7 * ahead0), winEnd = addD(winStart, 13);
  const ahead = data && !data.error ? planFeed({ posts, from: t, days: Math.round((Date.parse(winEnd) - Date.parse(t)) / 864e5) + 1, weights: mix, today: t }) : [];
  const weeks = Array.from({ length: WEEKS }, (_, i) => addD(start, 7 * i)).map(mon => ({ mon, days: data && !data.error ? planFeed({ posts, from: mon, days: 7, weights: mix, today: t }) : [] }));
  // Failed posts dealt with here (rescheduled or dismissed) drop off the line straight away, as the sheet read is cached
  const [handled, setHandled] = useState([]);
  const [moving, setMoving] = useState(null); // { row, date, time } while a failed post's new slot is being picked
  const failed = posts.filter(p => p.status === 'Failed' && !handled.includes(p._row) && p.publish_date >= addD(t, -14)).sort((a, b) => a.publish_date.localeCompare(b.publish_date));
  const dismiss = async p => {
    const j = await api({ view: 'plan', skip: [{ row: p._row, before: { status: 'Failed' } }] });
    if (j.ok) setHandled(h => [...h, p._row]);
    setMsg(j.ok ? `The ${dow(p.publish_date)} ${short(p.publish_date)} post is dismissed. It won’t go out.` : j.error); reload();
  };
  const reschedule = async p => {
    const j = await api({ view: 'plan', reschedule: { row: p._row, publish_date: moving.date, publish_time_ET: moving.time } });
    if (j.ok) { setHandled(h => [...h, p._row]); setMoving(null); }
    setMsg(j.ok ? `Rescheduled for ${dow(moving.date)} ${short(moving.date)} at ${time(moving.time)}${j.status === 'Manual' ? ', to post by hand' : ''}.` : j.error); reload();
  };
  const live = posts.filter(p => !gone(p) && isFeed(p));
  const lib = data?.sanskrit;
  const [loading, setLoading] = useState(false);
  const loadLib = async () => {
    setLoading(true);
    const j = await api({ view: 'quotes', loadSanskrit: true });
    setLoading(false);
    setMsg(j.ok ? `The Sanskrit library is in the Quote Library: ${j.added} verses added${j.updated ? `, ${j.updated} brought up to date` : ''}.` : j.error); reload();
  };
  const toMake = ahead.filter(d => d.planned).length;
  // The grid shows the days ahead from today (however far the list beside it has been moved), above what is on Instagram now
  const [gridDays, setGridDays] = useState(7);
  const gridPlan = data && !data.error ? planFeed({ posts, from: t, days: 14, weights: mix, today: t }) : [];
  const shift = n => setAhead0(Math.max(0, n < -50 ? 0 : ahead0 + n));

  const pic = p => (
    <a key={p._row} href={postHref(p)} className={`sw-pic${SCHEDULED.includes(p.status) ? '' : ' not'}`} aria-label={`${time(p.publish_time_ET)} ${WORD[p.status] || p.status}: ${title(p).slice(0, 60)}`}>
      <span className="th">{p._thumb ? <img src={p._thumb} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span className="tx">{title(p).slice(0, 60)}</span>}</span>
      <span className="m"><span className="mono">{time(p.publish_time_ET)}</span><span>{kindLabel(p) || 'Feed'}</span><b className={`st s-${String(p.status).replace(/\s/g, '')}`}>{WORD[p.status] || p.status}</b></span>
    </a>);

  const week = w => (
    <section key={w.mon} className="sw-wk" aria-label={`Week of ${long(w.mon)}`}>
      <h2>{w.mon === monOf(t) ? 'This week' : w.mon === addD(monOf(t), 7) ? 'Next week' : 'Week of'} <span className="mono">{short(w.mon)} – {short(addD(w.mon, 6))}</span>
        <small>{w.days.filter(d => d.posts.some(p => SCHEDULED.includes(p.status))).length} of 7 scheduled</small></h2>
      <div className="soc-scroll"><div className="sw-week">
        {w.days.map(d => { const T = TY[d.type], made = d.posts.length > 0; return (
          <section key={d.date} className={`sw-day ${made ? (d.posts.some(p => SCHEDULED.includes(p.status)) ? 'done' : 'unscheduled') : d.missed ? 'missed' : 'missing'}${d.date === t ? ' today' : ''}`} aria-label={`${long(d.date)}: ${T ? T.name : 'nothing'}`}>
            <div className="dh"><b>{dow(d.date)}</b><span className="mono">{short(d.date)}</span></div>
            <span className={`sl${T?.wordy ? ' req' : ''}`}>{T ? `${T.name} · ${T.plain}` : made ? 'A post from before the feed rules' : 'Nothing went out'}</span>
            {[...d.posts, ...(d.extras || [])].sort((a, b) => timeKey(a.publish_time_ET).localeCompare(timeKey(b.publish_time_ET))).map(pic)}
            {d.planned && T && (
              <div className="sw-miss">
                <span className="cap">To make</span>
                <span>{T.look}</span>
                {data.canEdit && <a className="soc-btn small primary" href={makeHref(d.type, d.date)}>Make it</a>}
              </div>)}
          </section>); })}
      </div></div>
    </section>);

  return (
    <Types.Provider value={TY}>
    <div className="soc sw">
      <header className="soc-head">
        <div>
          <span className="eyebrow">Content · Social</span>
          <h1>Instagram Feed</h1>
          {stage === 'look' ? <p>How our Instagram grid looks. Study it before you make a post.</p>
            : data && !data.error && <p>{toMake ? `${toMake} of the next 14 days still to make` : 'The next 14 days are all made'}</p>}
        </div>
        {/* Dec 17 2026: the two views as one toggle, the one in use shaded. It alone sits here, so it never moves between views;
            Create Post is at the right end of the Schedule View's bar, level with the week arrows. */}
        <div className="soc-act">
          <div className="sw-views" role="group" aria-label="View">
            {[['schedule', 'Schedule View'], ['look', 'Template View']].map(([k, l]) => <button key={k} type="button" className={stage === k ? 'on' : ''} aria-pressed={stage === k} onClick={() => setStage(k)}>{l}</button>)}
          </div>
        </div>
      </header>

      {failed.length > 0 && (
        <div className="sw-failed" role="alert">
          <b>{failed.length} post{failed.length === 1 ? '' : 's'} failed to publish</b>
          {failed.map(p => (
            <div key={p._row} className="fr">
              <span className="fw"><a href={`/ops/publish?view=compose&row=${p._row}`}>{dow(p.publish_date)} {short(p.publish_date)}</a>{p._raw?.jake_notes ? <> · {String(p._raw.jake_notes).slice(0, 120)}</> : ''}</span>
              {moving?.row === p._row ? (
                <span className="fa">
                  <input type="date" aria-label="New date" value={moving.date} min={t} onChange={e => setMoving({ ...moving, date: e.target.value })} />
                  <input type="time" aria-label="New time (New York)" value={moving.time} onChange={e => setMoving({ ...moving, time: e.target.value })} />
                  <button type="button" className="soc-btn small primary" disabled={!moving.date || !moving.time} onClick={() => reschedule(p)}>Save</button>
                  <button type="button" className="soc-btn small" onClick={() => setMoving(null)}>Cancel</button>
                </span>
              ) : data?.canEdit && (
                <span className="fa">
                  <button type="button" className="soc-btn small" onClick={() => setMoving({ row: p._row, date: t, time: timeKey(p.publish_time_ET) === '99:99' ? '11:00' : timeKey(p.publish_time_ET) })}>Reschedule</button>
                  <a className="soc-btn small" href={`/ops/publish?view=compose&row=${p._row}`}>Edit</a>
                  <button type="button" className="soc-btn small" onClick={() => dismiss(p)}>Dismiss</button>
                </span>)}
            </div>))}
        </div>)}

      {msg && <p className="hint" role="status" style={{ margin: 0 }}>{msg}</p>}
      {stage === 'look' ? <LookView mix={data && !data.error ? mix : DEFAULT_WEIGHTS} examples={data && !data.error && data.feedExamples ? data.feedExamples : examplesOf([])} canChange={!!data?.canCategory} director={!!data?.director} setWeights={setWeights} setMsg={setMsg} reload={reload} names={names || data?.feedNames || {}} setNames={setNames} linkButtons={data?.linkButtons} />
        : !data ? <p className="ops-empty">Loading the feed…</p> : data.error ? <p className="ops-empty">{data.error}</p> : <>
        {lib && (lib.missing > 0 || lib.changed > 0) && data.canCategory && (
          <p className="sw-lib">{lib.missing === lib.total ? `The Sanskrit library (${lib.total} verses) isn’t in the Quote Library yet, so its verses can’t go on a post or a Sanskrit card.`
            : `The Sanskrit library file (${lib.date}) has ${lib.missing ? `${lib.missing} verses not yet in the Quote Library` : ''}${lib.missing && lib.changed ? ' and ' : ''}${lib.changed ? `${lib.changed} verses changed` : ''}.`}
            {' '}<button type="button" className="soc-btn small primary" disabled={loading} onClick={loadLib}>{loading ? 'Loading…' : lib.missing === lib.total ? 'Load the Sanskrit library' : 'Bring it up to date'}</button></p>)}
        <div className={`sw-bar${mode === 'grid' || mode === 'feed' ? ` split ${mode}` : ''}`}>
          <div className="ops-kinds" role="group" aria-label="View">{MODES.map(([k, l]) => <button key={k} type="button" className={`chip${mode === k ? ' on' : ''}`} aria-pressed={mode === k} onClick={() => setMode(k)}>{l}</button>)}</div>
          {mode === 'weeks' && <>
            <button className="soc-btn small" onClick={() => setStart(addD(start, -7))} aria-label="Earlier week">←</button>
            <button className="soc-btn small" onClick={() => setStart(monOf(t))} disabled={start === monOf(t)}>This week</button>
            <button className="soc-btn small" onClick={() => setStart(addD(start, 7))} aria-label="Later week">→</button>
          </>}
          {(mode === 'grid' || mode === 'feed') && <span className="sw-nav">
            <button type="button" className="soc-btn small" onClick={() => shift(-1)} disabled={winStart <= monOf(t)} aria-label="A week earlier">←</button>
            <b>{short(winStart < t ? t : winStart)} – {short(addD(winStart, 13))}</b>
            <button type="button" className="soc-btn small" onClick={() => shift(1)} aria-label="A week later, to draft further ahead">→</button>
            {winStart > monOf(t) && <button type="button" className="pm-linkbtn" onClick={() => shift(-99)}>Back to this week</button>}
          </span>}
          {mode === 'month' && <>
            <button className="soc-btn small" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Earlier month">←</button>
            <button className="soc-btn small" onClick={() => setMonth(t.slice(0, 7))} disabled={month === t.slice(0, 7)}>This month</button>
            <button className="soc-btn small" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Later month">→</button>
          </>}
          {/* Dec 18 2026: Media opens the Library (pictures, videos, quotes, Add in bulk) as a popup, just left of Create Post. The two are
              one group on the dates' line, Create Post's right edge level with the week cards' right edge; they wrap together, never apart. */}
          <span className="sw-make">
            <a className="soc-btn sw-media" href="/ops/publish?view=media">Media</a>
            {data.canEdit && <a className="soc-btn primary sw-create" href="/ops/publish?view=create">Create Post</a>}
          </span>
        </div>
        {mode === 'weeks' && weeks.map(week)}
        {mode === 'month' && <MonthView month={month} posts={posts} mix={mix} t={t} canEdit={data.canEdit} />}
        {mode === 'grid' && <GridView live={live} plan={gridPlan} insta={data.instagram || []} days={gridDays} setDays={setGridDays} t={t} canEdit={data.canEdit} reload={reload} setMsg={setMsg}>
          <ScheduleSide ahead={ahead} t={t} data={data} posts={posts} winStart={winStart} />
        </GridView>}
        {mode === 'feed' && <FeedView live={live} t={t}><ScheduleSide ahead={ahead} t={t} data={data} posts={posts} winStart={winStart} /></FeedView>}
      </>}
    </div>
    </Types.Provider>
  );
}

// How the profile will look: the newest feed posts, three across, with the planned days not yet made in their places (dashed, with
// their type). Drag one made tile onto another to swap their times.
// The Month view: the whole month as a calendar, Monday first. Each day shows its post (or the type still to make, or nothing if the
// day has passed), and any stories that day as a small line beneath.
const shiftMonth = (m, by) => { const d = new Date(`${m}-15T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + by); return d.toISOString().slice(0, 7); };
const monthName = m => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
function MonthView({ month, posts, mix, t, canEdit }) {
  const FT = useContext(Types);
  const first = monOf(`${month}-01`), lastDay = addD(shiftMonth(month, 1) + '-01', -1), end = addD(monOf(lastDay), 6);
  const days = planFeed({ posts, from: first, days: Math.round((Date.parse(end) - Date.parse(first)) / 864e5) + 1, weights: mix, today: t });
  const stories = posts.filter(p => p.media_kind === 'story' && !gone(p));
  const inMonth = days.filter(d => d.date.startsWith(month));
  const made = inMonth.filter(d => d.posts.some(p => SCHEDULED.includes(p.status))).length, todo = inMonth.filter(d => d.planned && d.type).length;
  return (
    <section className="sm" aria-label={monthName(month)}>
      <h2>{monthName(month)} <small>{made} scheduled{todo ? ` · ${todo} to make` : ''} · {stories.filter(p => p.publish_date.startsWith(month)).length} stories</small></h2>
      <div className="soc-scroll"><div className="sm-cal">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => <span key={d} className="sm-dow">{d}</span>)}
        {days.map(d => {
          const T = FT[d.type], p = [...d.posts, ...(d.extras || [])].sort((a, b) => timeKey(a.publish_time_ET).localeCompare(timeKey(b.publish_time_ET)))[0];
          const st = stories.filter(x => x.publish_date === d.date), out = !d.date.startsWith(month);
          return (
            <div key={d.date} className={`sm-day${out ? ' out' : ''}${d.date === t ? ' today' : ''}${d.missed ? ' past' : ''}`} aria-label={`${long(d.date)}: ${p ? title(p).slice(0, 60) : T ? `${T.name} to make` : 'no post'}`}>
              <span className="sm-n">{dnum(d.date)}</span>
              {p ? (
                <a href={postHref(p)} className={`sm-post${SCHEDULED.includes(p.status) ? '' : ' not'}`} title={`${time(p.publish_time_ET)} · ${WORD[p.status] || p.status}`}>
                  {p._thumb ? <img src={p._thumb} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span className="tx">{title(p).slice(0, 40)}</span>}
                  <b className={`st s-${String(p.status).replace(/\s/g, '')}`}>{WORD[p.status] || p.status}</b>
                  {d.posts.length > 1 && <i className="more">+{d.posts.length - 1}</i>}
                </a>
              ) : null}
              {d.planned && T && (!p || (d.extras || []).length) ? (
                canEdit && !out ? <a href={makeHref(d.type, d.date)} className="sm-plan"><b>{T.name}</b><span>Make it</span></a>
                  : <span className="sm-plan quiet"><b>{T.name}</b></span>
              ) : d.missed && !out ? <span className="sm-none">Nothing went out</span> : null}
              {st.map(x => <a key={x._row} href={postHref(x)} className="sm-story"><i aria-hidden="true" />{x.template_id === 'thisweek' ? 'This Week at EP' : 'Story'}</a>)}
            </div>);
        })}
      </div></div>
    </section>);
}

// The grid as the profile will look: the days ahead (made posts, and the planned days not yet made, dashed with their type), newest first,
// above the newest posts on Instagram now, so the next post can be judged beside the real ones. Drag one made, upcoming tile onto
// another to swap their times. `days` sets how far ahead the grid looks (the list beside it keeps its own two weeks).
const AHEAD = [[3, '3 days'], [7, '1 week'], [14, '2 weeks']];
function GridView({ live, plan, insta, days, setDays, t, canEdit, reload, setMsg, children }) {
  const FT = useContext(Types);
  const [drag, setDrag] = useState(null);
  const end = addD(t, days - 1);
  const onInsta = new Set(insta.map(x => x.id));
  // Upcoming: today on, not yet on Instagram (a post that went out today moves down into the real ones)
  const coming = live.filter(p => p.publish_date >= t && p.publish_date <= end && p.status !== 'Posted' && p.status !== 'Expired' && !onInsta.has(p.ig_feed_id || p._raw?.ig_feed_id));
  const planned = plan.filter(d => d.planned && d.type && d.date <= end).map(d => ({ _plan: true, _row: `plan-${d.date}`, publish_date: d.date, publish_time_ET: '11:00', type: d.type }));
  const ahead = [...coming, ...planned].sort((a, b) => (b.publish_date + timeKey(b.publish_time_ET)).localeCompare(a.publish_date + timeKey(a.publish_time_ET)));
  // What is on the profile now: Instagram itself where it can be read, else the posts that went out from here
  const real = insta.length ? insta.map(x => ({ _ig: true, _row: `ig-${x.id}`, ...x }))
    : live.filter(p => out(p) && p.publish_date <= t).sort((a, b) => (b.publish_date + timeKey(b.publish_time_ET)).localeCompare(a.publish_date + timeKey(a.publish_time_ET))).slice(0, 9).map(p => ({ ...p, _ig: true, _mine: true }));
  const swap = async (a, b) => {
    if (!a || !b || a._plan || b._plan || a._ig || b._ig || a._row === b._row || out(a) || out(b)) return;
    const j = await api({ view: 'plan', swap: [{ row: a._row, before: a._raw }, { row: b._row, before: b._raw }] });
    setMsg(j.ok ? 'Swapped their times.' : j.error || 'Couldn’t move it'); reload();
  };
  const realTile = (p, i) => p._mine ? (
    <li key={p._row} className={`ig${i === 0 ? ' latest' : ''}`}><a href={postHref(p)} aria-label={`On Instagram since ${long(p.publish_date)}: ${title(p).slice(0, 40)}`}>{p._thumb ? <img src={p._thumb} alt="" loading="lazy" referrerPolicy="no-referrer" /> : null}<span>{i === 0 ? 'Latest · ' : ''}{short(p.publish_date)}</span></a></li>
  ) : (
    <li key={p._row} className={`ig${i === 0 ? ' latest' : ''}`}><a href={p.permalink || undefined} target="_blank" rel="noopener" aria-label={`On Instagram since ${p.date ? long(p.date) : 'recently'}: ${p.caption.slice(0, 40)}`}>
      {p.thumb ? <img src={p.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <em className="tx">{p.caption.slice(0, 70) || 'A post on Instagram'}</em>}<span>{i === 0 ? 'Latest · ' : ''}{p.date ? short(p.date) : 'On Instagram'}</span></a></li>);
  return (
    <div className="soc-main">
      <div className="soc-phone">
        <div className="who"><i /><span><b>embodiedphilosophy</b><small>the next {AHEAD.find(a => a[0] === days)?.[1]}, above what’s on Instagram now</small></span>
          <span className="sw-ahead" role="group" aria-label="How far ahead the grid looks">{AHEAD.map(([n, l]) => <button key={n} type="button" className={`chip${days === n ? ' on' : ''}`} aria-pressed={days === n} onClick={() => setDays(n)}>{l}</button>)}</span></div>
        <ul className="soc-g3">{ahead.map(p => p._plan ? (
          <li key={p._row} className="plan"><a href={makeHref(p.type, p.publish_date)} aria-label={`${long(p.publish_date)}: make the ${FT[p.type].name} post`}>
            <span className="pt"><i style={{ background: FT[p.type].colour }} />{FT[p.type].name}<small>{FT[p.type].plain}</small></span>{canEdit && <span className="go">Make it</span>}<span>{short(p.publish_date)}</span></a></li>
        ) : (
          <li key={p._row} className={`${SCHEDULED.includes(p.status) ? '' : 'prop'}${drag === p._row ? ' drag' : ''}`} draggable={canEdit}
            onDragStart={() => setDrag(p._row)} onDragEnd={() => setDrag(null)} onDragOver={e => { if (drag != null) e.preventDefault(); }} onDrop={() => { swap(ahead.find(x => x._row === drag), p); setDrag(null); }}>
            <a href={postHref(p)} aria-label={`${long(p.publish_date)}: ${title(p).slice(0, 40)}`}>{p._thumb ? <img src={p._thumb} alt="" loading="lazy" referrerPolicy="no-referrer" /> : null}<span>{short(p.publish_date)}</span></a>
          </li>))}
          {real.map(realTile)}</ul>
        {!ahead.length && !real.length && <p className="ops-empty">Nothing planned.</p>}
        {real.length > 0 && <p className="sw-legend"><i className="up" aria-hidden="true" /> Coming up <i className="now" aria-hidden="true" /> On Instagram now{insta.length ? '' : ' (as posted from here: Instagram couldn’t be read just now)'}</p>}
      </div>
      {children}
    </div>
  );
}

const often = n => n === 0 ? 'Not in the mix' : n === 0.5 ? 'Every other week' : n === 1 ? 'Once a week' : `${n} times a week`;

// The look: an example grid drawn from the real templates with EP paintings, and beside it the guidelines and the seven post types
function LookView({ mix, examples: loaded, canChange, director, setWeights, setMsg, reload, names, setNames, linkButtons }) {
  const FT = useContext(Types);
  // Post types open their example post in a pop-up; editors and approvers can remake an example in the guided pop-up, or reset it
  const [open, setOpen] = useState(null), [making, setMaking] = useState(null), [saved, setSaved] = useState(null);
  const examples = saved || loaded;
  // The mix (how often each type comes round) is changed on the post type cards: editors and approvers only
  const [editing, setEditing] = useState(false), [draft, setDraft] = useState(mix), [saving, setSaving] = useState(false);
  const step = (k, by) => setDraft(d => ({ ...d, [k]: Math.max(0, Math.min(7, (Number(d[k]) || 0) + by)) }));
  const save = async () => {
    setSaving(true);
    const j = await api({ view: 'plan', feedWeights: draft });
    setSaving(false);
    if (j.ok) { setWeights(j.weights); setEditing(false); setMsg('The mix is saved. The days not yet made follow it now.'); reload(); } else setMsg(j.error);
  };
  const shown = editing ? draft : mix;
  return (<>
    <div className="soc-main">
      <div className="soc-phone look">
        <div className="who"><i /><span><b>embodiedphilosophy</b><small>an example of the feed</small></span></div>
        <ul className="soc-g3 look">{EXAMPLE_GRID.map(src => <li key={src}><img src={src} alt="" /></li>)}</ul>
      </div>
      <aside className="fl" aria-label="Guidelines">
        <section>
          <h2>Guidelines &amp; Best Practices</h2>
          <p className="fl-intro">Use this checklist when choosing, preparing, and scheduling posts.</p>
          <ol className="fl-rules">{RULES_TEXT.map(([h, b]) => <li key={h}><b>{h}</b><span>{b}</span></li>)}</ol>
          <p className="fl-check">{RULES_CHECK}</p>
        </section>
      </aside>
    </div>
    <section className="fl-typerow" aria-label="Post types">
      <div className="fl-typehead"><div className="fl-typetitle"><h2>Post Types</h2><span className="sub">{editing ? `${weeklyTotal(shown)} posts a week. A half means every other week; at most half the posts can carry words.` : 'Click to see an Example Post'}</span></div>
        {canChange && (editing ? <span className="fl-typeact"><button type="button" className="soc-btn small primary" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save the mix'}</button><button type="button" className="soc-btn small" onClick={() => { setDraft(mix); setEditing(false); }}>Cancel</button></span>
          : <button type="button" className="soc-btn small" onClick={() => { setDraft(mix); setEditing(true); }}>Change the mix</button>)}</div>
      <div className="soc-scroll"><ul className="fl-types">{TYPE_KEYS.map(k => { const T = FT[k]; return (
        <li key={k}><button type="button" className="fl-open" onClick={() => setOpen(k)} aria-label={`See an example ${T.name} post`}>
          <img src={examples[k].slides[0].src} alt="" referrerPolicy="no-referrer" />
          <b>{T.name}</b><span className="pl">{T.plain}</span>
          <p>{T.look}</p></button>
          <span className="meta"><span className={`tag${T.wordy ? ' w' : ''}`}>{k === 'rsi' ? 'Painting, or arch' : T.wordy ? 'Carries words' : 'Led by a painting'}</span>{editing ? <span className="stp"><button type="button" className="soc-btn small" aria-label={`Fewer ${T.name}`} onClick={() => step(k, -0.5)}>−</button><b>{draft[k]}</b><button type="button" className="soc-btn small" aria-label={`More ${T.name}`} onClick={() => step(k, 0.5)}>+</button></span> : <span>{often(mix[k])}</span>}</span></li>); })}</ul></div>
    </section>
    <LinkInBio buttons={linkButtons} canChange={canChange} setMsg={setMsg} />
    {open && !making && <ExamplePost type={open} example={examples[open]} canChange={canChange} onClose={() => setOpen(null)} onEdit={() => setMaking(open)}
      onRename={async (name, plain, reset) => { const j = await api({ view: 'plan', feedName: { type: open, name, plain, ...(reset && { reset: true }) } }); if (j.ok) { setNames(j.names); setMsg(reset ? 'The original name is back.' : `Renamed: ${name}.`); reload(); return true; } return j.error || 'Couldn’t save the name. Try again in a minute.'; }}
      onReset={async () => { const j = await api({ view: 'plan', feedExample: { type: open, reset: true } }); if (j.ok) { setSaved(j.examples); setMsg(`The ${FT[open].name} example is back to the original.`); reload(); } else setMsg(j.error); }} />}
    {making && <PostMaker type={making} example={examples[making]} names={names} onRenamed={setNames} canPublish director={director} onClose={() => setMaking(null)}
      onDone={(m, ex) => { if (ex) setSaved(ex); setMaking(null); setMsg(m); reload(); }} />}
  </>);
}

// One type's example post, as it would read on Instagram: the pictures (a carousel steps through its slides) and the caption
function ExamplePost({ type, example, canChange, onClose, onEdit, onReset, onRename }) {
  const T = useContext(Types)[type], n = example.slides.length;
  const [renaming, setRenaming] = useState(null); // { name, plain } while renaming
  const [i, setI] = useState(0);
  const [confirm, setConfirm] = useState(false);
  const tall = type === 'reel' && !example.custom ? ' tall' : '';
  return (
    <div className="ops-se-modal" role="dialog" aria-modal="true" aria-label={`Example ${T.name} post`} onClick={e => { if (e.target === e.currentTarget) onClose(); }} onKeyDown={e => { if (e.key === 'Escape') onClose(); if (e.key === 'ArrowRight') setI(Math.min(n - 1, i + 1)); if (e.key === 'ArrowLeft') setI(Math.max(0, i - 1)); }}>
      <div className="ops-se-comp ex-pop">
        <header className="ex-head">{renaming ? (
          <form className="ex-rename" onSubmit={async e => { e.preventDefault(); const r = await onRename(renaming.name.trim(), renaming.plain.trim()); if (r === true) setRenaming(null); else setRenaming({ ...renaming, error: r }); }}>
            <span className="eyebrow">Rename this post type</span>
            <label><span>Name</span><input value={renaming.name} maxLength={40} required autoFocus onChange={e => setRenaming({ ...renaming, name: e.target.value })} /></label>
            <label><span>Short description</span><input value={renaming.plain} maxLength={60} onChange={e => setRenaming({ ...renaming, plain: e.target.value })} /></label>
            <span className="ex-act"><button type="submit" className="soc-btn small primary">Save the name</button><button type="button" className="soc-btn small" onClick={() => setRenaming(null)}>Cancel</button>
              {T.renamed && <button type="button" className="soc-btn small" onClick={async () => { const r = await onRename('', '', true); if (r === true) setRenaming(null); else setRenaming({ ...renaming, error: r }); }}>Use the original name</button>}</span>
            {renaming.error && <span className="sub" role="alert">{renaming.error}</span>}
          </form>)
          : <div><span className="eyebrow">Example post</span><h2>{T.name} <small>{T.plain}</small></h2>{canChange && <button type="button" className="ex-renamebtn" onClick={() => setRenaming({ name: T.name, plain: T.plain })}>Rename</button>}</div>}
          <button type="button" className="soc-btn small" onClick={onClose} autoFocus>Close</button></header>
        <article className="ex-post">
          <div className="who"><i /><b>embodiedphilosophy</b>{n > 1 && <span className="mono">{i + 1} / {n}</span>}</div>
          <div className={`ex-pic${tall}`}>
            <img src={example.slides[i].src} alt={`${T.name} example${n > 1 ? `, slide ${i + 1} of ${n}` : ''}`} referrerPolicy="no-referrer" />
            {n > 1 && i > 0 && <button type="button" className="ex-arrow l" aria-label="Previous slide" onClick={() => setI(i - 1)}>‹</button>}
            {n > 1 && i < n - 1 && <button type="button" className="ex-arrow r" aria-label="Next slide" onClick={() => setI(i + 1)}>›</button>}
          </div>
          {n > 1 && <div className="pm-dots" role="group" aria-label="Slides">{example.slides.map((_, k) => <button key={k} type="button" className={k === i ? 'on' : ''} aria-label={`Slide ${k + 1}`} aria-pressed={k === i} onClick={() => setI(k)} />)}</div>}
          <p className="ex-cap"><b>embodiedphilosophy</b> {example.caption}</p>
        </article>
        <p className="sub ex-look">{T.look}</p>
        {canChange && <div className="ex-act">
          <button type="button" className="soc-btn primary small" onClick={onEdit}>Edit this example</button>
          {example.custom && (confirm ? <><span className="sub">Go back to the original example?</span><button type="button" className="soc-btn small" onClick={onReset}>Yes, reset it</button><button type="button" className="soc-btn small" onClick={() => setConfirm(false)}>Keep mine</button></>
            : <button type="button" className="soc-btn small" onClick={() => setConfirm(true)}>Reset to the original</button>)}
        </div>}
      </div>
    </div>);
}

const PILL = { Approved: ['Scheduled', 'ok'], Manual: ['Post by hand', 'soon'], Posted: ['Posted', 'ok'], Unconfirmed: ['Checking', 'soon'], Publishing: ['Posting', 'soon'], Proposed: ['Not scheduled', 'soon'], Draft: ['Not scheduled', 'soon'], 'Needs edit': ['Needs a change', 'risk'], Expired: ['Missed', 'mute'], Failed: ['Failed', 'risk'] };
const Pill = ({ status, todo, missed }) => { const [w, k] = todo ? ['To make', 'todo'] : missed ? ['Nothing went out', 'mute'] : PILL[status] || [status, 'mute']; return <span className={`fs-pill ${k}`}>{w}</span>; };
const dnum = d => new Date(d + 'T12:00:00Z').getUTCDate();

// Beside the grid and the feed while scheduling: this week and next as a list by week, and the stories
function ScheduleSide({ ahead, t, data, posts, winStart }) {
  const FT = useContext(Types);
  const firstTodo = ahead.find(d => d.planned && d.type);
  // Two weeks, in order: Monday to Sunday (this week from today), with arrows to draft further ahead
  const weeks = [winStart, addD(winStart, 7)].map(mon => ({ mon, days: ahead.filter(d => d.date >= mon && d.date <= addD(mon, 6)) })).filter(w => w.days.length);
  const label = mon => mon === monOf(t) ? 'This week' : mon === addD(monOf(t), 7) ? 'Next week' : `Week of ${short(mon)}`;
  const storyHref = date => `/ops/publish?${new URLSearchParams({ view: 'compose', kind: 'story', date })}`;
  return (
    <aside className="fs" aria-label="Posts to schedule">
      {weeks.map(w => { const ready = w.days.filter(d => d.posts.some(p => SCHEDULED.includes(p.status))).length, todo = w.days.filter(d => d.planned).length; return (
        <section key={w.mon} className="fs-card">
          <header><h2>{label(w.mon)}</h2><span>{short(w.days[0].date)} – {short(w.days[w.days.length - 1].date)}</span>
            <span className="fs-count">{todo ? `${todo} to make` : 'All made'} · {ready} scheduled</span></header>
          <ol className="fs-days">{w.days.map(d => { const T = FT[d.type], p = d.posts[0]; return (
            <li key={d.date} className={`${d.date === t ? 'today' : ''}${d.missed ? ' past' : ''}`}>
              <span className="fs-date"><b>{dnum(d.date)}</b><small>{dow(d.date)}</small></span>
              <span className="fs-thumb">{p?._thumb ? <img src={p._thumb} alt="" loading="lazy" referrerPolicy="no-referrer" /> : T && !p ? <img src={T.example} alt="" className="ex" /> : null}</span>
              <span className="fs-what"><b>{T ? T.name : p ? 'Earlier post' : 'No post'}</b><small>{T ? T.plain : p ? 'Made before the feed rules' : ''}{p ? ` · ${time(p.publish_time_ET)}` : ''}</small>
                {(d.extras || []).map(x => <a key={x._row} className="fs-extra" href={postHref(x)}>+ {x.content_pillar || 'Post'} beside it · {time(x.publish_time_ET)}</a>)}</span>
              <Pill status={p?.status} todo={d.planned} missed={d.missed} />
              <span className="fs-go">{d.planned && T ? (data.canEdit && <a className={`soc-btn small${d === firstTodo ? ' primary' : ''}`} href={makeHref(d.type, d.date)}>Make it</a>) : p ? <a className="soc-btn small quiet" href={postHref(p)}>Open</a> : null}</span>
            </li>); })}</ol>
        </section>); })}
      <section className="fs-card">
        <header><h2>Stories</h2><span>Beside the grid, so the grid keeps its look</span></header>
        {weeks.map(w => {
          const sunday = addD(w.mon, 6), from = w.mon < t ? t : w.mon;
          const tw = posts.find(p => isThisWeekPost(p) && p.publish_date === sunday && !gone(p));
          const promos = promosFor(w.mon, data.campaigns || []);
          const others = posts.filter(p => p.media_kind === 'story' && !isThisWeekPost(p) && !gone(p) && p.publish_date >= w.mon && p.publish_date <= sunday)
            .sort((a, b) => (a.publish_date + timeKey(a.publish_time_ET)).localeCompare(b.publish_date + timeKey(b.publish_time_ET)));
          return (
            <div key={w.mon} className="fs-sweek">
              <h3>{label(w.mon)} <span>{short(w.days[0].date)} – {short(sunday)}</span></h3>
              <ul className="fs-stories">
                {sunday >= t && <li><span className="ring" aria-hidden="true"><i /></span>
                  <span className="fs-what"><b>This Week at EP</b><small>{dow(sunday)} {short(sunday)} · 9:00 ET · the next week’s sessions</small></span>
                  {tw ? <Pill status={tw.status} /> : <span className="fs-pill todo">To make</span>}
                  <span className="fs-go">{tw ? <a className="soc-btn small quiet" href={postHref(tw)}>Open</a> : data.canEdit && <a className="soc-btn small" href={`/ops/publish?view=this-week&date=${sunday}`}>Build it</a>}</span></li>}
                {promos.map(c => (
                  <li key={c.campaign}><span className="ring" aria-hidden="true"><i /></span>
                    <span className="fs-what"><b>{c.campaign}</b><small>Course promo · its window runs {short(c.starts)} – {short(c.ends)}</small></span>
                    <span className="fs-pill todo">Promo</span>
                    <span className="fs-go">{data.canEdit && <a className="soc-btn small" href={`/ops/publish?${new URLSearchParams({ view: 'compose', kind: 'story', type: 'Past or upcoming course', date: from })}`}>Make a story</a>}</span></li>))}
                {others.map(p => (
                  <li key={p._row}><span className="ring" aria-hidden="true"><i /></span>
                    <span className="fs-what"><b>{title(p).slice(0, 60)}</b><small>{dow(p.publish_date)} {short(p.publish_date)} · {time(p.publish_time_ET)}</small></span>
                    <Pill status={p.status} />
                    <span className="fs-go"><a className="soc-btn small quiet" href={postHref(p)}>Open</a></span></li>))}
                {data.canEdit && <li className="add"><a className="soc-btn small" href={storyHref(from)}>+ Add a story</a></li>}
              </ul>
            </div>);
        })}
      </section>
    </aside>
  );
}

// How the feed reads to someone scrolling: posts in order, soonest first, with stories along the top
function FeedView({ live, t, children }) {
  const feed = live.filter(p => p.media_kind !== 'story').sort((a, b) => (a.publish_date + timeKey(a.publish_time_ET)).localeCompare(b.publish_date + timeKey(b.publish_time_ET))).filter(p => p.publish_date >= addD(t, -3)).slice(0, 16);
  const stories = live.filter(p => p.media_kind === 'story' && p.publish_date >= t).slice(0, 8);
  return (
    <div className="soc-main">
      <div className="soc-phone feed">
        <div className="fh"><b>Instagram</b><span className="sub">feed preview · soonest first</span></div>
        <div className="soc-stories">{stories.length ? stories.map(p => <span key={p._row}><i />{short(p.publish_date)}</span>) : <span className="sub">No stories planned</span>}</div>
        <div className="soc-feed">{feed.map(p => (
          <article key={p._row} className={p.status === 'Expired' ? 'out' : ''}>
            <div className="hd"><i /><div><b>embodiedphilosophy</b><small className="mono">{day(p.publish_date)} · {time(p.publish_time_ET)}</small></div><b className={`st s-${String(p.status).replace(/\s/g, '')}`}>{WORD[p.status] || p.status}</b></div>
            <a className="media" href={postHref(p)}>{p._thumb && <img src={p._thumb} alt="" loading="lazy" referrerPolicy="no-referrer" />}</a>
            <div className="body">
              {p.pillar && <div className="tags"><span className="pl">{p.pillar}</span>{kindLabel(p) && <span className="pl">{kindLabel(p)}</span>}</div>}
              <p><b>embodiedphilosophy</b> {title(p).slice(0, 140)}</p>
            </div>
          </article>))}
          {!feed.length && <p className="ops-empty" style={{ padding: 14 }}>Nothing planned.</p>}</div>
      </div>
      {children}
    </div>
  );
}
