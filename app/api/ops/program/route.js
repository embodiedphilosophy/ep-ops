import { NextResponse } from 'next/server';
import { syncTasksSoon } from '@/lib/ops/tasksoon';
import { assignProgram } from '@/lib/ops/taskgroups';
import { customNames } from '@/lib/ops/workflownames';
import { ensureEntry, entryFor } from '@/lib/ops/programentry';
import { saveOffering, saveCurriculumType, deleteOffering } from '@/lib/ops/offerings';
import { foundationChanges } from '@/lib/ops/foundation';
import { onboardChanges } from '@/lib/ops/onboarding';
import { wordsChanges } from '@/lib/ops/words';
import { moodChanges } from '@/lib/ops/mood';
import { partProblem, containerSlug } from '@/lib/ops/parts';
import { allCategories, catIdFor } from '@/lib/ops/categories';
import { HIDE, momentProblem, kindLabel, kindIdFor } from '@/lib/ops/moments';
import { listNotes, saveNote, listCategories, saveCategory, saveCategoryDef, listHidden, saveHidden, deleteHidden, listMoments, listMomentKinds, saveMomentKind, saveMoment, deleteMoment, listOfferings, listTemplates, getTemplate, saveTemplate, deleteTemplate } from '@/lib/ops/offerings';
import { templateFrom, cleanTemplate, partStarts } from '@/lib/ops/programtemplates';
import { setupStudentEmails, rowOf } from '@/lib/ops/studentemails';
import { refreshSite } from '@/lib/ops/refresh';
import { currentUser } from '@/lib/ops/auth';
import { canEditEvents, isTeacher } from '@/lib/ops/nav';
import { readRows, updateRows, nextIds, ensureColumns, TABLES, ConflictError } from '@/lib/ops/store';
import { readRange, toObjects } from '@/lib/google';
import { FIELDS, check } from '@/lib/ops/eventfields';
import { PLAN_COLS, WINDOWS, defaultLaunch, daysBetween } from '@/lib/ops/plan';
import { launchRows, shiftLaunch } from '@/lib/ops/launchtasks';
import { PROGRAM_COLS, CADENCES, SHARED, sessionDates, nextDate, publicTitle, seriesSlug, sessionName, hostLabelOf } from '@/lib/ops/programs';
import { todayET } from '@/lib/events';
import { emailBook, emailsFor, missingNote } from '@/lib/ops/teacheremails';
import { readingWeeks, moveWeeks } from '@/lib/ops/seasonreadings';
import { loadCalendar } from '@/lib/calendar';
import { eachLinks, zoomTrouble } from '@/lib/ops/zoomlinks';
import { zoomMode } from '@/lib/zoomplan';
import { followCircle } from '@/lib/ops/circlefollow';
import { askTeacher, requestsFor, markEdited } from '@/lib/ops/teacherask';

export const dynamic = 'force-dynamic';
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^E\d{3,}$/;
const fail = (error, status = 400, extra = {}) => NextResponse.json({ error, ...extra }, { status });
const field = key => FIELDS.find(f => f.key === key);
// Where each editable value lives
const TABLE_OF = { 'Teachers & Hosts': 'schedule', Time: 'schedule', 'Program Name': 'details', 'Module Title': 'details', 'Parent Program': 'details' };
// "E047,E052" → ['E047', 'E052'] (a month of sessions), or null
const idsOf = v => { const xs = String(v || '').split(',').map(x => x.trim().toUpperCase()).filter(x => ID.test(x)); return xs.length ? [...new Set(xs)].slice(0, 40) : null; };
const tableOf = key => TABLE_OF[key] || field(key)?.table || 'details';

async function editor({ teachers = false } = {}) {
  const user = await currentUser();
  if (!user) return [null, fail('Please sign in again', 401)];
  if (!canEditEvents(user) && !(teachers && isTeacher(user))) return [null, fail('Only Jacob, Irene and Floss can edit programs', 403)];
  return [user];
}
// A teacher may write the module title and description of the sessions they teach (named in Teachers, or
// their email in the reminder emails), nothing else
const teaches = (user, s) => String(s.values['Teachers & Hosts']).split(',').map(x => x.trim()).includes(user.name)
  || String(s.values['Teacher/Host Emails']).toLowerCase().split(/[\s,;]+/).includes(String(user.email).toLowerCase());

// A program's sessions straight from Schedule + Event Details (fresh), soonest first
// ids: instead of a series, these sessions (Programs › Meditation Pass edits a month at a time, whatever series each Monday has)
async function sessionsOf(series, ids = null) {
  const [sched, det] = await Promise.all([readRows('schedule'), readRows('details')]);
  const D = Object.fromEntries(det.map(r => [r.id, r.fields]));
  const want = ids && new Set(ids);
  return sched
    .filter(r => want ? want.has(r.id) : String(D[r.id]?.Series || '').trim() === series)
    .map(r => {
      const d = D[r.id] || {}, s = r.fields;
      return {
        id: r.id, date: normDate(s.Date), track: String(s.Track || '').toUpperCase(), event: s.Event || '', status: s.Status || '',
        values: Object.fromEntries([...SHARED, 'Module Title', 'Summary', 'Public Title', 'Zoom Link'].map(k => [k, String((tableOf(k) === 'schedule' ? s : d)[k] ?? '')])),
      };
    })
    .filter(x => !/cancel/i.test(x.status))
    .sort((a, b) => a.date.localeCompare(b.date) || timeOrder(a.values.Time) - timeOrder(b.values.Time))
    // A multi-day row standing for the whole program ("Meditation Resolution (Jan 01–Jan 05)": its website listing, promos and
    // Circle event) beside the program's own sessions: kept for what every session shares, but not listed as a session
    .map((x, _, all) => ({ ...x, umbrella: RANGE.test(x.event) && all.length > 1 }));
}
const RANGE = /\([A-Za-z]{3}\s*\d{1,2}\s*[–-]\s*[A-Za-z]{3}\s*\d{1,2}\)/;
// "9am ET" → minutes, so two sessions on one day list in the order they happen
const timeOrder = t => { const m = String(t || '').match(/(\d{1,2})(?::(\d\d))?\s*(am|pm)/i); if (!m) return 9999; return (Number(m[1]) % 12 + (/pm/i.test(m[3]) ? 12 : 0)) * 60 + Number(m[2] || 0); };
function normDate(v) {
  const s = String(v || '').trim();
  if (DATE.test(s)) return s;
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  // a bare day number from the sheet (46701 is 2027-11-10), as lib/calendar.js reads it
  if (/^\d{5}(\.\d+)?$/.test(s) && +s > 30000 && +s < 80000) return new Date(Date.UTC(1899, 11, 30) + Math.floor(+s) * 864e5).toISOString().slice(0, 10);
  return s;
}
// The values every session shares (blank where sessions differ)
function sharedOf(sessions) {
  return Object.fromEntries(SHARED.map(k => {
    const vals = [...new Set(sessions.map(s => s.values[k].trim()))];
    return [k, vals.length === 1 ? vals[0] : ''];
  }));
}
const guessName = sessions => sharedOf(sessions)['Program Name']
  || sessions.map(s => s.values['Public Title']).find(Boolean)?.split(':')[0].trim()
  || sessions[0]?.event.replace(/\s*[—-]\s*(session|week|wk)\b.*$/i, '').trim() || '';

