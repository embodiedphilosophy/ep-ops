'use client';
import { useEffect, useMemo, useState } from 'react';
import CalendarEvent from './CalendarEvent';
import MoveItem from './MoveItem';
import EmailPop from './EmailPop';
import { TaskPop, InfoPop, Assign } from './CalendarInfo';

// Programming › Master Schedule (Dec 15 2026): one calendar, Google Calendar style. Month, week or day, and four layers
// that can be shown or hidden: Sessions (every program session), Meetings (the Team Meetings Google Calendar, only the
// ones you're a guest on), My tasks (your own open tasks, by due date), Launches (launch dates and promo emails) and The Scaffolding
// (each Sunday's newsletter and the Friday it must be finished by, lib/ops/scaffoldcal.js).
// Every item opens a pop-up (17 Dec 2026): sessions the session editor (CalendarEvent.js), promo emails the email editor
// (EmailPop.js, with Move… inside), launch steps the move pop-up (MoveItem.js), tasks and everything else CalendarInfo.js. An item that needs something carries a ! (its warn list).
// Tick-box order and labels (19 Dec 2026): My Tasks, Meetings, Courses, Promotions, Newsletter (The Scaffolding).
const LAYERS = [
  ['tasks', 'My Tasks'],
  ['meetings', 'Meetings'],
  ['sessions', 'Courses'],
  ['launches', 'Promotions'],
  ['scaffolding', 'Newsletter (The Scaffolding)'],
];
const MODES = [['month', 'Month'], ['week', 'Week'], ['day', 'Day']];
const KEEP = 'ops-schedule-cal';

const at = d => new Date(`${d}T12:00:00Z`);
const iso = dt => dt.toISOString().slice(0, 10);
const add = (d, n) => { const x = at(d); x.setUTCDate(x.getUTCDate() + n); return iso(x); };
const addMonths = (d, n) => { const x = at(`${d.slice(0, 7)}-01`); x.setUTCMonth(x.getUTCMonth() + n); return iso(x); };
const monday = d => add(d, -((at(d).getUTCDay() + 6) % 7));
const fmt = (d, o) => at(d).toLocaleDateString('en-GB', { timeZone: 'UTC', ...o });
const mins = t => { const [h, m] = String(t || '').split(':').map(Number); return Number.isFinite(h) ? h * 60 + (m || 0) : null; };
const clock = t => { const m = mins(t); if (m == null) return ''; const h = Math.floor(m / 60), mm = m % 60; return `${h % 12 || 12}${mm ? `:${String(mm).padStart(2, '0')}` : ''}${h < 12 ? 'am' : 'pm'}`; };

// "7pm ET", "7:30 pm", "10am–12pm ET", "11-12:30pm": the start (and end, if given) as HH:MM. Blank when it can't be read.
export function readTime(s) {
  const t = String(s || '').toLowerCase().replace(/\s+/g, '');
  const m = t.match(/^(\d{1,2})(?::(\d{2}))?(am|pm)?(?:[-–—to]+(\d{1,2})(?::(\d{2}))?(am|pm)?)?/);
  if (!m) return { start: '', end: '' };
  const endAp = m[6] || m[3], startAp = m[3] || m[6];
  const to24 = (h, mm, ap) => { let x = Number(h); if (ap) x = x % 12 + (ap === 'pm' ? 12 : 0); else if (x < 7) x += 12; return `${String(x).padStart(2, '0')}:${mm || '00'}`; };
  if (!startAp && !m[4] && !m[2]) return { start: '', end: '' }; // a bare number isn't a time
  let start = to24(m[1], m[2], startAp); const end = m[4] ? to24(m[4], m[5], endAp) : '';
  if (end && !m[3] && start > end) start = to24(m[1], m[2], 'am'); // "11-12:30pm" starts at 11am
  return { start, end };
}

// The same items, for one day (Today's day drawer): times read, multi-day items on each of their days, untimed first
export function itemsOn(items, d) {
  return items.map(x => x.time && !x.start ? { ...x, ...readTime(x.time) } : x)
    .filter(x => x.date === d || (x.endDate && x.date < d && x.endDate >= d))
    .map(x => x.date === d ? x : { ...x, cont: true })
    .sort((a, b) => (a.start ? 1 : 0) - (b.start ? 1 : 0) || String(a.start).localeCompare(String(b.start)) || a.title.localeCompare(b.title));
}

