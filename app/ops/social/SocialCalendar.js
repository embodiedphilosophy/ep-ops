'use client';
import { useState } from 'react';
import { api, day, time, kindLabel } from '../content/SocialEngine';
import { POST_TYPES, isFeed, timeKey } from '@/lib/ops/socialengine';
import { WEEKDAYS, categoryFor } from '@/lib/ops/socialrules';
import { weekSlots, weekReady, SCHEDULED, postHref, categoryOnce } from '@/lib/ops/socialweek';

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
const composeHref = (slot, date, concept) => slot.key === 'thisweek' ? `/ops/publish?view=this-week&date=${date}`
  : `/ops/publish?${new URLSearchParams({ view: 'compose', date, ...(slot.type && { type: slot.type }), ...(slot.kind && slot.kind !== 'single' && { kind: slot.kind }), ...(slot.key === 'concept' && concept && { concept: concept.id }) })}`;
const PRESET = ['Yoga concept', '', 'Course clip', '', '', '', 'This Week at EP'];
const MODES = [['weeks', 'Weeks'], ['grid', 'Grid'], ['feed', 'Feed']];
const WEEKS = 2; // always at least this week and the next

// Social (Dec 15 2026): each week is preset with seven posts, one a day (lib/ops/socialweek.js), and the page always shows two weeks.
// Each day shows the pictures of what is scheduled, or what's missing with a button to make it. Grid and Feed show how the profile and
// the feed will look. One line at the top if anything failed to publish. Saving a post schedules it.
export default function SocialCalendar({ plan }) {
  const [data, reload] = plan;
  const [start, setStart] = useState(monOf(nyToday()));
  const [mode, setMode] = useState('weeks');
  const [editing, setEditing] = useState(false);
  const [scope, setScope] = useState('standing'); // 'standing' or the Monday of one week
  const [msg, setMsg] = useState('');
  const t = nyToday();
  const posts = data && !data.error ? [...data.rows, ...(data.past || [])].filter((r, i, a) => a.findIndex(x => x.row === r.row) === i)
    .map(r => ({ ...r.values, status: r.display_status || r.values.status, _row: r.row, _thumb: r.thumb, _raw: r.values })) : [];
  // The sheet read is cached for a while, so a change made here shows straight away from what was saved
  const [mine, setMine] = useState([]);
  const sameRow = (a, b) => String(a.weekday).toLowerCase() === String(b.weekday).toLowerCase() && /week/i.test(a.scope || '') === /week/i.test(b.scope || '') && (!/week/i.test(a.scope || '') || String(a.week_of).slice(0, 10) === String(b.week_of).slice(0, 10));
  const cats = [...(data?.dayCategories || []).filter(r => !mine.some(m => sameRow(m, r))), ...mine];
  const weeks = Array.from({ length: WEEKS }, (_, i) => addD(start, 7 * i)).map(mon => {
    const slots = weekSlots(mon, { categories: cats, campaigns: data?.campaigns || [] });
    const weekPosts = posts.filter(p => p.publish_date >= mon && p.publish_date <= addD(mon, 6));
    return { mon, slots, ...weekReady(slots, weekPosts, t) };
  });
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
  const openDays = weeks[0].slots.map((s, i) => [s, i]);
  // The yoga concept of each week shown (from the Sanskrit library, rotating so none repeats until all have had a turn)
  const lib = data?.sanskrit;
  const [loading, setLoading] = useState(false);
  const loadLib = async () => {
    setLoading(true);
    const j = await api({ view: 'quotes', loadSanskrit: true });
    setLoading(false);
    setMsg(j.ok ? `The Sanskrit library is in the Quote Library: ${j.added} verses added${j.updated ? `, ${j.updated} brought up to date` : ''}.` : j.error); reload();
  };
  const setCat = async (weekday, category) => {
    const once = scope !== 'standing';
    const j = await api({ view: 'plan', dayCategory: { weekday, category, scope: once ? 'week' : 'standing', week_of: once ? scope : start } });
    if (j.ok) { const row = { weekday, category, scope: once ? 'week_of' : 'standing', week_of: once ? scope : '' }; setMine(m => [...m.filter(x => !sameRow(x, row)), row]); }
    setMsg(j.ok ? `${weekday}: ${category || (once ? 'as preset' : 'any post')}${once ? ` for the week of ${long(scope)} only` : ' every week'}.` : j.error); reload();
  };

  const pic = (p, slot) => (
    <a key={p._row} href={postHref(p)} className={`sw-pic${SCHEDULED.includes(p.status) ? '' : ' not'}`} aria-label={`${time(p.publish_time_ET)} ${WORD[p.status] || p.status}: ${title(p).slice(0, 60)}`}>
      <span className="th">{p._thumb ? <img src={p._thumb} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span className="tx">{title(p).slice(0, 60)}</span>}</span>
      <span className="m"><span className="mono">{time(p.publish_time_ET)}</span><span>{kindLabel(p) || 'Feed'}</span><b className={`st s-${String(p.status).replace(/\s/g, '')}`}>{WORD[p.status] || p.status}</b></span>
      {p.pillar && slot.type && p.pillar !== slot.type && <span className="ty">{p.pillar}</span>}
    </a>);

  const week = w => { const concept = data?.concepts?.[w.mon]; return (
    <section key={w.mon} className="sw-wk" aria-label={`Week of ${long(w.mon)}`}>
      <h2>{w.mon === monOf(t) ? 'This week' : w.mon === addD(monOf(t), 7) ? 'Next week' : 'Week of'} <span className="mono">{short(w.mon)} – {short(addD(w.mon, 6))}</span>
        <small>{w.ready === 7 ? 'All seven posts are scheduled' : `${w.ready} of 7 scheduled · ${7 - w.ready} still to do`}</small></h2>
      <div className="soc-scroll"><div className="sw-week">
        {w.slots.map((s, i) => { const d = w.days[i]; return (
          <section key={s.date} className={`sw-day ${d.state}${s.date === t ? ' today' : ''}`} aria-label={`${WEEKDAYS[i]} ${long(s.date)}: ${s.label}`}>
            <div className="dh"><b>{dow(s.date)}</b><span className="mono">{short(s.date)}</span></div>
            <span className={`sl${s.required ? ' req' : ''}`}>{s.label}{s.switched && <small> · instead of {s.switched.toLowerCase()} this week</small>}</span>
            {[...d.posts].sort((a, b) => timeKey(a.publish_time_ET).localeCompare(timeKey(b.publish_time_ET))).map(p => pic(p, s))}
            {d.state === 'missing' && (
              <div className="sw-miss">
                <span className="cap">Missing</span>
                <span>{s.key === 'concept' && concept ? <>{w.mon === monOf(t) ? 'This week' : 'That week'}: <b className="sw-term">{concept.line}</b></> : s.hint}</span>
                {data.canEdit && <a className="soc-btn small primary" href={composeHref(s, s.date, concept)}>{s.key === 'thisweek' ? 'Build it' : 'Create'}</a>}
              </div>)}
            {d.state === 'unscheduled' && <span className="sw-note">Not scheduled yet: open it and press Schedule</span>}
            {d.state === 'missed' && !d.posts.length && <span className="sw-note">Nothing went out</span>}
            {d.still && <span className="sw-note">The week still needs a {s.label.toLowerCase()}{data.canEdit && <> · <a href={composeHref(s, s.date, concept)}>add one</a></>}</span>}
          </section>); })}
      </div></div>
    </section>); };

  return (
    <div className="soc sw">
      <header className="soc-head">
        <div>
          <span className="eyebrow">Content · Social</span>
          <h1>{short(start)} – {long(addD(start, 7 * WEEKS - 1))}</h1>
          {data && !data.error && <p>{weeks.map(w => `${w.mon === monOf(t) ? 'This week' : `Week of ${short(w.mon)}`}: ${w.ready} of 7 scheduled`).join(' · ')}</p>}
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

      {!data ? <p className="ops-empty">Loading the weeks…</p> : data.error ? <p className="ops-empty">{data.error}</p> : <>
        {msg && <p className="hint" role="status" style={{ margin: 0 }}>{msg}</p>}
        {lib && (lib.missing > 0 || lib.changed > 0) && data.canCategory && (
          <p className="sw-lib">{lib.missing === lib.total ? `The Sanskrit library (${lib.total} verses) isn’t in the Quote Library yet, so its verses can’t go on a post or a Sanskrit card.`
            : `The Sanskrit library file (${lib.date}) has ${lib.missing ? `${lib.missing} verses not yet in the Quote Library` : ''}${lib.missing && lib.changed ? ' and ' : ''}${lib.changed ? `${lib.changed} verses changed` : ''}.`}
            {' '}<button type="button" className="soc-btn small primary" disabled={loading} onClick={loadLib}>{loading ? 'Loading…' : lib.missing === lib.total ? 'Load the Sanskrit library' : 'Bring it up to date'}</button></p>)}
        {/* The view buttons sit on their own row just above the weeks, the same place in every view (Dec 15 2026) */}
        <div className="sw-bar">
          <div className="ops-kinds" role="group" aria-label="View">{MODES.map(([k, l]) => <button key={k} type="button" className={`chip${mode === k ? ' on' : ''}`} aria-pressed={mode === k} onClick={() => setMode(k)}>{l}</button>)}</div>
          {mode === 'weeks' && <>
            <button className="soc-btn small" onClick={() => setStart(addD(start, -7))} aria-label="Earlier week">←</button>
            <button className="soc-btn small" onClick={() => setStart(monOf(t))} disabled={start === monOf(t)}>This week</button>
            <button className="soc-btn small" onClick={() => setStart(addD(start, 7))} aria-label="Later week">→</button>
          </>}
        </div>
        {mode === 'weeks' && <>
          {weeks.map(week)}
          {data.canCategory && (
            <section className="sw-cats">
              <button type="button" className="soc-btn small" aria-expanded={editing} onClick={() => setEditing(x => !x)}>{editing ? 'Done' : 'Change what each day is for'}</button>
              {editing ? (<>
                <label className="sw-scope"><span className="cap">Change it</span>
                  <select value={scope} onChange={e => setScope(e.target.value)}>
                    <option value="standing">Every week</option>
                    {weeks.map(w => <option key={w.mon} value={w.mon}>Only the week of {long(w.mon)}</option>)}
                  </select></label>
                <div className="soc-cats">{openDays.map(([s, i]) => { const preset = PRESET[i], date = scope === 'standing' ? s.date : addD(scope, i);
                  const cur = scope === 'standing' ? categoryFor(date, cats.filter(r => !/week/i.test(r.scope || ''))) : categoryOnce(date, cats) || (preset ? '' : categoryFor(date, cats));
                  const fixed = preset && scope === 'standing'; return (
                  <label key={i}><span className="cap">{WEEKDAYS[i]}</span>
                    <select value={fixed ? '' : cur} disabled={fixed} onChange={e => setCat(WEEKDAYS[i], e.target.value)}><option value="">{preset ? preset : 'Any post'}</option>{[...new Set([...POST_TYPES, cur].filter(Boolean))].map(c => <option key={c}>{c}</option>)}</select></label>); })}</div>
                <span className="sub">{scope === 'standing' ? 'Mondays (yoga concept), Wednesdays (course clip) and Sundays (This Week at EP) are preset every week; switch one for a single week by choosing that week above.' : 'Anything chosen here applies to that week only, presets included.'} Any post’s type can also be switched when you open it.</span>
              </>) : <span className="sub">Mondays are a yoga concept from the Sanskrit library (a new one each week), Wednesdays a course clip and Sundays This Week at EP. A course in its two-week ad window takes Friday. The other days follow their category, and any post’s type can be switched when you open it.</span>}
            </section>)}
        </>}
        {mode === 'grid' && <GridView live={live} canEdit={data.canEdit} reload={reload} setMsg={setMsg} />}
        {mode === 'feed' && <FeedView live={live} t={t} />}
      </>}
    </div>
  );
}