// GET ?series=slug → the program's sessions and shared values, for the Modules editor
export async function GET(req) {
  try { return await getProgram(req); }
  catch (e) {
    // Most often Google's limit on reads a minute (429) after a busy few minutes: say so plainly, the editor offers to try again
    console.error('Program read failed', e.message);
    return fail(/\b429\b|Quota/i.test(e.message) ? 'Google’s sheet is busy for a moment (too many reads this minute). Try again in a few seconds.' : 'Couldn’t read the program just now. Try again shortly.', 503);
  }
}
async function getProgram(req) {
  const [user, denied] = await editor({ teachers: true }); if (!user) return denied;
  const sp = new URL(req.url).searchParams, series = sp.get('series') || '';
  const ids = idsOf(sp.get('ids'));
  if (!series && !ids) return fail('Which program?');
  const sessions = await sessionsOf(series, ids);
  if (!sessions.length) return fail('No sessions with that series on the Schedule', 404);
  if (!canEditEvents(user)) {
    const mine = sessions.filter(s => teaches(user, s)).map(s => s.id);
    if (!mine.length) return fail('You don’t teach in this program', 403);
    const slim = s => ({ ...s, values: { 'Module Title': s.values['Module Title'], Summary: s.values.Summary, 'Teachers & Hosts': s.values['Teachers & Hosts'] } });
    return NextResponse.json({ series, name: guessName(sessions), shared: {}, sessions: sessions.map(slim), mine, teacher: true });
  }
  // A season with Season Readings (Sādhana School): which week's topic and readings sits on each session
  const plan = ids ? null : await readingWeeks(series).catch(e => { console.error('Season Readings read failed', e.message); return null; });
  const readings = plan && { season: plan.season, weeks: plan.weeks.map(({ n, title, focus }) => ({ n, title, focus })) };
  const asks = await requestsFor(sessions.map(s => s.id)).catch(() => ({}));
  return NextResponse.json({ series, name: guessName(sessions), shared: sharedOf(sessions), sessions, readings, asks });
}

// POST { action: 'create', name, track, start, count, every, time?, teachers?, emails?, course_host?, website?, series? }
//      { action: 'modules', series, name, modules: [{ id, module, summary, teachers?, host? }], before: { id: { module, summary, teachers, host } } }
//      { action: 'shared', series, changes: { field: value }, before: { field: value } }
//      { action: 'add-session', series, date? }
//      { action: 'readings', series, order: [week for session 1, 2, …], before: [week titles as shown] }
// Saves that change which sessions a program has or when they are also make its tasks straight away (lib/ops/tasksoon.js), from its
// kind's workflow (lib/ops/kindsteps.js), rather than the next morning
export const maxDuration = 60;
const MAKES_TASKS = new Set(['create', 'plan', 'add-session', 'launch-date', 'partof', 'partof-many', 'container', 'shared', 'modules']);
export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  const res = await handle(body, req);
  if (res.ok && MAKES_TASKS.has(body.action)) syncTasksSoon(`Program Design: ${body.action}`);
  return res;
}
async function handle(body, req) {
  const [user, denied] = await editor({ teachers: body.action === 'modules' }); if (!user) return denied;
  const who = user.name || user.email;
  try {
    if (body.action === 'create') return await create(body, who);
    if (body.action === 'plan') return await savePlan(body, who);
    if (body.action === 'foundation') return await saveFoundation(body, who);
    if (body.action === 'partof') return await savePartOf(body, who);
    if (body.action === 'partof-many') {   // Tidy up: file several programs under one program in a go (each is checked the same way as one at a time)
      const list = [...new Set((Array.isArray(body.series) ? body.series : []).map(x => String(x || '').trim()).filter(Boolean))].slice(0, 60);
      if (!list.length) return fail('Which programs?');
      let done = 0; const failed = [];
      for (const k of list) { const r = await savePartOf({ series: k, parent: body.parent }, who); if (r.ok) done++; else failed.push(k); }
      return NextResponse.json({ ok: failed.length === 0, done, failed, ...(failed.length ? { error: `${done} done; ${failed.length} couldn’t be filed (${failed.slice(0, 3).join(', ')}${failed.length > 3 ? '…' : ''}).` } : {}) }, { status: failed.length ? 409 : 200 });
    }
    if (body.action === 'container') return await makeContainer(body, who);
    if (body.action === 'category') {
      const key = String(body.key || '').trim();
      if (!key) return fail('Which program or event?');
      const cats = await listCategories(), label = String(body.new_category || '').trim().slice(0, 40);
      let cat = String(body.category || '');
      if (label) {
        const same = allCategories(cats.custom).find(x => x[1].toLowerCase() === label.toLowerCase());   // a name that is already in the list uses that one
        cat = same ? same[0] : catIdFor(label);
        if (!same) await saveCategoryDef(cat, label, who);
      }
      else if (cat && !allCategories(cats.custom).some(x => x[0] === cat)) return fail('That category isn’t in the list.', 409);
      await saveCategory(key, cat, who);
      return NextResponse.json({ ok: true });
    }
    if (body.action === 'describe') {
      const key = String(body.key || '').trim();
      if (!key) return fail('Which program or event?');
      await saveNote(key, String(body.text || '').trim().slice(0, 80), who);
      return NextResponse.json({ ok: true });
    }
    if (body.action === 'hide') {
      const key = String(body.key || '').trim(), reason = String(body.reason || '');
      if (!key || !HIDE.some(x => x[0] === reason)) return fail('Pick why: not a program, or cancelled.');
      await saveHidden(key, reason, who, String(body.title || '').slice(0, 160));
      return NextResponse.json({ ok: true });
    }
    if (body.action === 'unhide') { await deleteHidden(String(body.key || '')); return NextResponse.json({ ok: true }); }
    if (body.action === 'moment') return await attachEvent(body, who);
    if (body.action === 'unmoment') { await deleteMoment(String(body.sid || '')); return NextResponse.json({ ok: true }); }
    if (body.action === 'template-save') return await templateSave(body, who);
    if (body.action === 'template-delete') { await deleteTemplate(String(body.id || '')); return NextResponse.json({ ok: true }); }
    if (body.action === 'mood') return await saveMood(body, who);
    if (body.action === 'launch-date') return await saveContainerLaunch(body, who);
    if (body.action === 'delete-program') return await deleteProgram(body, who);
    if (body.action === 'picks') return await savePicks(body, who);
    if (body.action === 'made-by') return await saveMadeBy(body, who);
    if (body.action === 'tiers') return await saveTiers(body, who);
    if (body.action === 'words') return await saveWords(body, who);
    if (body.action === 'onboarding') return await saveOnboarding(body, who);
    if (body.action === 'modules') return await saveModules(body, who, canEditEvents(user) ? null : user);
    if (body.action === 'shared') return await saveShared(body, who);
    if (body.action === 'ask') {
      // Send a session's title and description to its teachers to look over and edit (lib/ops/teacherask.js)
      if (!canEditEvents(user)) return fail('Only Jacob, Irene and Floss can send this', 403);
      const id = String(body.id || '').toUpperCase();
      if (!ID.test(id)) return fail('Which session?');
      const base = process.env.OPS_URL || new URL(req.url).origin;
      const r = await askTeacher(id, { note: String(body.note || '').trim().slice(0, 1000), base, user });
      if (!r.sent.length) return fail(r.why, 400);
      return NextResponse.json({ ok: true, message: `Sent to ${r.sent.join(' and ')}. When they save a change, it shows here and goes to the website and Circle.`, ask: r.record || null });
    }
    if (body.action === 'add-session') return await addSession(body, who);
    if (body.action === 'readings') {
      if (!canEditEvents(user)) return fail('Only Jacob, Irene and Floss can move readings', 403);
      const moved = await moveWeeks(String(body.series || ''), body.order || [], body.before || [], who);
      if (moved.length) refreshSite();
      return NextResponse.json({ ok: true, message: moved.length ? `Moved: ${moved.join('; ')}. The Sādhana School page updates within a minute.` : 'Nothing to move.' });
    }
    return fail('Unknown action');
  } catch (e) {
    if (e instanceof ConflictError) return fail(`Someone else changed this program since you opened it (${e.fields.join(', ')}). Reload and try again.`, 409);
    console.error('Program action failed', body.action, e.message);
    return fail(/^Sheets|^Google/.test(e.message) ? 'Could not save to the sheet. Try again shortly.' : e.message, 502);
  }
}

