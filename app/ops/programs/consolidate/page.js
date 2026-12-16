import { redirect } from 'next/navigation';
import Shell, { opsUser } from '../../Shell';
import { canEditEvents } from '@/lib/ops/nav';
import { readinessRows } from '@/lib/ops/readiness';
import { listOfferings, listMoments, listMomentKinds, listHidden, listCategories } from '@/lib/ops/offerings';
import { allCategories } from '@/lib/ops/categories';
import { groupOf } from '@/lib/ops/programindex';
import { suggest, kindLabel, hideLabel } from '@/lib/ops/moments';
import { keyOf, below } from '@/lib/ops/parts';
import { todayET } from '@/lib/events';
import MomentPick from '../MomentPick';
import HidePick from '../HidePick';
import CategoryPick from '../CategoryPick';
import PartPick from '../[id]/PartPick';

export const dynamic = 'force-dynamic';
const WEEKLY = new Set(['MM']);
const day = d => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : 'No date');

// Program Design › Tidy up programs: what Ops treats as separate that belongs together. Two things can be done here: attach an event to its program
// (Enrollment opens, a launch day, a bonus session), and make a program a part of another. Only links change; no session, date or teacher moves.
export default async function Tidy() {
  const user = await opsUser();
  if (!canEditEvents(user)) redirect('/ops/programs');
  const [allRows, offs, moments, kinds, hiddenList, cats] = await Promise.all([readinessRows(user, [], { weeks: 104 }).catch(() => []), listOfferings().catch(() => []), listMoments().catch(() => []), listMomentKinds().catch(() => []), listHidden().catch(() => []), listCategories().catch(() => ({ by: new Map(), custom: [] }))]);
  const hidden = new Set(hiddenList.map(h => h.key)), rows = allRows.filter(r => !hidden.has(r.key));
  const today = todayET(), done = new Set(moments.map(m => m.sid));
  const programs = rows.filter(r => r.program && r.date).map(r => ({ series: r.program, title: r.program_name || r.title, date: r.date }));
  const containers = offs.filter(o => o.container && o.series).map(o => ({ key: o.series, title: o.title || o.series }));
  const targets = [...containers, ...programs.map(p => ({ key: p.series, title: p.title }))].sort((a, b) => a.title.localeCompare(b.title));
  const loose = rows.filter(r => !r.program && r.events.length === 1 && r.events[0].sched_id && !WEEKLY.has(String(r.track).toUpperCase()) && !done.has(r.events[0].sched_id) && (r.date || '') >= today)
    .sort((a, b) => String(a.date).localeCompare(String(b.date))).slice(0, 80).map(r => ({ r, sid: r.events[0].sched_id, hint: suggest({ title: r.title, date: r.date }, programs) }));
  const hinted = loose.filter(x => x.hint), rest = loose.filter(x => !x.hint);
  // programs and events with no category set in Ops and none that can be worked out from their title
  const uncat = rows.filter(r => !cats.by.get(r.key) && groupOf(r) === 'other' && (r.date || '') >= today).sort((a, b) => String(a.date).localeCompare(String(b.date))).slice(0, 60);
  const entry = k => offs.find(o => keyOf(o.series) === keyOf(k));
  const mine = rows.filter(r => r.program && !entry(r.program)?.container).slice(0, 60);
  const canHold = targets;
  const Item = ({ r, sid, hint }) => (
    <li className="tu-row"><div><a href={`/ops/programs/${encodeURIComponent(r.key)}`}>{r.title}</a><small>{day(r.date)}</small>{hint && <em>Suggested: {hint.why}</em>}</div>
      <div className="tu-acts"><MomentPick sid={sid} options={targets} kinds={kinds} program={hint?.series || ''} kind={hint?.kind || 'other'} /><HidePick k={r.key} title={r.title} /></div></li>);
  return (
    <Shell user={user} current="programs" eyebrow={<nav className="ops-crumb" aria-label="Breadcrumb"><a href="/ops/programs">Program Design</a><span aria-hidden="true">/</span><span>Tidy up</span></nav>} title="Tidy up programs">
      <div className="tu">
        <p className="tu-lead">Some things listed on their own belong to a program: “Enrollment opens” is an event of the season it opens, not a program. Attach them here. Nothing moves: dates, teachers, emails and the Circle event stay exactly as they are, and you can take any of them back out.</p>
        {hinted.length > 0 && <section className="pf-panel tu-sec"><h2>Probably belong to a program <span>· {hinted.length}</span></h2><ul>{hinted.map(x => <Item key={x.sid} {...x} />)}</ul></section>}
        <section className="pf-panel tu-sec"><h2>Other events with no program <span>· {rest.length}</span></h2>
          {rest.length === 0 ? <p className="tu-none">Nothing else is standing on its own.</p> : <ul>{rest.map(x => <Item key={x.sid} {...x} />)}</ul>}</section>
        <section className="pf-panel tu-sec"><h2>Programs that are really parts of another <span>· {mine.length}</span></h2>
          <p className="tu-note">For example a month of Meditation Mondays belongs to the Meditation Pass. A part shares its program’s Foundation, Mood board and Words.</p>
          <ul>{mine.map(r => (
            <li key={r.key} className="tu-row"><div><a href={`/ops/programs/${encodeURIComponent(r.key)}`}>{r.title}</a><small>{day(r.date)}</small></div>
              <div className="tu-acts"><PartPick mode="parent" series={r.program} current={entry(r.program)?.part_of || ''} label={entry(entry(r.program)?.part_of)?.title || ''} options={canHold.filter(t => keyOf(t.key) !== keyOf(r.program) && !below(r.program, offs).has(keyOf(t.key)))} /><HidePick k={r.key} title={r.title} /></div></li>))}</ul></section>
        <section className="pf-panel tu-sec"><h2>What kind of program is each one? <span>· {uncat.length} without a category</span></h2>
          <p className="tu-note">A category such as Special Events groups independent programs of the same kind. It is saved in Ops only; the website and the Master Schedule sheet are not changed. You can also set it on any program’s own page.</p>
          {uncat.length === 0 ? <p className="tu-none">Everything has a category.</p> : <ul>{uncat.map(r => (
            <li key={r.key} className="tu-row"><div><a href={`/ops/programs/${encodeURIComponent(r.key)}`}>{r.title}</a><small>{day(r.date)}</small></div>
              <CategoryPick k={r.key} current="" options={allCategories(cats.custom)} guessed="" /></li>))}</ul>}</section>
        {moments.length > 0 && <section className="pf-panel tu-sec"><h2>Already attached <span>· {moments.length}</span></h2>
          <ul>{moments.map(m => (
            <li key={m.sid} className="tu-row"><div><span>{m.title || m.sid}</span><small>{m.label || kindLabel(m.kind, kinds)} · {entry(m.program)?.title || m.program}</small></div><MomentPick mode="take" sid={m.sid} /></li>))}</ul></section>}
        {hiddenList.length > 0 && <section className="pf-panel tu-sec"><h2>Hidden <span>· {hiddenList.length}</span></h2><p className="tu-note">Taken off Program Design and this page. Nothing on the schedule changed: to cancel something for real, open it and use Cancel event.</p>
          <ul>{hiddenList.map(h => (
            <li key={h.key} className="tu-row"><div><span>{h.title || h.key}</span><small>{hideLabel(h.reason)}</small></div><HidePick mode="show" k={h.key} /></li>))}</ul></section>}
      </div>
    </Shell>);
}
