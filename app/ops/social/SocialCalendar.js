'use client';
import { useState } from 'react';
import { api, time, kindLabel } from '../content/SocialEngine';
import { POST_TYPES, timeKey } from '@/lib/ops/socialengine';
import { WEEKDAYS, categoryFor } from '@/lib/ops/socialrules';
import { weekSlots, weekReady, SCHEDULED } from '@/lib/ops/socialweek';

const nyToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
const addD = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const monOf = d => addD(d, -((new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7));
const long = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const short = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const dow = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' });
const title = p => String(p.caption || '').split('\n').find(Boolean) || 'No caption yet';
const WORD = { Approved: 'Scheduled', Manual: 'Post by hand', Posted: 'Posted', Unconfirmed: 'Checking', Publishing: 'Posting', Proposed: 'Not scheduled', Draft: 'Not scheduled', 'Needs edit': 'Not scheduled', Expired: 'Missed', Failed: 'Failed' };
const composeHref = (slot, date, concept) => slot.key === 'thisweek' ? `/ops/publish?view=this-week&date=${date}`
  : `/ops/publish?${new URLSearchParams({ view: 'compose', date, ...(slot.type && { type: slot.type }), ...(slot.kind && slot.kind !== 'single' && { kind: slot.kind }), ...(slot.key === 'concept' && concept && { concept: concept.id }) })}`;

// Social (Dec 15 2026): the week is preset with seven posts, one a day (lib/ops/socialweek.js). Each day shows the pictures of what is
// scheduled, or what's missing with a button to make it. One line at the top if anything failed to publish. Saving a post schedules it.
export default function SocialCalendar({ plan }) {
  const [data, reload] = plan;
  const [start, setStart] = useState(monOf(nyToday()));
  const [editing, setEditing] = useState(false);
  const [msg, setMsg] = useState('');
  const t = nyToday();
  const posts = data && !data.error ? [...data.rows, ...(data.past || [])].filter((r, i, a) => a.findIndex(x => x.row === r.row) === i)
    .map(r => ({ ...r.values, status: r.display_status || r.values.status, _row: r.row, _thumb: r.thumb, _raw: r.values })) : [];
  const cats = data?.dayCategories || [];
  const slots = weekSlots(start, { categories: cats, campaigns: data?.campaigns || [] });
  const weekPosts = posts.filter(p => p.publish_date >= start && p.publish_date <= addD(start, 6));
  const { ready, days } = weekReady(slots, weekPosts, t);
  const failed = posts.filter(p => p.status === 'Failed' && p.publish_date >= addD(t, -14)).sort((a, b) => a.publish_date.localeCompare(b.publish_date));
  const openDays = slots.map((s, i) => [s, i]).filter(([s]) => s.key === 'open');
  // The yoga concept of the week shown (from the Sanskrit library, rotating so none repeats until all have had a turn)
  const concept = data?.concepts?.[start];
  const lib = data?.sanskrit;
  const [loading, setLoading] = useState(false);
  const loadLib = async () => {
    setLoading(true);
    const j = await api({ view: 'quotes', loadSanskrit: true });
    setLoading(false);
    setMsg(j.ok ? `The Sanskrit library is in the Quote Library: ${j.added} verses added${j.updated ? `, ${j.updated} brought up to date` : ''}.` : j.error); reload();
  };
  const setCat = async (weekday, category) => {
    const j = await api({ view: 'plan', dayCategory: { weekday, category, scope: 'standing', week_of: start } });
    setMsg(j.ok ? `${weekday}: ${category || 'any post'} every week.` : j.error); reload();
  };

  const pic = p => (
    <a key={p._row} href={`/ops/publish?view=compose&row=${p._row}`} className={`sw-pic${SCHEDULED.includes(p.status) ? '' : ' not'}`} aria-label={`${time(p.publish_time_ET)} ${WORD[p.status] || p.status}: ${title(p).slice(0, 60)}`}>
      <span className="th">{p._thumb ? <img src={p._thumb} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span className="tx">{title(p).slice(0, 60)}</span>}</span>
      <span className="m"><span className="mono">{time(p.publish_time_ET)}</span><span>{kindLabel(p) || 'Feed'}</span><b className={`st s-${String(p.status).replace(/\s/g, '')}`}>{WORD[p.status] || p.status}</b></span>
    </a>);

  return (
    <div className="soc sw">
      <header className="soc-head">
        <div>
          <span className="eyebrow">Content · Social</span>
          <h1>Week of {long(start)}</h1>
          {data && !data.error && <p>{ready === 7 ? 'All seven posts are scheduled.' : `${ready} of 7 posts scheduled · ${7 - ready} still to do`}</p>}
        </div>
        <div className="soc-act">
          <button className="soc-btn small" onClick={() => setStart(addD(start, -7))} aria-label="Earlier week">←</button>
          <button className="soc-btn small" onClick={() => setStart(monOf(t))} disabled={start === monOf(t)}>This week</button>
          <button className="soc-btn small" onClick={() => setStart(addD(start, 7))} aria-label="Later week">→</button>
        </div>
      </header>

      {failed.length > 0 && (
        <p className="sw-failed" role="alert"><b>{failed.length} post{failed.length === 1 ? '' : 's'} failed to publish:</b> {failed.map((p, i) => <span key={p._row}>{i ? ', ' : ''}<a href={`/ops/publish?view=compose&row=${p._row}`}>{dow(p.publish_date)} {short(p.publish_date)}</a></span>)}. Open one to see why and post it again.</p>)}

      {!data ? <p className="ops-empty">Loading the week…</p> : data.error ? <p className="ops-empty">{data.error}</p> : <>
        {msg && <p className="hint" role="status" style={{ margin: 0 }}>{msg}</p>}
        {lib && (lib.missing > 0 || lib.changed > 0) && data.canCategory && (
          <p className="sw-lib">{lib.missing === lib.total ? `The Sanskrit library (${lib.total} verses) isn’t in the Quote Library yet, so its verses can’t go on a post or a Sanskrit card.`
            : `The Sanskrit library file (${lib.date}) has ${lib.missing ? `${lib.missing} verses not yet in the Quote Library` : ''}${lib.missing && lib.changed ? ' and ' : ''}${lib.changed ? `${lib.changed} verses changed` : ''}.`}
            {' '}<button type="button" className="soc-btn small primary" disabled={loading} onClick={loadLib}>{loading ? 'Loading…' : lib.missing === lib.total ? 'Load the Sanskrit library' : 'Bring it up to date'}</button></p>)}
        <div className="soc-scroll"><div className="sw-week">
          {slots.map((s, i) => { const d = days[i]; return (
            <section key={s.date} className={`sw-day ${d.state}${s.date === t ? ' today' : ''}`} aria-label={`${WEEKDAYS[i]} ${long(s.date)}: ${s.label}`}>
              <div className="dh"><b>{dow(s.date)}</b><span className="mono">{short(s.date)}</span></div>
              <span className={`sl${s.required ? ' req' : ''}`}>{s.label}</span>
              {[...d.posts].sort((a, b) => timeKey(a.publish_time_ET).localeCompare(timeKey(b.publish_time_ET))).map(pic)}
              {d.state === 'missing' && (
                <div className="sw-miss">
                  <span className="cap">Missing</span>
                  <span>{s.key === 'concept' && concept ? <>This week: <b className="sw-term">{concept.line}</b></> : s.hint}</span>
                  {data.canEdit && <a className="soc-btn small primary" href={composeHref(s, s.date, concept)}>{s.key === 'thisweek' ? 'Build it' : 'Create'}</a>}
                </div>)}
              {d.state === 'unscheduled' && <span className="sw-note">Not scheduled yet: open it and press Schedule</span>}
              {d.state === 'missed' && !d.posts.length && <span className="sw-note">Nothing went out</span>}
              {d.still && <span className="sw-note">The week still needs a {s.label.toLowerCase()}{data.canEdit && <> · <a href={composeHref(s, s.date, concept)}>add one</a></>}</span>}
            </section>); })}
        </div></div>

        {data.canCategory && openDays.length > 0 && (
          <section className="sw-cats">
            <button type="button" className="soc-btn small" aria-expanded={editing} onClick={() => setEditing(x => !x)}>{editing ? 'Done' : 'Change the open days'}</button>
            {editing ? (
              <div className="soc-cats">{openDays.map(([s, i]) => { const cur = categoryFor(s.date, cats); return (
                <label key={i}><span className="cap">{WEEKDAYS[i]}</span>
                  <select value={cur} onChange={e => setCat(WEEKDAYS[i], e.target.value)}><option value="">Any post</option>{[...new Set([...POST_TYPES, cur].filter(Boolean))].map(c => <option key={c}>{c}</option>)}</select></label>); })}</div>
            ) : <span className="sub">Mondays are a yoga concept from the Sanskrit library (a new one each week), Wednesdays a course clip and Sundays This Week at EP. A course in its two-week ad window takes Friday. The other days follow their category.</span>}
          </section>)}
      </>}
    </div>
  );
}
