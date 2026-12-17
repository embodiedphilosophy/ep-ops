import { redirect } from 'next/navigation';
import Shell, { opsUser } from '../../Shell';
import { canEditEvents } from '@/lib/ops/nav';
import { readinessRows } from '@/lib/ops/readiness';
import { listOfferings, listMoments, listMomentKinds, listHidden, listCategories, listNotes } from '@/lib/ops/offerings';
import { allCategories, categoryLabel, groupFor } from '@/lib/ops/categories';
import { groupOf, isWeekend } from '@/lib/ops/programindex';
import { facultyNames } from '@/lib/ops/facultynames';
import { suggest, kindLabel, hideLabel } from '@/lib/ops/moments';
import { keyOf, below, partKey } from '@/lib/ops/parts';
import { todayET } from '@/lib/events';
import MomentPick from '../MomentPick';
import HidePick from '../HidePick';
import CategoryPick from '../CategoryPick';
import DescribePick from '../DescribePick';
import Weekends from '../Weekends';
import NewProgramHere from '../NewProgramHere';
import BulkParts from '../BulkParts';
import PartPick from '../[id]/PartPick';

export const dynamic = 'force-dynamic';
const WEEKLY = new Set(['MM']);
const day = d => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : 'No date');

// Program Design › Tidy up programs: what Ops treats as separate that belongs together. Two things can be done here: attach an event to its program
// (Enrollment opens, a launch day, a bonus session), and make a program a part of another. Only links change; no session, date or teacher moves.
export default async function Tidy() {
  const user = await opsUser();
  if (!canEditEvents(user)) redirect('/ops/programs');
  const [allRows, offs, moments, kinds, hiddenList, cats, notes] = await Promise.all([readinessRows(user, [], { weeks: 104 }).catch(() => []), listOfferings().catch(() => []), listMoments().catch(() => []), listMomentKinds().catch(() => []), listHidden().catch(() => []), listCategories().catch(() => ({ by: new Map(), custom: [] })), listNotes().catch(() => new Map())]);
  const hidden = new Set(hiddenList.map(h => h.key)), rows = allRows.filter(r => !hidden.has(r.key));
  const today = todayET(), done = new Set(moments.map(m => m.sid));
  const programs = rows.filter(r => r.program && r.date).map(r => ({ series: r.program, title: r.program_name || r.title, date: r.date }));
  const containers = offs.filter(o => o.container && o.series).map(o => ({ key: o.series, title: o.title || o.series }));
  const targets = [...containers, ...programs.map(p => ({ key: p.series, title: p.title }))].sort((a, b) => a.title.localeCompare(b.title));
  const loose = rows.filter(r => !r.program && r.events.length === 1 && r.events[0].sched_id && !WEEKLY.has(String(r.track).toUpperCase()) && !done.has(r.events[0].sched_id) && (r.date || '') >= today)
    .sort((a, b) => String(a.date).localeCompare(String(b.date))).slice(0, 80).map(r => ({ r, sid: r.events[0].sched_id, hint: suggest({ title: r.title, date: r.date }, programs) }));
  const hinted = loose.filter(x => x.hint), rest = loose.filter(x => !x.hint);
  // every upcoming program and event, and every program made of parts, with its category and short description (both saved in Ops only)
  const kindRows = [...rows.filter(r => (r.date || '') >= today).map(r => ({ key: r.key, title: r.title, date: r.date, guess: groupOf(r) })),
    ...offs.filter(o => o.container && o.series).map(o => ({ key: o.series, title: o.title || o.series, date: '', guess: 'other' }))]
    .filter((x, i, a) => a.findIndex(y => y.key === x.key) === i).sort((a, b) => String(a.date || '9').localeCompare(String(b.date || '9'))).slice(0, 150);
  // the coming weekend workshops (Saturday Open Session, Sunday Practicum): the real name of each goes in here, and the calendar follows
  const weekendSeries = [...new Set(allRows.filter(r => isWeekend(r) && r.program && (r.end_date || r.date) >= today).map(r => r.program))];
  const faculty = weekendSeries.length ? await facultyNames().catch(() => []) : [];
  const sameAsWeekend = r => r.program && weekendSeries.includes(r.program) && isWeekend(r);
  const wkNote = r => (sameAsWeekend(r) ? <em>The same sessions as the weekend workshops above (this is their series, {r.end_date && r.end_date !== r.date ? `${day(r.date)} to ${day(r.end_date)}` : day(r.date)}). Hiding it or filing it under another program doesn’t remove them.</em> : null);
  const entry = k => offs.find(o => keyOf(o.series) === keyOf(k));
  const mine = rows.filter(r => r.program && !entry(r.program)?.container).slice(0, 60);
  const canHold = targets;
  // programs whose label is the name of a program made of parts, but that aren't inside it (the label is a guess from the schedule's track, or a category)
  const lonely = offs.filter(o => o.container && o.series).map(c => ({ c, items: rows.filter(r => partKey(r) && keyOf(partKey(r)) !== keyOf(c.series) && !keyOf(entry(partKey(r))?.part_of) && !entry(partKey(r))?.container
      && keyOf(categoryLabel(groupFor(r, cats.by), cats.custom)) === keyOf(c.title)).slice(0, 60) })).filter(x => x.items.length > 0);
  const Item = ({ r, sid, hint }) => (
    <li className="tu-row"><div><a href={`/ops/programs/${encodeURIComponent(r.key)}`}>{r.title}</a><small>{day(r.date)}</small>{wkNote(r)}{hint && <em>Suggested: {hint.why}</em>}</div>
      <div className="tu-acts"><MomentPick sid={sid} options={targets} kinds={kinds} program={hint?.series || ''} kind={hint?.kind || 'other'} /><HidePick k={r.key} title={r.title} /></div></li>);
  return (
    <Shell user={user} current="programs" eyebrow={<nav className="ops-crumb" aria-label="Breadcrumb"><a href="/ops/programs">Program Design</a><span aria-hidden="true">/</span><span>Tidy up</span></nav>} title="Tidy up programs">
      <div className="tu">
        <p className="tu-lead">Some things listed on their own belong to a program: “Enrollment opens” is an event of the season it opens, not a program. Attach them here. Nothing moves: dates, teachers, emails and the Circle event stay exactly as they are, and you can take any of them back out.</p>
        <nav className="tu-jump" aria-label="On this page">{[weekendSeries.length > 0 && ['#weekends', 'Weekend workshops'], ['#new', 'Make a new program'], ['#belong', 'Events and programs'], ['#kinds', 'Kind and description'], ['#parts', 'Parts of another program']].filter(Boolean).map(([h, t]) => <a key={h} href={h}>{t}</a>)}</nav>
        {weekendSeries.length > 0 && <div id="weekends"><p className="tu-note">The Saturday Open Session and Sunday Practicum are types of weekend workshop. Give each weekend its own name here. It goes to the Calendar, the website and Circle, the same as editing it on the event.</p>
          <Weekends series={weekendSeries} today={today} faculty={faculty} /></div>}
        <section className="pf-panel tu-sec" id="new"><h2>Make a new program</h2>
          <p className="tu-note">For something that isn’t here yet, such as a learning pathway inside Wisdom School. It starts empty; sessions and parts are added to it afterwards. Nothing goes on the schedule.</p>
          <NewProgramHere options={targets} /></section>
        <span id="belong" />
        {hinted.length > 0 && <section className="pf-panel tu-sec"><h2>Probably belong to a program <span>· {hinted.length}</span></h2><ul>{hinted.map(x => <Item key={x.sid} {...x} />)}</ul></section>}
        <section className="pf-panel tu-sec"><h2>Other events with no program <span>· {rest.length}</span></h2>
          {rest.length === 0 ? <p className="tu-none">Nothing else is standing on its own.</p> : <ul>{rest.map(x => <Item key={x.sid} {...x} />)}</ul>}</section>
        {lonely.map(({ c, items }) => (
          <section key={c.series} className="pf-panel tu-sec" id="bulk"><h2>Labelled “{c.title}”, but not inside it <span>· {items.length}</span></h2>
            <p className="tu-note">These show the name {c.title} under their title, but {c.title} isn’t holding them yet, so it shows no parts. Filing them makes them its parts, with its Program Details, Mood board and Words.</p>
            <ul>{items.slice(0, 6).map(r => <li key={r.key} className="tu-row"><div><a href={`/ops/programs/${encodeURIComponent(r.key)}`}>{r.title}</a><small>{day(r.date)}</small></div></li>)}{items.length > 6 && <li className="tu-row"><small>and {items.length - 6} more</small></li>}</ul>
            <BulkParts parent={c.series} title={c.title} series={items.map(r => partKey(r))} /></section>))}
        <section className="pf-panel tu-sec" id="parts"><h2>Programs that are really parts of another <span>· {mine.length}</span></h2>
          <p className="tu-note">For example a month of Meditation Mondays belongs to the Meditation Pass. A part shares its program’s Program Details, Mood board and Words.</p>
          <ul>{mine.map(r => (
            <li key={r.key} className="tu-row"><div><a href={`/ops/programs/${encodeURIComponent(r.key)}`}>{r.title}</a><small>{day(r.date)}</small>{wkNote(r)}</div>
              <div className="tu-acts"><PartPick mode="parent" series={r.program} current={entry(r.program)?.part_of || ''} label={entry(entry(r.program)?.part_of)?.title || ''} options={canHold.filter(t => keyOf(t.key) !== keyOf(r.program) && !below(r.program, offs).has(keyOf(t.key)))} /><HidePick k={r.key} title={r.title} /></div></li>))}</ul></section>
        <section className="pf-panel tu-sec" id="kinds"><h2>Kind and short description of each program <span>· {kindRows.length}</span></h2>
          <p className="tu-note">A category such as Special Events groups independent programs of the same kind. A short description, such as “Fall SS Term 2026”, shows under the name on Program Design. Both are saved in Ops only; names, dates, the website and the Master Schedule sheet are not changed.</p>
          {kindRows.length === 0 ? <p className="tu-none">Nothing is coming up.</p> : <ul>{kindRows.map(r => (
            <li key={r.key} className="tu-row"><div><a href={`/ops/programs/${encodeURIComponent(r.key)}`}>{r.title}</a><small>{r.date ? day(r.date) : 'Program made of parts'}</small></div>
              <div className="tu-acts"><CategoryPick k={r.key} current={cats.by.get(r.key) || ''} options={allCategories(cats.custom)} guessed={r.guess !== 'other' ? categoryLabel(r.guess, cats.custom) : ''} /><DescribePick k={r.key} current={notes.get(r.key) || ''} /></div></li>))}</ul>}</section>
        {moments.length > 0 && <section className="pf-panel tu-sec"><h2>Already attached <span>· {moments.length}</span></h2>
          <ul>{moments.map(m => (
            <li key={m.sid} className="tu-row"><div><span>{m.title || m.sid}</span><small>{m.label || kindLabel(m.kind, kinds)} · {entry(m.program)?.title || m.program}</small></div><MomentPick mode="take" sid={m.sid} /></li>))}</ul></section>}
        {hiddenList.length > 0 && <section className="pf-panel tu-sec"><h2>Hidden <span>· {hiddenList.length}</span></h2><p className="tu-note">Taken off Program Design and this page. Nothing on the schedule changed: to cancel something for real, open it and use Cancel event.</p>
          <ul>{hiddenList.map(h => (
            <li key={h.key} className="tu-row"><div><span>{h.title || h.key}</span><small>{hideLabel(h.reason)}</small></div><HidePick mode="show" k={h.key} /></li>))}</ul></section>}
      </div>
    </Shell>);
}