const ensureProgramCols = () => ensureColumns(TABLES.details.title, [...PROGRAM_COLS, ...PLAN_COLS], { headerRow: TABLES.details.headerRow });
const done = (written, extra = {}) => { if (written.length) refreshSite(); return NextResponse.json({ ok: true, written: written.length, ...extra }); };

async function create({ name, parent = '', track, start, count, every = 'weekly', time = '', teachers = '', emails = '', course_host = '', website = false, series = '', copyFrom = '', launch_date = '', window = '', template = '', mods = null, kind = '' }, who) {
  // kind: one of the kinds added on Tasks & Workflows (K-…), so the program follows that kind's workflow; blank = its track's
  const K = String(kind || '').toUpperCase();
  if (K && !(/^K-/.test(K) && (await customNames({ fresh: true }))[K])) return fail('Pick a kind from the list');
  const tpl = template ? await getTemplate(String(template)) : null;
  if (template && !tpl) return fail('That template is gone. Pick another, or start blank.');
  if (tpl?.parts) return await createFromParts({ name, parent, track, start, tpl, website, course_host, launch_date, window, kind: K }, who);
  const tracks = toObjects(await readRange(process.env.CALENDAR_SHEET_ID, "'Track Defaults'!A1:A50")).map(r => String(r.track).toUpperCase()).filter(Boolean);
  const T = String(track || '').toUpperCase();
  const title = String(name || '').trim();
  const n = Number(count);
  if (!title || title.length > 100) return fail('Give the program a title (up to 100 characters)');
  const parentName = String(parent || '').trim();
  if (parentName.length > 60) return fail('Part of: up to 60 characters');
  if (!tracks.includes(T)) return fail(`Pick a track (${tracks.join(', ')})`);
  if (!DATE.test(String(start)) || isNaN(Date.parse(start))) return fail('Pick the date of the first session');
  if (start < todayET()) return fail('The first session needs a date from today on');
  if (!Number.isInteger(n) || n < 1 || n > 60) return fail('Number of sessions: 1 to 60');
  if (!CADENCES.some(c => c.value === every)) return fail('Pick how often it meets');
  const win = window === '' || window == null ? '' : Number(window);
  if (win !== '' && !WINDOWS.includes(win)) return fail('Planning window: 1, 3, 6 or 12 months');
  const launch = launch_date ? String(launch_date) : defaultLaunch(start);
  if (!DATE.test(launch) || isNaN(Date.parse(launch))) return fail('Pick the day promotion starts');
  if (launch > start) return fail('Promotion starts on or before the first session');
  const slug = seriesSlug(series || `${title}-${start.slice(0, 7)}`);
  if (!slug) return fail('Give the program a series name');
  const values = {};
  for (const [k, raw] of [['Time', time], ['Teachers & Hosts', teachers], ['Teacher/Host Emails', emails], ['Course Host', course_host]]) {
    const r = check(field(k), raw);
    if (r.error) return fail(`${field(k).label}: ${r.error}`);
    values[k] = r.value;
  }
  // A series name already used would merge two programs
  const used = (await readRows('details')).some(r => String(r.fields.Series || '').trim() === slug);
  if (used) return fail(`The series name “${slug}” is already used by another program. Choose another.`);

  // Starting from an earlier program: its modules (in order) and, where this form left them blank, its
  // teachers, reminder emails, course host and time
  const from = copyFrom ? await sessionsOf(String(copyFrom)) : [];
  if (copyFrom && !from.length) return fail('That earlier program has no sessions to copy');
  const old = from.length ? sharedOf(from) : {};
  for (const [k, f] of [['Time', 'Time'], ['Teachers & Hosts', 'Teachers & Hosts'], ['Teacher/Host Emails', 'Teacher/Host Emails'], ['Course Host', 'Course Host']]) if (!values[k] && old[f]) values[k] = old[f];
  if (!values.Time && tpl?.time) values.Time = tpl.time;
  const tm = (mods || tpl?.modules || []);
  const mod = i => from[i]?.values || (tm[i] ? { 'Module Title': tm[i].title, Summary: tm[i].summary } : {});
  // Reminder emails follow the teachers and host: their addresses from People, plus any typed for someone new
  const missing = new Set();
  if (values['Teachers & Hosts'] || values['Course Host']) {
    const r = emailsFor(await emailBook(), values['Teachers & Hosts'], values['Course Host']);
    r.missing.forEach(x => missing.add(x));
    const all = [...new Set([...r.emails.split(/,\s*/), ...String(values['Teacher/Host Emails'] || '').split(/[\s,;]+/)].map(x => x.trim().toLowerCase()).filter(Boolean))];
    values['Teacher/Host Emails'] = all.join(', ');
  }

  await ensureProgramCols();
  const dates = sessionDates(start, n, every);
  const ids = await nextIds('schedule', n);
  const written = [
    ...(await updateRows('schedule', ids.map((id, i) => ({ id, changes: {
      Date: dates[i], Track: T, Event: sessionName(title, i + 1), 'Teachers & Hosts': values['Teachers & Hosts'], Time: values.Time, Status: 'Not started',
    } })), { who, create: true, dates: ['Date'] })),
    ...(await updateRows('details', ids.map((id, i) => ({ id, changes: {
      Series: slug, 'Program Name': title, 'Start Date': start, 'Launch Date': launch, ...(win ? { 'Plan Window': String(win) } : {}), ...(parentName ? { 'Parent Program': parentName } : {}), ...(hostLabelOf(parentName) && !values['Host Label'] ? { 'Host Label': hostLabelOf(parentName) } : {}), 'Public Title': publicTitle(title, mod(i)['Module Title']), 'Teacher/Host Emails': values['Teacher/Host Emails'],
      'Course Host': values['Course Host'], Website: website ? 'TRUE' : 'FALSE',
      ...(mod(i)['Module Title'] ? { 'Module Title': mod(i)['Module Title'] } : {}), ...(mod(i).Summary ? { Summary: mod(i).Summary } : {}),
    } })), { who, create: true })),
  ];
  // Its Course Library entry, made now so building the program fills it in (a failure here never stops the program being made)
  const entry = await ensureEntry({ series: slug, title, track: T, teachers: values['Teachers & Hosts'], start }, who).catch(e => { console.error('Course Library entry failed', e.message); return null; });
  if (tpl && entry?.made && entry.offering) await saveOffering({ ...entry.offering, ...tpl.foundation }).catch(e => console.error('Template Foundation failed', e.message));
  // Student emails: the Enrolled tag, the welcome email's draft and a reminder an hour before every session (lib/ops/studentemails.js).
  // A failure never stops the program being made: it is kept as a problem, shown in Program Design and tried again daily.
  const mail = await setupStudentEmails(slug, who).catch(e => { console.error('Student emails setup failed', e.message); return { failed: true }; });
  const mailNote = mail.failed ? ' The student emails couldn’t be set up just now: press “Set up again” under Student emails on the program page.' : mail.message ? ` ${mail.message}` : '';
  if (K) await assignProgram(`series:${slug}`, K, who).catch(e => console.error('Program kind not saved', e.message));
  return done(written, { series: slug, key: `P-${slug}`, problems: mail.problems?.length || (mail.failed ? 1 : 0), message: `Added ${n} session${n === 1 ? '' : 's'}, ${dates[0]} to ${dates.at(-1)}.${from.length ? ` Modules copied from the earlier program; check them.` : ' Add each module’s title and description next.'}${String(emails || '').trim() ? '' : missingNote([...missing])}${entry?.made ? ' Its Course Library entry is made: fill it in from the program page.' : ''}${mailNote}` });
}

