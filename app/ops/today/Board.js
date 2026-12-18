'use client';
import { Suspense, use, useState, useRef, useEffect } from 'react';
import ScheduleCalendar, { itemsOn, Item } from '../programs/ScheduleCalendar';

const long = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).replace(',', '');

// Today (17 Dec 2026, design "Ops Today — calendar-first layouts", option B): the Master Schedule calendar fills the page and a drawer
// on the right holds the rest of Today in three tabs. Day follows the day clicked on the calendar; Needs you and Health are the lists
// Today always had, rendered on the server and handed in. The calendar's items arrive as a promise, so the drawer never waits on them.
// calMode / calDay: the calendar's view and day from the address (?cal=month&d=2026-12-14), so an older Calendar link opens on the same month
export default function Board({ calendar, today, needs, needsN = 0, health = null, healthN = null, todayExtra = null, add = null, calMode = '', calDay = '' }) {
  const [picked, setPicked] = useState(today);
  const tabs = [['day', picked === today ? 'Today' : long(picked).split(' ').slice(0, 2).join(' ')], ['needs', 'Needs you', needsN], ...(health ? [['health', 'Health', healthN]] : [])];
  const [tab, setTab] = useState('day');
  const pick = d => { setPicked(d); setTab('day'); };
  // The drawer's top lines up with the top of the calendar's own card (below its bar and layer toggles), Jake 18 Dec 2026. Measured,
  // since the bar wraps differently at each width; on narrow screens the drawer stacks and this is 0.
  const cal = useRef(null);
  const [lift, setLift] = useState(0);
  useEffect(() => {
    const el = cal.current; if (!el) return;
    const measure = () => {
      const card = el.querySelector('.sc-scroll');
      const side = getComputedStyle(el.parentElement).gridTemplateColumns.split(' ').length > 1;
      setLift(card && side ? Math.max(0, Math.round(card.getBoundingClientRect().top - el.getBoundingClientRect().top)) : 0);
    };
    measure();
    const ro = new ResizeObserver(measure); ro.observe(el);
    const mo = new MutationObserver(measure); mo.observe(el, { childList: true, subtree: true });
    return () => { ro.disconnect(); mo.disconnect(); };
  }, []);
  return (
    <div className="tb">
      <section className="tb-cal" aria-label="Calendar" ref={cal}>
        <Suspense fallback={<p className="ops-meta">Loading the calendar…</p>}><Cal calendar={calendar} today={today} picked={picked} onPick={pick} add={add} calMode={calMode} calDay={calDay} /></Suspense>
      </section>
      <aside className="tb-drawer" aria-label="This week" style={lift ? { marginTop: lift } : undefined}>
        <div className="tb-tabs" role="tablist">
          {tabs.map(([k, label, n]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
              {label}{n != null && <Count n={n} />}
            </button>))}
        </div>
        <div className="tb-body" role="tabpanel">
          {tab === 'day' && <>
            <h2 className="tb-date">{long(picked)}</h2>
            <Suspense fallback={<p className="ops-meta">Loading…</p>}><Day calendar={calendar} day={picked} today={today} /></Suspense>
            {picked === today ? todayExtra : <p className="ops-more"><button type="button" className="tb-link" onClick={() => pick(today)}>Back to today</button></p>}
          </>}
          {/* the lists stay mounted, so a task ticked off in one keeps its place when you come back */}
          <div hidden={tab !== 'needs'}>{needs}</div>
          {health && <div hidden={tab !== 'health'}>{health}</div>}
        </div>
      </aside>
    </div>
  );
}

// a count is a number, or a promise of one (Health is checked on its own clock)
function Count({ n }) {
  if (typeof n?.then === 'function') return <Suspense fallback={null}><Later n={n} /></Suspense>;
  return n ? <span className="n">{n}</span> : null;
}
function Later({ n }) { const v = use(n); return v ? <span className="n late">{v}</span> : null; }

function Cal({ calendar, today, picked, onPick, add, calMode = '', calDay = '' }) {
  const c = use(calendar);
  return <>
    {c.meetError && <p className="ops-note">Team meetings couldn’t load: {c.meetError}</p>}
    {c.error && <p className="ops-note">Couldn’t load everything on the calendar ({c.error}).</p>}
    <ScheduleCalendar items={c.items} layers={c.layers} team={c.team} today={today} onPick={onPick} picked={picked} keep="ops-today-cal" url={false} todayButton={false} actions={add} initialMode={calMode} initialDate={calDay} />
  </>;
}

function Day({ calendar, day, today }) {
  const c = use(calendar);
  const list = itemsOn(c.items, day);
  if (!list.length) return <p className="ops-empty">Nothing on the calendar{day === today ? ' today' : ''}.</p>;
  return <ul className="sc tb-day">{list.map((x, i) => <li key={`${x.id}-${i}`}><Item x={x} timed team={c.team} /></li>)}</ul>;
}
