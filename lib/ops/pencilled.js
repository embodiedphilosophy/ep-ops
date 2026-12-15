// Pencilled programs (Teachers & Programs, phase 3). A teacher-led program that waits on one teacher's yes is held here, not on the Master
// Schedule: the website, reminders, tasks and Zoom read every non-cancelled Schedule row, so "dates held, nothing public" means no
// Schedule rows until the yes. One row per program on the dashboard-owned "Pencilled Programs" tab (written through store.js, Change Log).
//
// The yes sets the program up by itself (setupPencilled): the teacher is attached, the sessions are made with Zoom links, the Kit
// "Enrolled · <program>" tag is named, a draft Circle space, a draft landing page; onboarding is sent in phase 4. Every step is
// idempotent: its result is kept on the row's log, a step that is done is never run again, and the sessions are made once (the row
// remembers its series), so a second yes or a retry after a failure creates nothing new.
import { readPlain, addPlain, updatePlain, createTab, ensureColumns, updateRows, readRows, nextIds, TABLES } from './store';
import { loadCalendar } from '../calendar';
import { todayET } from '../events';
import { sessionDates, seriesSlug, sessionName, publicTitle, hostLabelOf, PROGRAM_COLS, CADENCES } from './programs';

export const TAB = 'Pencilled Programs';
export const COLS = ['id', 'created_at', 'created_by', 'name', 'kind', 'parent', 'track', 'start', 'count', 'every', 'time', 'notes', 'status',
  'teacher_name', 'teacher_email', 'series', 'setup_at', 'log_json'];
// status: pencilled (waiting on a yes) · set_up (the yes came and the program exists) · dropped
export const KINDS = ['Course (taught by a guest teacher)', 'Workshop', 'Guest lecture', 'Other teacher-led program'];
export const STEPS = [
  ['teacher', 'Teacher attached'], ['sessions', 'Sessions made'], ['zoom', 'Zoom links'], ['kit', 'Kit “Enrolled” tag'], ['emails', 'Welcome and reminder emails'],
  ['circle', 'Circle space (draft, no member notices)'], ['landing', 'Landing page draft'], ['onboarding', 'Onboarding and agreement'],
];
const parse = (s, d) => { try { return JSON.parse(s || '') ?? d; } catch { return d; } };
const DATE = /^\d{4}-\d{2}-\d{2}$/;

async function ensureTab() {
  try { await readPlain(TAB, { light: false }); } catch { await createTab(TAB, COLS); return; }
  await ensureColumns(TAB, COLS);
}
const shape = r => ({ ...r.values, row: r.row, count: Number(r.values.count) || 0, log: parse(r.values.log_json, {}) });
export async function pencilledRows({ fresh = false } = {}) {
  try { return (await readPlain(TAB, { light: !fresh })).rows.map(shape).filter(r => r.id); } catch { return []; }
}
export const pencilledHref = id => `/ops/programs/${encodeURIComponent(id)}`;
export const isPencilId = id => /^PP\d{3,}$/.test(String(id || ''));

// Hold a program: its title, when, and what it sits under. Nothing public, no landing page, Kit tag, Circle space or emails.
export async function pencil(f, who) {
  const name = String(f.name || '').trim(), track = String(f.track || '').toUpperCase(), n = Number(f.count) || 1;
  if (!name || name.length > 100) throw new Error('Give the program a working title (up to 100 characters)');
  if (!DATE.test(String(f.start)) || f.start < todayET()) throw new Error('Pick the date of the first session, from today on');
  if (!Number.isInteger(n) || n < 1 || n > 60) throw new Error('Number of sessions: 1 to 60');
  if (!CADENCES.some(c => c.value === (f.every || 'weekly'))) throw new Error('Pick how often it meets');
  if (!track) throw new Error('Pick a track');
  await ensureTab();
  const rows = await pencilledRows({ fresh: true });
  const dup = rows.find(r => r.status === 'pencilled' && r.name.toLowerCase() === name.toLowerCase() && r.start === f.start);
  if (dup) return dup; // pressing the button twice holds it once
  const id = 'PP' + String(Math.max(0, ...rows.map(r => Number(String(r.id).slice(2)) || 0)) + 1).padStart(3, '0');
  const row = { id, created_at: new Date().toISOString(), created_by: who, name, kind: f.kind || '', parent: String(f.parent || '').trim(), track, start: f.start, count: String(n),
    every: f.every || 'weekly', time: f.time || '', notes: f.notes || '', status: 'pencilled', log_json: '{}' };
  await addPlain(TAB, row, { who });
  return { ...row, count: n, log: {} };
}
export const dropPencilled = async (id, who) => {
  const r = (await pencilledRows({ fresh: true })).find(x => x.id === id);
  if (!r) throw new Error('That pencilled program isn’t there any more');
  if (r.status === 'set_up') throw new Error('This program is already set up; cancel its sessions in Programs instead');
  await updatePlain(TAB, r.row, { status: 'dropped' }, { before: { status: r.status }, who });
};