// { action: 'plan', series, launch_date, window, before: { launch_date, window }, confirm? }
// Saves the program's Launch date and planning window on every session row. Moving the Launch date moves the launch's open tasks by
// the same number of days (done ones stay done). If that leaves any less than 3 days away, they are listed first and nothing is saved
// until the person confirms (confirm: true). The Start date is the first session, changed in Structure, not here.
// Step 1 · Foundation: written on the program's Course Library entry (made now if it has none). `before` is the entry's updated_at as the
// page saw it, so a change made meanwhile by someone else isn't overwritten.
async function saveFoundation({ series, changes = {}, before = '' }, who) {
  const key = String(series || '').trim();
  if (!key) return fail('Which program?');
  const c = foundationChanges(changes);
  if (c.error) return fail(c.error);
  const made = c.made || []; delete c.made;
  const have = await entryFor(key);
  const o = have || (await ensureEntry({ series: key, title: changes.title || key }, who)).offering;
  if (have && before && have.updated_at && have.updated_at !== before) return fail('Someone else changed this a moment ago. Reload to see their changes, then try again.', 409);
  for (const [id, label] of made) await saveCurriculumType(id, label, who);
  const saved = await saveOffering({ ...o, ...c, history: [{ at: new Date().toISOString(), who, what: c.curriculum ? 'Changed the Curriculum in Program Design' : 'Changed the Program Details in Program Design' }, ...(o.history || [])].slice(0, 30) });
  return NextResponse.json({ ok: true, updated_at: saved.updated_at });
}

// A month of a weekly track (mm-2027-01) has no title of its own: its Course Library entry (a draft) is named for the month
const WEEKLY_NAMES = { mm: 'Meditation Mondays' };
function weeklyTitle(key) {
  const m = /^([a-z]+)-(\d{4})-(\d{2})$/.exec(String(key || '').toLowerCase());
  if (!m || !WEEKLY_NAMES[m[1]]) return '';
  return `${WEEKLY_NAMES[m[1]]}: ${new Date(Date.UTC(+m[2], +m[3] - 1, 15)).toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' })} ${m[2]}`;
}
// Programs and their parts: a program says which program it is a part of (empty = on its own). Only the link on its Course Library entry changes.
async function savePartOf({ series, parent = '' }, who) {
  const key = String(series || '').trim();
  if (!key) return fail('Which program?');
  const offerings = await listOfferings();
  const problem = partProblem({ child: key, parent, offerings });
  if (problem) return fail(problem, 409);
  const have = await entryFor(key);
  const o = have || (await ensureEntry({ series: key, title: weeklyTitle(key) || key }, who)).offering;
  const up = String(parent || '').trim().toLowerCase();
  const name = up ? (offerings.find(x => String(x.series || x.offering_id).toLowerCase() === up)?.title || up) : '';
  await saveOffering({ ...o, part_of: up, history: [{ at: new Date().toISOString(), who, what: up ? `Made a part of ${name} in Program Design` : 'Taken out of its program in Program Design' }, ...(o.history || [])].slice(0, 30) });
  return NextResponse.json({ ok: true });
}
// A program with no sessions of its own, that only holds parts (Meditation Pass, Wisdom School)
async function makeContainer({ name, parent = '' }, who) {
  const title = String(name || '').trim().slice(0, 120);
  if (!title) return fail('Give the program a name.');
  const offerings = await listOfferings(), up = String(parent || '').trim().toLowerCase();
  const taken = k => offerings.some(o => String(o.series || o.offering_id).toLowerCase() === k);
  // A part's name only has to be new inside its program: "Monthly Lectures" can be a part of Wisdom School 2026 and of 2027
  let slug = containerSlug(title);
  if (!slug) return fail('Use letters or numbers in the name.');
  if (taken(slug) && up) slug = containerSlug(`${up} ${title}`);
  if (taken(slug)) return fail('There is already a program with that name.', 409);
  const problem = partProblem({ child: slug, parent: up, offerings });
  if (problem) return fail(problem, 409);
  const { offering } = await ensureEntry({ series: slug, title }, who);
  await saveOffering({ ...offering, container: true, ...(up ? { part_of: up, history: [{ at: new Date().toISOString(), who, what: `Made a part of ${offerings.find(x => String(x.series || x.offering_id).toLowerCase() === up)?.title || up} in Program Design` }, ...(offering.history || [])].slice(0, 30) } : {}) });
  return NextResponse.json({ ok: true, series: slug });
}