// Today (17 Dec 2026) shows this calendar too: onPick sends a clicked day to its drawer (instead of opening the day view), picked
// marks it, keep is where this page remembers its view, and Today leaves the address alone (url={false}).
// todayButton: the "Today" jump (off on Today itself, 18 Dec 2026); actions: buttons at the right end of the bar, after Month/Week/Day (Today's "+ Task").
export default function ScheduleCalendar({ items, today, layers, team = [], initialMode = '', initialDate = '', onPick = null, picked = '', keep = KEEP, url = true, todayButton = true, actions = null }) {
  const [mode, setMode] = useState(MODES.some(([k]) => k === initialMode) ? initialMode : 'month');
  const [anchor, setAnchor] = useState(/^\d{4}-\d{2}-\d{2}$/.test(initialDate) ? initialDate : today);
  const [on, setOn] = useState(() => Object.fromEntries(layers.map(k => [k, true])));

  // Remember the layers and the view in this browser (a light convenience; it can come back empty)
  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(keep) || '{}');
      if (s.on) setOn(o => Object.fromEntries(Object.keys(o).map(k => [k, s.on[k] !== false])));
      if (!initialMode && s.mode) setMode(s.mode);
      else if (!initialMode && window.innerWidth < 600) setMode('day'); // a phone starts on one day
    } catch {}
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    try { localStorage.setItem(keep, JSON.stringify({ on, mode })); } catch {}
    if (url) try {
      const u = new URL(window.location.href);
      u.searchParams.set('cal', mode); u.searchParams.set('d', anchor);
      window.history.replaceState(null, '', u.toString());
    } catch {}
  }, [on, mode, anchor]);

  // a session's time is the sheet's words ("7pm ET"): read once into start/end
  const all = useMemo(() => items.map(x => x.time && !x.start ? { ...x, ...readTime(x.time) } : x), [items]);
  const shown = useMemo(() => all.filter(x => on[x.layer]), [all, on]);
  const byDay = useMemo(() => {
    const m = {};
    for (const x of shown) {
      // a multi-day item (a retreat, a launch window) sits on each of its days, up to a month
      const last = x.endDate && x.endDate > x.date ? x.endDate : x.date;
      for (let d = x.date, n = 0; d <= last && n < 31; d = add(d, 1), n++) (m[d] ||= []).push(n ? { ...x, cont: true } : x);
    }
    for (const k in m) m[k].sort((a, b) => (a.start ? 1 : 0) - (b.start ? 1 : 0) || String(a.start).localeCompare(String(b.start)) || a.title.localeCompare(b.title));
    return m;
  }, [shown]);

  const step = n => setAnchor(a => mode === 'month' ? addMonths(a, n) : add(a, mode === 'week' ? 7 * n : n));
  const openDay = d => { if (onPick) { onPick(d); return; } setAnchor(d); setMode('day'); };
  const title = mode === 'month' ? fmt(anchor, { month: 'long', year: 'numeric' })
    : mode === 'week' ? (() => { const a = monday(anchor), b = add(a, 6); return `${fmt(a, { day: 'numeric', ...(a.slice(5, 7) !== b.slice(5, 7) ? { month: 'short' } : {}) })} – ${fmt(b, { day: 'numeric', month: 'short', year: 'numeric' })}`; })()
    : fmt(anchor, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <div className="sc">
      <div className="sc-bar">
        {todayButton && <button type="button" className="chip" onClick={() => { setAnchor(today); onPick?.(today); }}>Today</button>}
        <span className="sc-step">
          <button type="button" className="sc-arrow" aria-label="Previous" onClick={() => step(-1)}>‹</button>
          <button type="button" className="sc-arrow" aria-label="Next" onClick={() => step(1)}>›</button>
        </span>
        <h2 className="sc-title" aria-live="polite">{title}</h2>
        <span className="gap" aria-hidden="true" />
        <div className="sc-modes" role="group" aria-label="Calendar view">
          {MODES.map(([k, label]) => <button key={k} type="button" aria-pressed={mode === k} onClick={() => setMode(k)}>{label}</button>)}
        </div>
        {actions}
      </div>
      {layers.length > 1 && (
        <div className="sc-layers" role="group" aria-label="What the calendar shows">
          <span className="lbl">Show</span>
          {LAYERS.filter(([k]) => layers.includes(k)).map(([k, label]) => (
            <label key={k} className={`sc-layer L-${k}`}>
              <input type="checkbox" checked={!!on[k]} onChange={e => setOn(o => ({ ...o, [k]: e.target.checked }))} />
              <span className="sw" aria-hidden="true" />{label}
            </label>))}
        </div>)}
      {mode === 'month'
        ? <Month anchor={anchor} today={today} byDay={byDay} openDay={openDay} team={team} picked={picked} />
        : <TimeGrid days={mode === 'week' ? Array.from({ length: 7 }, (_, i) => add(monday(anchor), i)) : [anchor]} today={today} byDay={byDay} openDay={openDay} team={team} picked={picked} />}
    </div>
  );
}

