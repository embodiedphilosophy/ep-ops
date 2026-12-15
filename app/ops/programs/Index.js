import { listTasks } from '@/lib/ops/taskstore';
import { dedupe, visibleTo } from '@/lib/ops/tasks';
import { loadCalendar } from '@/lib/calendar';
import { todayET, zoomLinkOf, emailsOf } from '@/lib/events';
import { readinessRows } from '@/lib/ops/readiness';
import { isTeacher, canEditEvents, isStaff, canAds } from '@/lib/ops/nav';
import { sentIdeas } from '@/lib/ops/adsinsights';
import IdeasStrip from './IdeasStrip';
import { sheetChecks } from '@/lib/ops/sheetchecks';
import { readRange, toObjects } from '@/lib/google';
import { readPlain } from '@/lib/ops/store';
import { parse } from '@/lib/ops/launches';
import { GROUPS, groupOf, groupsOf, isWeekend, programHref, launchFor, circleOf, readyOf, sections, campaignRows } from '@/lib/ops/programindex';
import { redirect } from 'next/navigation';
import Shell, { opsUser } from '../Shell';
import { AddEvent } from '../events/EventActions';
import { AddProgram } from '../events/ProgramEditor';
import CalendarEvent from './CalendarEvent';
import Weekends from './Weekends';
import { facultyNames } from '@/lib/ops/facultynames';
import Outline from './Outline';
import TeacherChip from './TeacherChip';
import YearView from './YearView';
import { sharedPageOf } from '@/lib/ops/sharedpages';
import { outlineOf, workshopTitle } from '@/lib/ops/programoutline';
import { readLandingPages, pageForProgram } from '@/lib/ops/landingpages';
import { landingRows, pageUrl } from '@/lib/ops/landing';
import { seriesLinksOf, inCircle, circleLinkFor } from '@/lib/ops/joinurl';
import { zoomMode } from '@/lib/zoomplan';
import { evId } from '@/lib/ops/emailkit';
import { loadInvites, signedEmails } from '@/lib/ops/faculty';
import { teacherRows } from '@/lib/ops/teachers';
import { statusFor } from '@/lib/ops/teacherstatus';
import { sessionsToFill } from '@/lib/ops/sessionsfill';
import { pencilledRows, pencilledHref } from '@/lib/ops/pencilled';
const OUTLINE_CHIPS = ['all', 'sadhana', 'wisdom', 'meditation', 'lrl', 'special'];

// Everything EP runs (EP Ops 2, step 4): the old Programming list as one table, needs attention first, then month by month, with the
// campaigns beside the programs. It reads exactly what the old page read; a row opens the program. The older modes of that page
// (Past, Cancelled, Recently done) are in Older.js; a program opens its own page.
const RANGES = [['8w', 8, '8 weeks'], ['3m', 13, '3 months'], ['6m', 26, '6 months'], ['12m', 52, '12 months']];
const rangeOf = sp => RANGES.find(([k]) => k === sp?.range) || RANGES[2];
const first = v => (Array.isArray(v) ? v[0] : v) || '';
const href = (sp, extra) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ range: first(sp?.range), program: first(sp?.program), layout: first(sp?.layout), ...extra })) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `/ops/programs?${s}` : '/ops/programs';
};
const day = (d, year) => d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' }) : '';
const monthName = m => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const labelOfGroup = k => (GROUPS.find(g => g[0] === k) || [])[1] || '';