// A program made of parts promotes as a whole on its own launch date (each part has its own too, in its own Promotion step). Kept on the entry; the sheet is not touched.
// Program Details › Tiers: what each way of joining holds (a record; prices and Circle access are set elsewhere). Ops only.
async function saveTiers({ series, tiers, before = '' }, who) {
  const key = String(series || '').trim();
  const o = key ? await entryFor(key) : null;
  if (!o) return fail('That program isn’t here.', 404);
  if (o.updated_at && before && o.updated_at !== before) return fail('Someone else changed this program a moment ago. Reload to see their changes, then try again.', 409);
  if (!Array.isArray(tiers) || tiers.length > 6) return fail('Up to six tiers.');
  const clean = (v, n) => String(v ?? '').replace(/[ \t]+/g, ' ').trim().slice(0, n);
  const out = tiers.map(t => ({ name: clean(t?.name, 80), price: clean(t?.price, 40), includes: clean(t?.includes, 600) })).filter(t => t.name || t.price || t.includes);
  if (out.some(t => !t.name)) return fail('Give each tier a name.');
  const saved = await saveOffering({ ...o, tiers: out, history: [{ at: new Date().toISOString(), who, what: 'Changed the tiers in Program Design' }, ...(o.history || [])].slice(0, 50) });
  return NextResponse.json({ ok: true, updated_at: saved.updated_at, tiers: out });
}

// Program Design › Mood board and Copy: made in house, or asked of the teacher in their onboarding (lib/ops/onboarding.js MADE). Ops only.
async function saveMadeBy({ series, part, by, before = '' }, who) {
  const key = String(series || '').trim();
  if (!['mood', 'copy'].includes(part) || !['house', 'teacher'].includes(by)) return fail('In house, or by the teacher?');
  const o = key ? await entryFor(key) : null;
  if (!o) return fail('That program isn’t here.', 404);
  if (o.updated_at && before && o.updated_at !== before) return fail('Someone else changed this program a moment ago. Reload to see their changes, then try again.', 409);
  const saved = await saveOffering({ ...o, made_by: { ...(o.made_by || {}), [part]: by }, history: [{ at: new Date().toISOString(), who, what: `${part === 'mood' ? 'Mood board' : 'Copy'}: ${by === 'house' ? 'made in house' : 'asked of the teacher'}` }, ...(o.history || [])].slice(0, 50) });
  return NextResponse.json({ ok: true, updated_at: saved.updated_at });
}

// Program Design › Teachers: each curriculum row's (and module's) 1st, 2nd and 3rd choice of teacher, on the program's entry in Ops only
async function savePicks({ series, picks, before = '' }, who) {
  const key = String(series || '').trim();
  const o = key ? await entryFor(key) : null;
  if (!o) return fail('That program isn’t here.', 404);
  if (o.updated_at && before && o.updated_at !== before) return fail('Someone else changed this program a moment ago. Reload to see their changes, then try again.', 409);
  const { curriculumOf } = await import('@/lib/ops/curriculum'), { picksChanges } = await import('@/lib/ops/addressbook');
  const k = picksChanges(picks, curriculumOf(o));
  if (k.error) return fail(k.error);
  const saved = await saveOffering({ ...o, picks: k.picks, history: [{ at: new Date().toISOString(), who, what: 'Chose teachers in Program Design' }, ...(o.history || [])].slice(0, 50) });
  // Anyone new goes into the address book (Teacher Contacts), so they can be chosen again by name
  await (await import('@/lib/ops/teachercontacts')).rememberNew(k.picks, who).catch(e => console.error('Remembering new teachers failed', e.message));
  // The invitation drafts in Teacher Outreach: the first choice ready to edit and send, the others held back (nothing is sent here)
  let d = null;
  try { d = await (await import('@/lib/ops/invitedrafts')).syncDrafts(o.series || key, { ...o, picks: k.picks }, who); }
  catch (e) { console.error('Making the invitation drafts failed', e.message); return NextResponse.json({ ok: true, updated_at: saved.updated_at, picks: k.picks, message: 'Saved, but the drafts in Teacher Outreach couldn’t be made just now. Save again in a minute.' }); }
  const bits = [d.ready && `${d.ready} draft${d.ready === 1 ? '' : 's'} ready to send`, d.held && `${d.held} held back`].filter(Boolean).join(' and ');
  const message = `Saved.${bits ? ` In Teacher Outreach: ${bits}.` : ''}${d.cancelled ? ` ${d.cancelled} unsent draft${d.cancelled === 1 ? '' : 's'} for changed choices taken away.` : ''}${d.skipped.length ? ` No draft for ${d.skipped.join(', ')}: add their email.` : ''}`;
  return NextResponse.json({ ok: true, updated_at: saved.updated_at, picks: k.picks, message });
}

// Delete a program that holds nothing: no sessions on the schedule, no events attached, nothing in its Curriculum. Only its Ops entry goes.
async function deleteProgram({ series }, who) {
  const key = String(series || '').trim();
  const o = key ? await entryFor(key) : null;
  if (!o) return fail('That program isn’t here.', 404);
  if (!o.container) return fail('Only a program with no sessions of its own can be deleted here.', 409);
  if (Array.isArray(o.curriculum) && o.curriculum.length) return fail('Its Curriculum still has rows. Remove them first.', 409);
  const k = key.toLowerCase();
  if ((await listMoments()).some(m => String(m.program || '').toLowerCase() === k)) return fail('It still has events. Take them out of its Curriculum first.', 409);
  if ((await loadCalendar({ fresh: true })).some(e => String(e.series || '').toLowerCase() === k)) return fail('It has sessions on the schedule.', 409);
  await deleteOffering(o.offering_id);
  console.log('Program deleted', o.offering_id, 'by', who);
  return NextResponse.json({ ok: true });
}

async function saveContainerLaunch({ series, start_date, launch_newsletter = '', launch_ads = '', before = '' }, who) {
  // A program with no sessions of its own: its start date, and the launch dates worked out from it (lib/ops/launchdates.js). Ops only.
  const key = String(series || '').trim();
  if (!key) return fail('Which program?');
  const o = await entryFor(key);
  if (!o?.container) return fail('A program with sessions sets its launch date in its own Promotion step.', 409);
  if (before !== undefined && o.updated_at && before && o.updated_at !== before) return fail('Someone else changed this a moment ago. Reload to see their changes, then try again.', 409);
  const { datesChanges } = await import('@/lib/ops/launchdates');
  const x = datesChanges({ start_date: start_date ?? o.start_date, launch_newsletter, launch_ads });
  if (x.error) return fail(x.error);
  const what = x.start_date ? `Set the start date to ${x.start_date} (ads and emails from ${x.launch_date})` : 'Cleared the start date';
  const saved = await saveOffering({ ...o, ...x, history: [{ at: new Date().toISOString(), who, what: `${what} in Program Design` }, ...(o.history || [])].slice(0, 50) });
  return NextResponse.json({ ok: true, updated_at: saved.updated_at });
}