// How the profile will look: the newest 18 feed posts, three across. Drag one tile onto another to swap their times.
function GridView({ live, canEdit, reload, setMsg }) {
  const [drag, setDrag] = useState(null);
  const feed = [...live].sort((a, b) => (b.publish_date + timeKey(b.publish_time_ET)).localeCompare(a.publish_date + timeKey(a.publish_time_ET))).slice(0, 18);
  const swap = async (a, b) => {
    if (!a || !b || a._row === b._row || out(a) || out(b)) return;
    const j = await api({ view: 'plan', swap: [{ row: a._row, before: a._raw }, { row: b._row, before: b._raw }] });
    setMsg(j.ok ? 'Swapped their times.' : j.error || 'Couldn’t move it'); reload();
  };
  return (
    <div className="soc-main">
      <div className="soc-phone">
        <div className="who"><i /><span><b>embodiedphilosophy</b><small>profile preview · newest first</small></span></div>
        <ul className="soc-g3">{feed.map(p => (
          <li key={p._row} className={`${SCHEDULED.includes(p.status) ? '' : 'prop'}${out(p) ? ' out' : ''}${drag === p._row ? ' drag' : ''}`} draggable={canEdit && !out(p)}
            onDragStart={() => setDrag(p._row)} onDragEnd={() => setDrag(null)} onDragOver={e => { if (drag != null) e.preventDefault(); }} onDrop={() => { swap(feed.find(x => x._row === drag), p); setDrag(null); }}>
            <a href={postHref(p)} aria-label={`${long(p.publish_date)}: ${title(p).slice(0, 40)}`}>{p._thumb ? <img src={p._thumb} alt="" loading="lazy" referrerPolicy="no-referrer" /> : null}<span>{short(p.publish_date)}</span></a>
          </li>))}</ul>
        {!feed.length && <p className="ops-empty">Nothing planned.</p>}
      </div>
      <div className="soc-explain">
        <h2>Grid</h2>
        <p>How the profile will look once these go out. Drag one tile onto another to swap their times.</p>
        <p>Outlined tiles aren’t scheduled yet; faded tiles are already on Instagram. Open any tile to edit it.</p>
      </div>
    </div>
  );
}

// How the feed reads to someone scrolling: posts in order, soonest first, with stories along the top
function FeedView({ live, t }) {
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
      <div className="soc-explain">
        <h2>Feed</h2>
        <p>How the coming days read to someone scrolling: posts in order, with stories along the top. Use it to judge the pacing; the grid shows how the profile looks.</p>
        <p>Open any post to edit it. Faded posts were missed and won’t appear on Instagram.</p>
      </div>
    </div>
  );
}