export default async function ProgramsIndex({ searchParams }) {
  const sp = (await searchParams) || {};
  // The older lists of Programming: Past, Cancelled, Recently done. One program is its own page now (an old ?event= link is sent there).
  if (first(sp.show)) return (await import('./Older')).default({ searchParams: Promise.resolve(sp) });
  if (first(sp.event)) redirect(`/ops/programs/${encodeURIComponent(first(sp.event))}`);

  const user = await opsUser();
  const teacherView = isTeacher(user), staff = isStaff(user), editor = canEditEvents(user);
  // Every read that doesn't depend on another starts now, side by side, and is waited for only where it's used (Dec 2026: read one
  // after another, the page waited on each in turn and took 15+ seconds whenever Google was busy)
  const pTasks = listTasks();
  const pLaunches = staff ? readPlain('Launches', { light: true }).catch(() => null) : null;
  const pPlan = staff ? readPlain('Email Plan', { light: true }).catch(() => null) : null;
  const pCal = editor || staff ? loadCalendar().catch(() => []) : Promise.resolve([]);
  const pTracks = editor ? readRange(process.env.CALENDAR_SHEET_ID, "'Track Defaults'!A1:A50").then(v => toObjects(v).map(r => String(r.track).toUpperCase()).filter(Boolean)).catch(() => []) : null;
  const pWho = staff ? Promise.all([loadInvites().catch(() => []), teacherRows({ fresh: false }).then(r => r.map(x => x.values)).catch(() => []), signedEmails().catch(() => new Set())]) : null;
  const pHeld = staff ? pencilledRows().catch(() => []) : null;
  const pIdeas = staff && canAds(user) ? sentIdeas().catch(() => []) : null;
  let pFaculty = null; const faculty$ = () => (pFaculty ||= facultyNames().catch(() => []));
  pTasks.catch(() => {}); // its failure is reported below, where it's awaited
  let tasks = [], error = '';
  try { tasks = dedupe(await pTasks); if (teacherView) tasks = visibleTo(user, tasks); } catch (e) { error = e.message; }
  const [, weeks0, rangeLabel0] = rangeOf(sp);
  // Sādhana School, Wisdom School, Meditation Pass, Living Room Lectures and Special Events show as an outline (seasons; years; events), a year ahead; ?layout=list for the table
  // All (Jake, 9 Dec 2026): every program by start date, or every session by day (?by=session), each unfolding to edit. Staff only;
  // a teacher keeps the table of their own sessions.
  // One switch above the list (Jake, 9 Dec 2026: two rows of view buttons were confusing): Programs (the outline), Sessions (every
  // session by day, each unfolding on its own), Calendar. ?layout=list still gives the old table (campaigns, teachers, and links).
  // Year (Jake, 15 Dec 2026): the coming 12 months on one timeline, a lane per school, so overlaps show (YearView.js)
  const view = first(sp.layout) === 'year' ? 'year' : first(sp.layout) === 'calendar' ? 'calendar' : first(sp.layout) === 'list' ? 'list' : first(sp.layout) === 'sessions' || first(sp.by) === 'session' ? 'sessions' : '';
  const useOutline = (staff || editor) && OUTLINE_CHIPS.includes(first(sp.program) || 'all') && !['calendar', 'list', 'year'].includes(view);
  const bySession = view === 'sessions';
  const year = view === 'year' && (staff || editor);
  const weeks = useOutline || year ? Math.max(weeks0, 56) : weeks0, rangeLabel = useOutline || year ? '12 months' : rangeLabel0;
  const pLp = useOutline && editor ? readLandingPages().catch(() => ({ pages: [] })) : null, pLpRows = useOutline && editor ? landingRows().catch(() => []) : null;
  if (useOutline && editor) faculty$();
  const rows = await readinessRows(user, tasks, { teacherView, weeks }).catch(e => { error ||= e.message; return []; });
  const today = todayET();

  // Launches and their emails (read only; a missing tab just means no launches yet), staff only
  let launches = [], plan = [];
  if (staff) {
    const l = await pLaunches;
    launches = (l?.rows || []).map(r => ({ ...r.values, dates: parse(r.values.dates_json, {}), steps: parse(r.values.steps_json, []) }));
    plan = (await pPlan)?.rows.map(r => r.values) || [];
  }
  const fullCal = editor ? await pCal : [];
  const pastPrograms = editor ? (() => {
    const by = new Map();
    for (const e of fullCal) if (e.series && e.track !== 'MM') { const p = by.get(e.series) || { series: e.series, name: e.program_name || e.title.split(':')[0].trim(), track: e.track, first: e.date, count: 0 }; p.count++; if (e.date < p.first) p.first = e.date; by.set(e.series, p); }
    return [...by.values()].filter(p => p.count > 1).sort((a, b) => b.first.localeCompare(a.first)).map(p => ({ ...p, label: `${p.name} (${p.first.slice(0, 7)}, ${p.count} sessions)` }));
  })() : [];
  const tracks = editor ? await pTracks : [];

  // The rows, each with its launch, Circle state and group; campaigns come from the launches that no program claims
  // Who is teaching each program (staff only; read only, light cached reads): invitations on file, the Teachers tab, and who has signed
  const [invites, profiles, signed] = staff ? await pWho : [[], [], new Set()];
  const programs = rows.map(r => ({ ...r, group: groupOf(r), groups: groupsOf(r), launch: staff ? launchFor(r, launches, plan) : null, circle: staff ? circleOf(r) : null,
    teacher: staff ? statusFor(r, { invites, profiles, signed, today }) : null }));
  // Programs held as Pencilled (waiting on one teacher's yes): not on the Master Schedule, so listed here
  const held = staff ? (await pHeld).filter(r => r.status === 'pencilled') : [];
  // The teacher line: the same session counts as Teachers › Gaps (sessionsToFill, next 90 days), each a link there, so the two never disagree
  const gaps = staff ? sessionsToFill(fullCal.length ? fullCal : await pCal, { invites, profiles, signed, today }).tiles : null;
  const camps = staff ? campaignRows(launches, plan, programs, today) : [];
  const chip = ['all', ...GROUPS.slice(1).map(g => g[0])].includes(first(sp.program)) ? first(sp.program) : 'all';
  const shown = chip === 'campaigns' ? [] : chip === 'all' ? programs : programs.filter(r => r.groups.includes(chip));
  const shownCamps = chip === 'all' || chip === 'campaigns' ? camps : [];
  const count = k => k === 'all' ? programs.length + camps.length : k === 'campaigns' ? camps.length : programs.filter(r => r.groups.includes(k)).length;
  const calendar = view === 'calendar';
  const { attention, months } = sections([...shown, ...shownCamps], today);
  const sub = r => r.campaign ? r.kind : r.program ? `${labelOfGroup(r.group) || r.track} · ${r.allSessions} sessions` : `${labelOfGroup(r.group) || r.track}${r.events.length > 1 ? ` · ${r.events.length} sessions` : ''}`;
  const dates = r => !r.date ? 'No dates yet' : r.end_date && r.end_date !== r.date ? `${day(r.date)} – ${day(r.end_date, r.end_date.slice(0, 4) !== today.slice(0, 4))}` : day(r.date, r.date.slice(0, 4) !== today.slice(0, 4));
  const target = r => r.campaign ? r.href : programHref(r.key);
  // The outline: every item with what it needs to unfold and be edited in place
  let outline = null, outlineFaculty = [];
  if (useOutline) {
    const seriesLinks = seriesLinksOf(fullCal);
    // Each program's landing page (the website feed), so a card can edit it in place
    const lpPages = editor ? (await pLp).pages : [];
    const lpRows = editor ? await pLpRows : []; // drafts aren't on the website's list yet
    const landingOf = (r, ev0) => {
      if (!editor) return null;
      const sh = sharedPageOf(r); // Living Room Lectures: one page for every lecture
      if (sh) return { owner: sh.series, slug: sh.slug, url: sh.url, shared: sh.note };
      const lp = pageForProgram(lpPages, { series: r.program, firstDay: r.events.find(e => e.sched_id)?.date || r.date });
      const owner = r.program || (lp?.editable ? ev0?.sched_id : '') || ev0?.sched_id || '';
      const row = owner && lpRows.find(x => x.series === owner);
      if (row && String(row.status).toLowerCase() === 'linked') return { owner, slug: '', url: row.link, linked: true };
      if (row) return { owner, slug: '', url: pageUrl(row.slug), draft: String(row.status).toLowerCase() !== 'live' };
      if (lp && !lp.editable) return { url: lp.url, code: true };
      return owner ? { owner, slug: lp?.editable && !lp.series ? lp.slug : '', url: lp?.url || '' } : null;
    };
    const item = r => {
      const coming = r.events.filter(e => e.sched_id && !/cancel/i.test(e.status || '') && (e.end_date || e.date) >= today), ev0 = coming[0] || r.events.find(e => e.sched_id);
      const link = ev0 ? (zoomLinkOf(ev0) || (ev0.series && seriesLinks[ev0.series]) || '') : '', circle = ev0 ? inCircle(ev0) : false;
      return {
        key: r.key, title: r.title, label: r.label || '', date: r.date || '', when: dates(r), teachers: r.teachers || '',
        // a multi-day row standing for the whole program (Meditation Resolution) isn't counted as one of its sessions
        count: (r.program ? r.allSessions : r.events.length) - (r.events.length > 1 ? r.events.filter(e => e.end_date && e.end_date !== e.date).length : 0),
        ready: readyOf(r), teacher: r.teacher, href: programHref(r.key), program: r.program || '', sessionId: !r.program && ev0 ? ev0.sched_id : '',
        shown: Object.fromEntries(r.events.map(e => [evId(e), { teachers: e.teachers || '', host: e.course_host || '' }])), landing: landingOf(r, ev0),
        zoom: ev0 ? { id: ev0.sched_id, link: circle ? '' : link, circle, circleLink: circle ? circleLinkFor(ev0) : '', recipients: emailsOf(ev0), series: !!ev0.series && r.events.length > 1,
          own: !!ev0.series && r.events.length > 1 && zoomMode(ev0.zoom) === 'one-off', missing: coming.filter(e => !zoomLinkOf(e)).length } : null,
      };
    };
    // Meditation Pass: a month of Mondays, edited together (the program editor, for just those sessions)
    const monthItem = m => {
      const coming = m.events.filter(e => (e.end_date || e.date) >= today), names = [...new Set(m.events.flatMap(e => String(e.teachers || '').split(',').map(x => x.trim()).filter(Boolean)))];
      const open = m.events.filter(e => !String(e.teachers || '').trim()).length;
      return { key: m.key, title: m.title, label: '', date: m.date, when: `${m.events.length} Monday${m.events.length === 1 ? '' : 's'}: ${m.events.map(e => Number(e.date.slice(8))).join(', ')}`,
        count: 0, teachers: names.join(', '), href: '', ids: m.events.map(e => e.sched_id),
        ready: !coming.length ? { word: 'Done', cls: 'ok', next: '' } : open ? { word: `${open} to name`, cls: 'soon', next: `Teacher to name on ${open} Monday${open === 1 ? '' : 's'}` } : { word: 'Teachers named', cls: 'ok', next: '' },
        teacher: staff ? statusFor({ events: m.events }, { invites, profiles, signed, today }) : null,
        shown: Object.fromEntries(m.events.map(e => [evId(e), { teachers: e.teachers || '', host: e.course_host || '' }])), zoom: null };
    };
    // All › by session: one session, edited on its own (a program's session through the program editor, so its module title stays its own)
    const sessionItem = ({ ev, row: r }) => {
      const link = zoomLinkOf(ev) || (ev.series && seriesLinks[ev.series]) || '', circle = inCircle(ev);
      const wd = new Date(`${ev.date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
      const wk = r.program && isWeekend(r) ? `${workshopTitle(ev)} (SS Workshop)` : '';
      return { key: `s-${ev.sched_id}`, title: wk ? `${/practicum/i.test(`${ev.internal_title || ''} ${ev.title || ''} ${r.title}`) ? 'Practicum' : 'Open Session'}: ${workshopTitle(ev)}` : ev.module_title || ev.title, label: wk || (r.program ? r.title : (labelOfGroup(r.group) || '')), date: ev.date,
        when: `${wd}${ev.time ? ` · ${ev.time}` : ''}`, count: 0, teachers: ev.teachers || '', href: programHref(r.key),
        ready: (ev.end_date || ev.date) < today ? { word: 'Done', cls: 'ok', next: '' } : String(ev.teachers || '').trim() ? { word: 'Teacher named', cls: 'ok', next: '' } : { word: 'Teacher to name', cls: 'soon', next: '' },
        ids: r.program ? [ev.sched_id] : null, sessionId: r.program ? '' : ev.sched_id,
        teacher: staff ? statusFor({ events: [ev] }, { invites, profiles, signed, today }) : null,
        shown: { [evId(ev)]: { teachers: ev.teachers || '', host: ev.course_host || '' } },
        zoom: { id: ev.sched_id, link: circle ? '' : link, circle, circleLink: circle ? circleLinkFor(ev) : '', recipients: emailsOf(ev), series: false, own: false, missing: zoomLinkOf(ev) ? 0 : 1 } };
    };
    // A weekend workshop: its Open Session and Practicum, edited together
    const weekendItem = w => {
      const done = w.events.every(e => (e.end_date || e.date) < today), open = w.events.filter(e => !String(e.teachers || '').trim()).length;
      const names = [...new Set(w.events.flatMap(e => String(e.teachers || '').split(',').map(x => x.trim()).filter(Boolean)))];
      const ev0 = w.events[0], link = zoomLinkOf(ev0) || (ev0.series && seriesLinks[ev0.series]) || '', circle = inCircle(ev0);
      return { key: w.key, title: w.title, label: 'Sādhana School', date: w.date, when: w.events.map(e => new Date(`${e.date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })).join(' & '),
        count: 0, teachers: names.join(', '), href: '', ids: w.events.map(e => e.sched_id),
        ready: done ? { word: 'Done', cls: 'ok', next: '' } : open ? { word: 'Teacher to name', cls: 'soon', next: '' } : { word: 'Teachers named', cls: 'ok', next: '' },
        teacher: staff ? statusFor({ events: w.events }, { invites, profiles, signed, today }) : null,
        shown: Object.fromEntries(w.events.map(e => [evId(e), { teachers: e.teachers || '', host: e.course_host || '' }])),
        zoom: { id: ev0.sched_id, link: circle ? '' : link, circle, circleLink: circle ? circleLinkFor(ev0) : '', recipients: emailsOf(ev0), series: false, own: false, missing: zoomLinkOf(ev0) ? 0 : 1 } };
    };
    // A season with its "Enrollment opens" session inside it (lib/ops/programoutline.js foldEnrollment)
    const programItem = r => {
      const it = item(r);
      if (!r.enrollment?.length) return it;
      return { ...it, when: `${it.when} · enrollment opens ${r.enrollment.map(e => day(e.date)).join(', ')}`,
        children: r.enrollment.map(e => ({ ...item(e), label: 'Enrollment opens' })), childrenTitle: 'Also part of this season' };
    };
    // The Living Room Lectures, or the Wisdom School monthly lectures, as one card: each lecture unfolds inside it (lib/ops/programoutline.js collect)
    const collectionItem = c => {
      const on = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
      const kids = c.rows.map(r => ({ ...item(r), label: on(r.date) }));
      const n = Math.max(0, c.rows.findIndex(r => (r.end_date || r.date) >= today)), ahead = c.rows.filter(r => (r.end_date || r.date) >= today).length;
      const shared = kids.find(k => k.landing?.shared)?.landing || null; // the Living Room Lectures share one page: shown once, on the card
      const nk = kids[n];
      return { key: c.key, title: c.title, label: '', date: c.date, count: 0, teachers: '', href: '', zoom: null, collection: true,
        when: ahead ? `Next ${day(c.rows[n].date, c.rows[n].date.slice(0, 4) !== today.slice(0, 4))} · ${ahead} lecture${ahead === 1 ? '' : 's'} to come` : `${kids.length} lectures`,
        ready: ahead ? { ...nk.ready, next: nk.ready.next ? `Next lecture: ${nk.ready.next}` : '' } : { word: 'Done', cls: 'ok', next: '' },
        landing: shared, children: shared ? kids.map(k => ({ ...k, landing: null })) : kids, childrenTitle: '' };
    };
    const o = outlineOf(chip, shown, { bySession, today });
    outline = o && { sections: o.sections.map(sec => ({ ...sec, groups: sec.groups.map(g => ({ ...g, items: g.items.map(x => x.month ? monthItem(x) : x.weekend ? weekendItem(x) : x.ev ? sessionItem(x) : x.collection ? collectionItem(x) : programItem(x)) })) })) };
    outlineFaculty = editor ? await faculty$() : [];
  }

  const row = r => {
    const rd = r.campaign ? { word: r.launch.status, cls: r.status === 'green' ? 'ok' : 'none', next: '' } : readyOf(r);
    return (
      <tr key={r.key}>
        <td><a className="pg-name" href={target(r)}>{r.title}</a><span className="sub">{sub(r)}</span></td>
        <td className="pg-when">{dates(r)}</td>
        <td className="pg-fac">{r.teachers || (r.campaign ? '—' : 'To confirm')}{r.teacher && <><br /><TeacherChip t={r.teacher} /></>}</td>
        <td><span className={`ops-status ${rd.cls}`}>{rd.word}</span>{rd.next && <span className="sub pg-next">{rd.next}</span>}{r.late > 0 && <span className="sub pg-next late">{r.late} task{r.late === 1 ? '' : 's'} late</span>}</td>
        {staff && <td>{r.launch ? <a href={r.campaign ? r.href : `/ops/programs?view=launches&id=${encodeURIComponent(r.launch.id)}`}>{r.launch.text}</a> : <span className="none">—</span>}</td>}
        {staff && <td>{r.circle ? <span className={`pg-circle ${r.circle.state}`}>{r.circle.text}</span> : <span className="none">—</span>}</td>}
      </tr>);
  };
  // Ideas from Ads (Ads PR 5): read from the dashboard's own database, only for directors and the Ads role, and only if the Ads tables exist (reading makes none)
  const ideas = staff && canAds(user) ? await pIdeas : [];
  const pick = ideas.find(i => i.id === first(sp.idea));
  const cols = staff ? 6 : 4;
  const outlined = (staff || editor) && OUTLINE_CHIPS.includes(chip);
  const show = (
    <div className="pg-show">
      <span className="pg-show-k">Show</span>
      <nav className="ops-filters" aria-label="Show">
        {outlined ? <>
          <a href={href(sp, { layout: '' })} aria-current={view === '' || view === 'list' ? 'page' : undefined}>By program</a>
          <a href={href(sp, { layout: 'sessions' })} aria-current={view === 'sessions' ? 'page' : undefined}>By session</a>
        </> : <a href={href(sp, { layout: '' })} aria-current={!calendar ? 'page' : undefined}>List</a>}
        {(staff || editor) && <a href={href(sp, { layout: 'year' })} aria-current={year ? 'page' : undefined}>Year</a>}
        <a href={href(sp, { layout: 'calendar' })} aria-current={calendar ? 'page' : undefined}>Calendar</a>
      </nav>
      <span className="sub">{year ? 'The coming 12 months side by side. Open any bar to edit it.' : calendar ? 'Month by month' : view === 'sessions' ? 'Every session, day by day. Open one to edit it.' : outlined ? 'Soonest first. Open one to edit it.' : ''}</span>
    </div>);
  const head = (<>
    {editor && <div className="pg-add"><AddEvent tracks={tracks} /><AddProgram key={pick?.id || 'blank'} tracks={tracks} past={pastPrograms} initial={pick ? { name: pick.title, parent: pick.parent, track: pick.track } : null} /></div>}
  </>);
  const issues = editor ? sheetChecks(fullCal) : [];
  // Sahṛdaya Upāya: the coming weekend workshops as one outline to edit (titles, descriptions, faculty), Saturday and Sunday side by side
  const weekendSeries = chip === 'sahridaya' && editor ? [...new Set(programs.filter(r => isWeekend(r) && r.program && (r.end_date || r.date) >= today).map(r => r.program))] : [];
  const faculty = weekendSeries.length ? await faculty$() : [];

  return (
    <Shell user={user} current="programs" desc="Everything coming up, soonest first. Open anything to edit it." eyebrow={`Programs · next ${rangeLabel}${teacherView ? ', your events' : ''}`} title="Everything EP runs" head={head}>
      {error && <p className="ops-note">Couldn’t load everything right now ({error}).</p>}
      {issues.length > 0 && (
        <details className="ops-sheetchecks">
          <summary>{issues.length} thing{issues.length === 1 ? '' : 's'} on the Master Schedule look{issues.length === 1 ? 's' : ''} off</summary>
          <ul>{issues.map((x, i) => <li key={i}><span className="trk">{x.kind}</span> {x.key ? <a href={programHref(x.key)}>{x.text}</a> : x.text}</li>)}</ul>
        </details>)}
      {staff && (
        <nav className="pg-chips" aria-label="Which programs">
          {GROUPS.map(([k, label]) => <a key={k} href={href(sp, { program: k === 'all' ? '' : k })} aria-current={chip === k ? 'page' : undefined}>{label}{k !== 'all' && count(k) > 0 && <span className="n">{count(k)}</span>}</a>)}
        </nav>)}
      {gaps && (gaps.open + gaps.waiting + gaps.byHand + gaps.confirmed) > 0 && (
        <p className="pg-teachers" aria-label="Teachers, next 90 days"><b>Teachers, next 90 days</b>
          <a className="ops-status risk" href="/ops/teachers?view=sessions&open=1">{gaps.open} session{gaps.open === 1 ? '' : 's'} open</a>
          <a className="ops-status soon" href="/ops/teachers?view=invitations&folder=waiting">{gaps.waiting} waiting on a reply</a>
          <a className="ops-status soon" href="/ops/teachers?view=sessions">{gaps.byHand} added by hand</a>
          <a className="ops-status ok" href="/ops/teachers?view=sessions">{gaps.confirmed} confirmed</a>
          <a className="pg-teachers-go" href="/ops/teachers?view=sessions">See the gaps →</a></p>)}
      {held.length > 0 && (
        <section className="pg-held" aria-label="Pencilled programs">
          <h2>Pencilled <span>{held.length}</span></h2>
          <ul className="ops-hours-req">{held.map(h => (
            <li key={h.id}><span><a className="pg-name" href={pencilledHref(h.id)}>{h.name}</a> <span className="sub">{day(h.start, true)} · {h.count} session{h.count === 1 ? '' : 's'} · held, nothing public yet</span></span>
              <span><span className="ops-status none">Pencilled · waiting on the teacher’s yes</span> <a className="chip" href={`/ops/teachers?view=invitations&for=${encodeURIComponent(`pencil:${h.id}`)}`}>Open invitation</a></span></li>))}
          </ul>
        </section>)}
      {show}
      <IdeasStrip ideas={ideas} user={user} />
      {weekendSeries.length > 0 && <Weekends series={weekendSeries} today={today} faculty={faculty} />}
      {year ? <YearView rows={shown} today={today} href={target} />
        : outline ? <Outline outline={outline} today={today} faculty={outlineFaculty} editor={editor} staff={staff} />
        : shown.length + shownCamps.length === 0 ? <p className="ops-empty pg-empty">{chip === 'all' ? `No events in the next ${rangeLabel}.` : `Nothing here in the next ${rangeLabel}.`}</p>
        : calendar ? <MonthGrid items={[...shown, ...shownCamps]} today={today} target={target} editor={editor} /> : (
          <div className="pg-scroll"><table className="pg-table">
            <thead><tr><th>Program</th><th>Dates</th><th>Faculty</th><th>Ready?</th>{staff && <th>Launch</th>}{staff && <th>Circle</th>}</tr></thead>
            {attention.length > 0 && <tbody><tr className="pg-group"><th colSpan={cols} scope="colgroup">Needs attention</th></tr>{attention.map(row)}</tbody>}
            {months.map(m => <tbody key={m.month}><tr className="pg-group"><th colSpan={cols} scope="colgroup">{monthName(m.month)}</th></tr>{m.rows.map(row)}</tbody>)}
          </table></div>)}
      <nav className="pg-more" aria-label="Range and older sessions">
        {!outline && !year && <><span>Show the next</span>
        {RANGES.map(([k, , label]) => <a key={k} href={href(sp, { range: k })} aria-current={rangeOf(sp)[0] === k ? 'page' : undefined}>{label}</a>)}</>}
        {(outline || year) && <span>The coming 12 months</span>}
        <span className="gap" aria-hidden="true" />
        {editor && <a href="/ops/programs?show=past">Past events</a>}
        {editor && <a href="/ops/programs?view=retreats">Retreat bookings</a>}
        {editor && <a href="/ops/programs?show=cancelled">Cancelled sessions</a>}
        <a href="/ops/programs?show=done">Recently done</a>
      </nav>
    </Shell>
  );
}