// Step 4: the mood board's tiles, kept on the program's Course Library entry (nothing is posted or sent from here)
async function saveMood({ series, changes = {}, before = '' }, who) {
  const key = String(series || '').trim();
  if (!key) return fail('Which program?');
  const c = moodChanges(changes);
  if (c.error) return fail(c.error);
  const have = await entryFor(key);
  const o = have || (await ensureEntry({ series: key, title: key }, who)).offering;
  if (have && before && have.updated_at && have.updated_at !== before) return fail('Someone else changed this a moment ago. Reload to see their changes, then try again.', 409);
  const saved = await saveOffering({ ...o, ...c, history: [{ at: new Date().toISOString(), who, what: 'Changed the mood board in Program Design' }, ...(o.history || [])].slice(0, 30) });
  return NextResponse.json({ ok: true, updated_at: saved.updated_at });
}

// Step 5: the positioning, voice and written pieces, kept on the program's Course Library entry (nothing is posted or sent from here)
async function saveWords({ series, changes = {}, before = '' }, who) {
  const key = String(series || '').trim();
  if (!key) return fail('Which program?');
  const c = wordsChanges(changes);
  const have = await entryFor(key);
  const o = have || (await ensureEntry({ series: key, title: key }, who)).offering;
  if (have && before && have.updated_at && have.updated_at !== before) return fail('Someone else changed this a moment ago. Reload to see their changes, then try again.', 409);
  const saved = await saveOffering({ ...o, ...c, history: [{ at: new Date().toISOString(), who, what: 'Changed the words in Program Design' }, ...(o.history || [])].slice(0, 30) });
  return NextResponse.json({ ok: true, updated_at: saved.updated_at });
}

// Step 3: the due dates of a program's teacher onboarding steps, kept on its Course Library entry (nothing is sent from here)
async function saveOnboarding({ series, due, before = '' }, who) {
  const key = String(series || '').trim();
  if (!key) return fail('Which program?');
  const c = onboardChanges(due);
  if (c.error) return fail(c.error);
  const have = await entryFor(key);
  const o = have || (await ensureEntry({ series: key, title: key }, who)).offering;
  if (have && before && have.updated_at && have.updated_at !== before) return fail('Someone else changed this a moment ago. Reload to see their changes, then try again.', 409);
  const merged = { ...(o.onboard_due || {}), ...c.due };
  for (const k of Object.keys(merged)) if (!merged[k]) delete merged[k];
  const saved = await saveOffering({ ...o, onboard_due: merged, history: [{ at: new Date().toISOString(), who, what: 'Changed a teacher onboarding date in Program Design' }, ...(o.history || [])].slice(0, 30) });
  return NextResponse.json({ ok: true, updated_at: saved.updated_at });
}

async function savePlan({ series, launch_date, window, before = {}, confirm = false }, who) {
  if (!series) return fail('Which program?');
  const sessions = await sessionsOf(series);
  if (!sessions.length) return fail('No sessions with that series on the Schedule', 404);
  const det = Object.fromEntries((await readRows('details')).map(r => [r.id, r.fields]));
  const now = { launch_date: String(det[sessions[0].id]?.['Launch Date'] || '').trim(), window: String(det[sessions[0].id]?.['Plan Window'] || '').trim() };
  const start = sessions[0].date, was = now.launch_date || defaultLaunch(start);
  if ('launch_date' in before && String(before.launch_date ?? '') !== now.launch_date) return fail('Someone else changed the plan since you opened it. Reload and try again.', 409);
  const launch = launch_date || was, win = window === '' || window == null ? '' : Number(window);
  if (!DATE.test(launch) || isNaN(Date.parse(launch))) return fail('Pick the day promotion starts');
  if (launch > start) return fail('Promotion starts on or before the first session');
  if (win !== '' && !WINDOWS.includes(win)) return fail('Planning window: 1, 3, 6 or 12 months');
  const shift = daysBetween(was, launch);
  const ids = sessions.map(s => s.id);
  const mine = (await launchRows()).filter(l => ids.includes(String(l.event_id || '').toUpperCase()) && !/^done$/i.test(l.status || ''));
  let near = [], moved = 0;
  if (shift) {
    for (const l of mine) { const p = await shiftLaunch(l, shift, { apply: false, who }); near.push(...p.near); }
    if (near.length && !confirm) return NextResponse.json({ needsConfirm: true, near, message: `${near.length} task${near.length === 1 ? ' would be' : 's would be'} less than 3 days away after this move. Check them, then confirm.` });
  }
  // Tasks first, then the sheet: a failure half-way leaves the Launch date as it was, and trying again gives the same answer
  if (shift) for (const l of mine) moved += (await shiftLaunch(l, shift, { apply: true, who })).moved.length;
  await ensureProgramCols();
  const changes = { 'Start Date': start, 'Launch Date': launch, 'Plan Window': win ? String(win) : '' };
  const written = await updateRows('details', ids.map(id => ({ id, changes })), { who, create: true });
  return done(written, { message: `Saved.${shift ? ` ${moved} open task${moved === 1 ? '' : 's'} moved ${Math.abs(shift)} day${Math.abs(shift) === 1 ? '' : 's'} ${shift > 0 ? 'later' : 'earlier'}.` : ''}` });
}