// One item. Everything opens a pop-up; a ! marks what still needs something (the pop-up says what).
export function Item({ x, timed, team }) {
  const lead = !timed && x.start ? <b className="t">{clock(x.start)}</b> : null;
  const warn = !x.cont && x.warn?.length ? x.warn : [];
  const bang = warn.length ? <span className="sc-bang" title={warn.join('\n')} aria-label={`Needs attention: ${warn.join('; ')}`}>!</span> : null;
  // Who has it (an item given to someone from its pop-up): their initials at the end of the chip
  const who = !x.cont && x.assign?.who ? x.assign.who.split(',')[0].trim() : '';
  const badge = who ? <span className="sc-who" title={`With ${who}`} aria-label={`With ${who}`}>{who.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase()}</span> : null;
  const label = <>{bang}{lead}{x.cont ? `↳ ${x.title}` : x.title}{badge}</>;
  const when = x.start ? `${clock(x.start)}${x.end ? `–${clock(x.end)}` : ''} ET` : '';
  const cls = `ev L-${x.layer}${x.cls ? ` r-${x.cls}` : ''}${x.done ? ' done' : ''}${warn.length ? ' warn' : ''}`;
  const inner = <>{label}{timed && x.sub && <small>{x.sub}</small>}</>;
  // Who's on it: in every pop-up but a task's own (which has With), for the people who can hand work out
  const assign = !x.cont && !x.task && team?.length ? <Assign x={x} team={team} /> : null;
  if (x.edit && !x.cont) return <span className={`sc-edit L-${x.layer}${x.cls ? ` r-${x.cls}` : ''}`}><CalendarEvent id={x.edit.id} date={x.edit.date} track={x.edit.track} title={x.title} cls={cls} href={x.href} warn={warn} assign={assign}>{inner}</CalendarEvent></span>;
  if (x.issue && !x.cont) return <span className={`sc-edit L-${x.layer}`}><EmailPop issue={x.issue} title={x.title} cls={cls} kit={x.kit} warn={warn} assign={assign}>{inner}</EmailPop></span>;
  if (x.email && !x.cont) return <span className={`sc-edit L-${x.layer}`}><EmailPop id={x.email} move={x.move} title={x.title} cls={cls} kit={x.kit} warn={warn} assign={assign}>{inner}</EmailPop></span>;
  if (x.move && !x.cont) return <span className={`sc-edit L-${x.layer}`}><MoveItem move={x.move} title={x.title} cls={cls} href={x.href} kit={x.kit} warn={warn} assign={assign}>{inner}</MoveItem></span>;
  if (x.task) return <span className={`sc-edit L-${x.layer}`}><TaskPop task={x.task} title={x.title} date={x.date} warn={warn} team={team} cls={cls} href={x.href}>{inner}</TaskPop></span>;
  return <span className={`sc-edit L-${x.layer}`}><InfoPop x={{ ...x, warn }} when={when} cls={cls} assign={assign}>{inner}</InfoPop></span>;
}