// Calendar: one month grid per month. Each session is a small link to its program, or, for the people who edit
// events, a chip that opens a pop-up to change that session's details right here (CalendarEvent.js).
function MonthGrid({ items, today, target, editor }) {
  const byDay = {};
  for (const r of items) {
    if (r.campaign) { if (r.date) (byDay[r.date] ||= []).push({ r, title: r.title }); continue; }
    for (const e of r.events) (byDay[e.date] ||= []).push({ r, e, title: r.program ? r.title : e.title });
  }
  const months = [...new Set(Object.keys(byDay).map(d => d.slice(0, 7)))].sort();
  if (!months.length) return <p className="ops-empty pg-empty">Nothing dated in this stretch.</p>;
  return months.map(m => {
    const first = new Date(`${m}-01T12:00:00Z`), lead = (first.getUTCDay() + 6) % 7, n = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
    const cells = [...Array(lead).fill(null), ...Array.from({ length: n }, (_, i) => `${m}-${String(i + 1).padStart(2, '0')}`)];
    return (
      <section key={m} className="pg-month" aria-label={monthName(m)}>
        <h2 className="ops-sub">{monthName(m)}</h2>
        <div className="pg-cal-scroll"><div className="pg-cal" role="grid">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(w => <b key={w} className="wd" role="columnheader">{w}</b>)}
          {cells.map((d, i) => d ? (
            <div key={d} role="gridcell" className={`cell${d === today ? ' today' : ''}`}><span className="num">{Number(d.slice(8))}</span>
              {(byDay[d] || []).map((x, j) => {
                const cls = x.r.campaign ? 'none' : { red: 'risk', amber: 'soon', green: 'ok', grey: 'none' }[x.r.status];
                return editor && x.e?.sched_id
                  ? <CalendarEvent key={x.e.sched_id} id={x.e.sched_id} date={x.e.date} track={x.e.track} title={x.title} cls={cls} href={target(x.r)} />
                  : <a key={j} href={target(x.r)} className={`ev ${cls}`} title={x.title}>{x.title}</a>;
              })}
            </div>) : <div key={`b${i}`} className="cell blank" aria-hidden="true" />)}
        </div></div>
      </section>);
  });
}