async function saveModules({ series, ids: idList, name = '', modules = [], before = {} }, who, teacher = null) {
  const ids = idsOf(Array.isArray(idList) ? idList.join(',') : idList);
  if (!series && !ids) return fail('Which program?');
  let sessions = await sessionsOf(series, ids);
  if (teacher) {
    const programName = guessName(sessions);
    sessions = sessions.filter(s => teaches(teacher, s));
    name = programName; // teachers don't rename the program
    modules = modules.map(m => ({ id: m.id, module: m.module, summary: m.summary })); // nor change who teaches or hosts
  }
  const byId = Object.fromEntries(sessions.map(s => [s.id, s]));
  const program = String(name || '').trim() || guessName(sessions);
  if (!program) return fail('Give the program a name first');
  const errors = {}, sched = [], det = [], missing = new Set();
  let people = false; // a teacher or course host changed
  let find = null; // the name → email book, read once and only if a teacher changes
  for (const m of modules) {
    const s = byId[m.id];
    if (!ID.test(String(m.id)) || !s) { errors[m.id] = 'Not a session of this program'; continue; }
    const mod = String(m.module ?? '').trim(), sum = check(field('Summary'), m.summary);
    if (mod.length > 120) { errors[m.id] = 'Module title: keep it under 120 characters'; continue; }
    if (sum.error) { errors[m.id] = sum.error; continue; }
    const b = before[m.id] || {};
    const changes = {}, was = {};
    if (mod !== s.values['Module Title'].trim() || !s.values['Program Name']) {
      Object.assign(changes, { 'Module Title': mod, 'Public Title': publicTitle(program, mod) });
      if (!s.values['Program Name']) changes['Program Name'] = program;
      if ('module' in b) was['Module Title'] = b.module;
    }
    if (sum.value !== s.values.Summary.trim()) { changes.Summary = sum.value; if ('summary' in b) was.Summary = b.summary; }
    if (Object.keys(changes).length) det.push({ id: m.id, changes, before: was });
    const t = m.teachers !== undefined ? check(field('Teachers & Hosts'), m.teachers) : null;
    const h = m.host !== undefined ? check(field('Course Host'), m.host) : null;
    if (t?.error || h?.error) { errors[m.id] = t?.error || `Course host: ${h.error}`; continue; }
    const newTeachers = t && t.value !== s.values['Teachers & Hosts'].trim(), newHost = h && h.value !== s.values['Course Host'].trim();
    const detOf = () => det.find(x => x.id === m.id) || (det.push({ id: m.id, changes: {}, before: {} }), det.at(-1));
    if (newTeachers) sched.push({ id: m.id, changes: { 'Teachers & Hosts': t.value }, before: 'teachers' in b ? { 'Teachers & Hosts': b.teachers } : {} });
    // This session's own course host (different from the rest of the program)
    if (newHost) { const d = detOf(); d.changes['Course Host'] = h.value; if ('host' in b) d.before['Course Host'] = b.host; }
    if (newTeachers || newHost) {
      // The reminder emails follow the teachers and the course host, so only they get this session's reminders
      find ||= await emailBook();
      const r = emailsFor(find, newTeachers ? t.value : s.values['Teachers & Hosts'], newHost ? h.value : s.values['Course Host']);
      r.missing.forEach(x => missing.add(x));
      if (r.emails !== s.values['Teacher/Host Emails'].trim()) detOf().changes['Teacher/Host Emails'] = r.emails;
      people = true;
    }
  }
  if (Object.keys(errors).length) return fail('Some sessions need fixing', 400, { errors });
  if (det.length) await ensureProgramCols();
  const written = [...(det.length ? await updateRows('details', det, { who, create: true }) : []), ...(sched.length ? await updateRows('schedule', sched, { who }) : [])];
  const circle = written.length ? await followCircle(sessions.filter(s => [...det, ...sched].some(x => x.id === s.id))) : '';
  if (teacher && det.length) await markEdited(det.map(x => x.id), teacher);
  return done(written, { message: written.length ? `Saved. The website and the Sādhana School page update within a minute.${people ? ' Reminder emails now go to the session’s teachers and course host.' : ''}${missingNote([...missing])}${circle}` : 'Nothing to save.' });
}

async function saveShared({ series, changes = {}, before = {} }, who) {
  if (!series) return fail('Which program?');
  const sessions = await sessionsOf(series);
  if (!sessions.length) return fail('No sessions with that series on the Schedule', 404);
  const clean = {}, errors = {};
  for (const [k, raw] of Object.entries(changes)) {
    if (!SHARED.includes(k)) { errors[k] = 'Not a program-wide field'; continue; }
    if (k === 'Program Name') { const v = String(raw || '').trim(); if (!v || v.length > 100) errors[k] = 'A title up to 100 characters'; else clean[k] = v; continue; }
    if (k === 'Parent Program') { const v = String(raw || '').trim(); if (v.length > 60) errors[k] = 'Up to 60 characters'; else clean[k] = v; continue; }
    const r = check(field(k), raw);
    if (r.error) errors[k] = r.error; else clean[k] = r.value;
  }
  if (Object.keys(errors).length) return fail('Some fields need fixing', 400, { errors });
  // Conflict check: what the editor showed as shared must still be what every session has
  const now = sharedOf(sessions);
  const moved = Object.keys(clean).filter(k => k in before && String(before[k] ?? '').trim() !== now[k]);
  if (moved.length) return fail(`Someone else changed ${moved.join(', ')} since you opened it. Reload and try again.`, 409);
  const sched = [], det = [];
  const follow = ('Teachers & Hosts' in clean || 'Course Host' in clean) && !('Teacher/Host Emails' in clean);
  const find = follow ? await emailBook() : null, missing = new Set();
  for (const s of sessions) {
    const sc = {}, dc = {};
    for (const [k, v] of Object.entries(clean)) (tableOf(k) === 'schedule' ? sc : dc)[k] = v;
    // New teachers (or host) for every session and no emails typed: the reminder emails follow them
    if (follow) {
      const r = emailsFor(find, clean['Teachers & Hosts'] ?? s.values['Teachers & Hosts'], clean['Course Host'] ?? s.values['Course Host']);
      r.missing.forEach(x => missing.add(x));
      if (r.emails !== s.values['Teacher/Host Emails'].trim()) dc['Teacher/Host Emails'] = r.emails;
    }
    // A new program name renames every session's public title
    if ('Program Name' in clean) dc['Public Title'] = publicTitle(clean['Program Name'], s.values['Module Title']);
    // What it falls under also becomes the website's label, unless a different label was typed by hand
    if ('Parent Program' in clean && !('Host Label' in clean)) {
      const label = hostLabelOf(clean['Parent Program']), cur = String(s.values['Host Label'] || '').trim(), was = String(s.values['Parent Program'] || '').trim();
      if (label && (!cur || cur === was || cur === hostLabelOf(was)) && cur !== label) dc['Host Label'] = label;
    }
    if (Object.keys(sc).length) sched.push({ id: s.id, changes: sc });
    if (Object.keys(dc).length) det.push({ id: s.id, changes: dc });
  }
  if ('Program Name' in clean || 'Parent Program' in clean) await ensureProgramCols();
  const written = [...(sched.length ? await updateRows('schedule', sched, { who }) : []), ...(det.length ? await updateRows('details', det, { who, create: true }) : [])];
  const circle = written.length && ('Program Name' in clean || 'Time' in clean) ? await followCircle(sessions) : '';
  return done(written, { message: written.length ? `Saved for all ${sessions.length} sessions.${follow ? ' Reminder emails now follow the teachers.' : ''}${missingNote([...missing])}${circle}` : 'Nothing to save.' });
}