// The sessions: the same Schedule + Event Details rows "Add a program" makes (Series is the program), teacher attached.
async function makeSessions(p, who) {
  const slug = seriesSlug(`${p.name}-${p.start.slice(0, 7)}`) || seriesSlug(p.id);
  if ((await readRows('details')).some(r => String(r.fields.Series || '').trim() === slug)) throw new Error(`The series name “${slug}” is already used by another program`);
  await ensureColumns(TABLES.details.title, PROGRAM_COLS, { headerRow: TABLES.details.headerRow });
  const dates = sessionDates(p.start, p.count, p.every), ids = await nextIds('schedule', p.count);
  await updateRows('schedule', ids.map((id, i) => ({ id, changes: { Date: dates[i], Track: p.track, Event: sessionName(p.name, i + 1), 'Teachers & Hosts': p.teacher_name, Time: p.time, Status: 'Not started' } })), { who, create: true, dates: ['Date'] });
  await updateRows('details', ids.map(id => ({ id, changes: { Series: slug, 'Program Name': p.name, ...(p.parent ? { 'Parent Program': p.parent } : {}),
    ...(hostLabelOf(p.parent) ? { 'Host Label': hostLabelOf(p.parent) } : {}), 'Public Title': publicTitle(p.name, ''), 'Teacher/Host Emails': p.teacher_email, Website: 'FALSE' } })), { who, create: true });
  return { slug, ids, dates };
}

const kitLive = () => process.env.PROGRAM_SETUP_KIT === 'live';