const MAX = 4;
function Month({ anchor, today, byDay, openDay, team, picked }) {
  const m = anchor.slice(0, 7), start = monday(`${m}-01`);
  const weeks = []; for (let w = start; w.slice(0, 7) <= m || weeks.length < 5; w = add(w, 7)) { weeks.push(w); if (weeks.length === 6) break; }
  return (
    <div className="sc-scroll"><div className="sc-month" role="grid">
      {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(w => <b key={w} className="wd" role="columnheader">{w}</b>)}
      {weeks.flatMap(w => Array.from({ length: 7 }, (_, i) => {
        const d = add(w, i), list = byDay[d] || [], out = d.slice(0, 7) !== m;
        return (
          <div key={d} role="gridcell" className={`cell${out ? ' out' : ''}${d === today ? ' today' : ''}${d === picked ? ' picked' : ''}`}>
            <button type="button" className="num" onClick={() => openDay(d)} aria-label={fmt(d, { weekday: 'long', day: 'numeric', month: 'long' })}>{Number(d.slice(8))}</button>
            {list.slice(0, list.length > MAX ? MAX - 1 : MAX).map((x, j) => <Item key={`${x.id}-${j}`} x={x} team={team} />)}
            {list.length > MAX && <button type="button" className="more" onClick={() => openDay(d)}>{list.length - MAX + 1} more</button>}
          </div>);
      }))}
    </div></div>
  );
}

// Week and day: an all-day row on top, then the hours (New York time). Untimed items (tasks, launches, sessions with no
// readable time) go in the all-day row.
const HOUR = 44;
function TimeGrid({ days, today, byDay, openDay, team, picked }) {
  const timed = days.flatMap(d => (byDay[d] || []).filter(x => x.start && !x.cont));
  const lo = Math.min(7 * 60, ...timed.map(x => mins(x.start))), hi = Math.max(21 * 60, ...timed.map(x => mins(x.end) || mins(x.start) + 60));
  const h0 = Math.floor(lo / 60), h1 = Math.min(24, Math.ceil(hi / 60));
  const hours = Array.from({ length: h1 - h0 }, (_, i) => h0 + i);
  const cols = { gridTemplateColumns: `56px repeat(${days.length}, minmax(${days.length > 1 ? 104 : 220}px, 1fr))` };
  return (
    <div className="sc-scroll"><div className={`sc-grid${days.length === 1 ? ' one' : ''}`}>
      <div className="sc-head" style={cols}>
        <span />
        {days.map(d => <button key={d} type="button" className={`dh${d === today ? ' today' : ''}${d === picked ? ' picked' : ''}`} onClick={() => openDay(d)}><small>{fmt(d, { weekday: 'short' })}</small><b>{Number(d.slice(8))}</b></button>)}
      </div>
      <div className="sc-allday" style={cols}>
        <span className="lbl">All day</span>
        {days.map(d => <div key={d} className="col">{(byDay[d] || []).filter(x => !x.start || x.cont).map((x, j) => <Item key={`${x.id}-${j}`} x={x} team={team} />)}</div>)}
      </div>
      <div className="sc-hours" style={{ ...cols, height: hours.length * HOUR }}>
        <div className="ticks">{hours.map(h => <span key={h} style={{ top: (h - h0) * HOUR }}>{clock(`${h}:00`)}</span>)}</div>
        {days.map(d => {
          const list = (byDay[d] || []).filter(x => x.start && !x.cont).map(x => { const s = mins(x.start); return { x, s, e: Math.max(s + 30, mins(x.end) || s + 60) }; });
          // side by side when they overlap: each item takes the first free lane
          const lanes = []; for (const it of list) { let k = lanes.findIndex(end => end <= it.s); if (k < 0) { k = lanes.length; lanes.push(0); } lanes[k] = it.e; it.k = k; }
          const n = Math.max(1, lanes.length);
          return (
            <div key={d} className={`col${d === today ? ' today' : ''}`}>
              {hours.map(h => <i key={h} className="line" style={{ top: (h - h0) * HOUR }} />)}
              {list.map(({ x, s, e, k }, j) => (
                <div key={`${x.id}-${j}`} className="slot" style={{ top: (s - h0 * 60) / 60 * HOUR, height: Math.max(22, (e - s) / 60 * HOUR - 2), left: `calc(${(k / n) * 100}% + 2px)`, width: `calc(${100 / n}% - 4px)` }}>
                  <Item x={x} timed team={team} />
                </div>))}
            </div>);
        })}
      </div>
    </div></div>
  );
}