async function addSession({ series, date = '' }, who) {
  if (!series) return fail('Which program?');
  const sessions = await sessionsOf(series);
  if (!sessions.length) return fail('No sessions with that series on the Schedule', 404);
  const when = date || nextDate(sessions.map(s => s.date));
  if (!DATE.test(when) || isNaN(Date.parse(when))) return fail('Pick a date');
  if (sessions.some(s => s.date === when)) return fail('There is already a session on that date');
  const last = sessions.at(-1), name = guessName(sessions), shared = sharedOf(sessions);
  // A series where every session has its own Zoom meeting (the Saturday Open Sessions): the new one does too
  const cal0 = await loadCalendar({ fresh: true }).catch(() => []);
  const own = cal0.filter(e => e.series === series && !/cancel/i.test(e.status || ''));
  const ownMeetings = own.length > 0 && own.every(e => zoomMode(e.zoom) === 'one-off');
  const [id] = await nextIds('schedule', 1);
  await ensureProgramCols();
  const written = [
    ...(await updateRows('schedule', [{ id, changes: { Date: when, Track: last.track, Event: sessionName(name, sessions.length + 1),
      'Teachers & Hosts': shared['Teachers & Hosts'], Time: shared.Time, Status: 'Not started' } }], { who, create: true, dates: ['Date'] })),
    ...(await updateRows('details', [{ id, changes: { Series: series, 'Program Name': name, 'Public Title': name, ...(ownMeetings ? { 'Zoom Type': 'one-off' } : {}),
      ...Object.fromEntries(SHARED.filter(k => tableOf(k) === 'details' && k !== 'Program Name' && shared[k]).map(k => [k, shared[k]])) } }], { who, create: true })),
  ];
  let zoomNote = '';
  if (ownMeetings) {
    try {
      const fresh = (await loadCalendar({ fresh: true })).filter(e => e.sched_id === id);
      const r = await eachLinks(fresh, { title: name, today: todayET(), who });
      zoomNote = r.made ? ' It has its own Zoom meeting, link saved.' : r.failed.length ? ` Its Zoom meeting couldn’t be made yet (${zoomTrouble(r.failed[0].error)}); the daily job will try again.` : '';
    } catch (e) { zoomNote = ' Its Zoom meeting will be made by the daily job.'; }
  }
  // Its reminder email, like every other session's (only for programs whose student emails were set up in Program Design)
  let mailNote = '';
  if (await rowOf(series).catch(() => null)) {
    const mail = await setupStudentEmails(series, who).catch(() => ({ failed: true }));
    mailNote = mail.failed || mail.problems?.some(p => p.id === id) ? ' Its reminder email couldn’t be scheduled yet: see Student emails.' : mail.made?.some(m => m.id === id) ? ' Its reminder email is scheduled.' : '';
  }
  return done(written, { id, date: when, message: `Added a session on ${when}.${zoomNote}${mailNote}` });
}

// A template that is a program made of parts: the program (no sessions of its own), then each part from its own dates, attached to it
async function createFromParts({ name, parent, track, start, tpl, website, course_host, launch_date, window, kind = '' }, who) {
  const made = await makeContainer({ name }, who);
  const mj = await made.json();
  if (!made.ok) return NextResponse.json(mj, { status: made.status });
  const slug = mj.series, title = String(name).trim();
  const o = await entryFor(slug);
  if (o) await saveOffering({ ...o, ...tpl.foundation });
  const done = [];
  for (const p of partStarts(tpl, start)) {
    const res = await create({ name: `${title}: ${p.name}`, parent: parent || tpl.parent, track: track || tpl.track, start: p.start, count: p.count, every: p.every, time: p.time, website, course_host, window,
      launch_date: launch_date && p.offset_days === 0 ? launch_date : '', series: seriesSlug(`${title}-${p.name}-${p.start.slice(0, 7)}`), mods: p.modules, kind }, who);
    const j = await res.json();
    if (!res.ok) return fail(`Made ${title}${done.length ? ` and ${done.join(', ')}` : ''}, then stopped at ${p.name}: ${j.error}. Open ${title} to add the rest.`, res.status);
    const r = await savePartOf({ series: j.series, parent: slug }, who);
    if (!r.ok) return fail(`Made ${p.name}, but couldn’t attach it to ${title}. Open it and use “Part of…”.`, 502);
    done.push(p.name);
  }
  return NextResponse.json({ ok: true, series: slug, key: slug, message: `Made ${title} with ${done.length} part${done.length === 1 ? '' : 's'}.` });
}

const unprefix = (t, pre) => { const m = String(t).match(/^(.*?)\s*[:·–-]\s+(.*)$/); return m && String(t).startsWith(String(pre || '')) && pre ? m[2] : t; };
// "Save as a template": the program's shape (or, for a program made of parts, each part's), without dates, teachers or links
async function templateSave({ series, name, note = '', replace = false }, who) {
  const key = String(series || '').trim();
  const entry = await entryFor(key);
  if (!key || !entry) return fail('Which program?');
  const offs = await listOfferings();
  const kids = offs.filter(o => String(o.part_of || '').toLowerCase() === key.toLowerCase() && o.series);
  const real = ss => ss.filter(x => !x.umbrella);
  let t;
  if (entry.container || kids.length) {
    const parts = [];
    for (const k of kids) { const ss = real(await sessionsOf(k.series)); if (ss.length) parts.push({ title: unprefix(k.title || k.series, entry.title), sessions: ss }); }
    parts.sort((a, b) => a.sessions[0].date.localeCompare(b.sessions[0].date));
    if (!parts.length) return fail('This program has no parts with sessions to copy yet.');
    t = templateFrom({ name, note, track: parts[0].sessions[0].track, entry, parts });
  } else {
    const ss = real(await sessionsOf(key));
    if (!ss.length) return fail('This program has no sessions to copy yet.');
    t = templateFrom({ name, note, track: ss[0].track, parent: sharedOf(ss)['Parent Program'], sessions: ss, entry });
  }
  if (t.error) return fail(t.error);
  if (!replace && (await listTemplates()).some(x => x.id === t.id)) return fail('There is already a template with that name.', 409);
  await saveTemplate(t);
  return NextResponse.json({ ok: true, id: t.id, message: `Saved as the template “${t.name}”. It is in “Start from” when you design a new program.` });
}

// Tidy up: an event that belongs to a program (Enrollment opens, a launch day) is attached to it on purpose. Only a note in the dashboard's own
// database changes; the event, its date, teachers, emails and Circle event stay as they are.
async function attachEvent({ sid, program, kind, new_program = '', new_kind = '' }, who) {
  const key = String(sid || '').trim();
  const cal = await loadCalendar({ fresh: true });
  const e = key ? cal.find(x => x.sched_id === key && !/cancel/i.test(x.status || '')) : null;
  if (!e) return fail('That event isn’t on the Calendar.');
  if (e.series) return fail('This is already a session of a program.', 409);
  // A type that isn't in the list yet is added to it (and kept for next time); the same goes for a program that isn't there yet (a program with
  // no sessions of its own, which parts and events can then belong to)
  const label = String(new_kind || '').trim().slice(0, 40);
  let custom = await listMomentKinds(), k = kind;
  if (label) { k = kindIdFor(label); if (!custom.some(x => x[0] === k)) { await saveMomentKind(k, label, who); custom = [...custom, [k, label]]; } }
  let prog = String(program || '').trim();
  const name = String(new_program || '').trim();
  if (name) {
    const made = await makeContainer({ name }, who);
    const mj = await made.json();
    if (!made.ok) return NextResponse.json(mj, { status: made.status });
    prog = mj.series;
  }
  const programs = [...(await listOfferings()).filter(o => o.series).map(o => ({ series: o.series })), ...cal.filter(x => x.series).map(x => ({ series: x.series }))];
  const problem = momentProblem({ program: prog, kind: k, programs, isSession: false, custom });
  if (problem) return fail(problem, 409);
  await saveMoment({ sid: key, program: prog, kind: k, label: kindLabel(k, custom), who, title: e.title || '' });
  return NextResponse.json({ ok: true });
}