// The yes. inv: the accepted invitation { name, email }. Returns the program row with its log. Safe to call again.
export async function setupPencilled(id, inv, who = 'Teacher’s yes') {
  await ensureTab();
  let p = (await pencilledRows({ fresh: true })).find(r => r.id === id);
  if (!p) throw new Error('That pencilled program isn’t on the list');
  if (p.status === 'dropped') throw new Error('That program was dropped');
  const log = { ...p.log }, today = todayET();
  const save = async extra => { await updatePlain(TAB, p.row, { log_json: JSON.stringify(log), ...extra }, { who }); p = { ...p, ...extra, log }; };
  const step = async (key, label, fn) => {
    if (['done', 'skipped'].includes(log[key]?.state)) return log[key].state;
    let r;
    try { r = (await fn()) || {}; log[key] = { label, state: r.state || 'done', note: r.note || '', at: new Date().toISOString() }; }
    catch (e) { log[key] = { label, state: /switched off|not set/i.test(e.message) ? 'waiting' : 'failed', note: e.message, at: new Date().toISOString() }; }
    await save();
    return log[key].state;
  };
  // 1 the teacher: remembered on the row, so every later step reads one place
  await step('teacher', 'Teacher attached', async () => {
    const name = String(inv?.name || p.teacher_name || '').trim(), email = String(inv?.email || p.teacher_email || '').trim().toLowerCase();
    if (!name || !email) throw new Error('No teacher on the invitation');
    p = { ...p, teacher_name: name, teacher_email: email }; await save({ teacher_name: name, teacher_email: email });
    return { note: `${name} said yes` };
  });
  if (log.teacher?.state !== 'done') return { ...p, log };
  // 2 the sessions, once: the row keeps the series straight away, so a retry after a later failure never makes a second set
  await step('sessions', 'Sessions made', async () => {
    if (p.series) return { note: `Already made (${p.series})` };
    const made = await makeSessions(p, who);
    await save({ series: made.slug, status: 'set_up', setup_at: new Date().toISOString() });
    try { (await import('./refresh')).refreshSite(); } catch {}
    return { note: `${made.ids.length} session${made.ids.length === 1 ? '' : 's'}, ${made.dates[0]} to ${made.dates.at(-1)}` };
  });
  if (!p.series) return { ...p, log };
  const cal = async () => (await loadCalendar({ fresh: true })).filter(e => e.series === p.series);
  // 3 Zoom: one meeting for each session
  await step('zoom', 'Zoom links', async () => {
    const { eachLinks, zoomTrouble } = await import('./zoomlinks');
    const r = await eachLinks(await cal(), { title: p.name, today, who });
    if (r.failed.length) throw new Error(`Zoom couldn’t make ${r.failed.length} meeting${r.failed.length === 1 ? '' : 's'} yet (${zoomTrouble(r.failed[0].error)}); the daily job tries again`);
    return { note: r.made ? `${r.made} meeting${r.made === 1 ? '' : 's'} made` : 'Nothing to make' };
  });
  // 4 Kit: the tag name goes on every session (the Enrolled column); the tag itself is made in Kit only when PROGRAM_SETUP_KIT=live
  await step('kit', 'Kit “Enrolled” tag', async () => {
    const tag = `Enrolled · ${p.name}`;
    const ids = (await cal()).map(e => e.sched_id).filter(Boolean);
    await updateRows('details', ids.map(sid => ({ id: sid, changes: { 'Enrolled Tag': tag } })), { who, create: true });
    if (!kitLive()) throw new Error(`Kit is switched off for the dashboard: the tag “${tag}” is named on the sessions and will be made when it is switched on (PROGRAM_SETUP_KIT=live)`);
    const t = await (await import('../kit')).ensureTag(tag);
    return { note: t.existed ? `“${tag}” was already in Kit` : `Made “${tag}” in Kit` };
  });
  // 4b the student emails: the welcome email's draft and a reminder an hour before every session (lib/ops/studentemails.js). Done
  // once it ran; what it couldn't do stays on the program (Program Design shows it) and the daily job tries again.
  await step('emails', 'Welcome and reminder emails', async () => {
    const r = await (await import('./studentemails')).setupStudentEmails(p.series, who);
    if (r.error) throw new Error(r.error);
    return { note: r.message || 'Set up' };
  });
  // 5 Circle: a standalone course gets its own hidden spaces and draft lessons; every other program uses the space it already has
  await step('circle', 'Circle space (draft, no member notices)', async () => {
    const { isStandalone, setupCourse, courseRowFor } = await import('./circlecourse');
    const evs = await cal();
    if (!isStandalone(evs)) return { state: 'skipped', note: 'This kind of program uses the Circle space it already has' };
    if (await courseRowFor(evs)) return { note: 'Already has its Circle spaces' };
    const r = await setupCourse(evs.map(e => e.sched_id), who);
    return { note: r.done.join('. ') };
  });
  // 6 the landing page: a draft only (never live), started from what the program knows; the teacher's onboarding answers fill the rest later
  await step('landing', 'Landing page draft', async () => {
    const { starter, saveLanding, landingRows } = await import('./landing');
    const slug = seriesSlug(p.name);
    if ((await landingRows({ fresh: true })).some(r => r.series === p.series)) return { note: 'Already has a page' };
    const sessions = (await cal()).map(e => ({ date: e.date, time: e.time }));
    await saveLanding({ slug, series: p.series, content: starter({ name: p.name, parent: p.parent, sessions, teachers: [{ name: p.teacher_name }] }), status: 'draft' }, { name: who });
    return { note: `Draft at /lp/${slug} (not live)` };
  });
  // 7 onboarding and the agreement: sent from team@ once the inbox exists (phase 4). Until then a person sends it from Teachers › Onboarding.
  await step('onboarding', 'Onboarding and agreement', async () => { throw new Error('Not sent yet: the team inbox is switched off. Send it from Teacher Outreach › Onboarding'); });
  return { ...p, log };
}
// What is left for a person (the rest of the setup checklist). Price and launch plan are only ever set by a human.
export const leftFor = p => [
  ...STEPS.filter(([k]) => ['waiting', 'failed'].includes(p.log?.[k]?.state)).map(([k, label]) => ({ key: k, label, who: 'Ops', note: p.log[k].note })),
  { key: 'price', label: 'Price', who: 'You', note: 'Only you can set this' },
  { key: 'launch', label: 'Launch plan', who: 'You', note: 'Pick a playbook' },
];
