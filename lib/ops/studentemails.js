// Student emails, set up in Program Design (Dec 15 2026). When a program is made (or its sessions change) Ops sets up, on its own:
//   1. the program's Kit "Enrolled" tag (named on every session, made in Kit when PROGRAM_SETUP_KIT=live);
//   2. the welcome email (the auto-responder new students get when they're tagged): drafted from EP's template with the program's
//      own facts filled in, editable in Program Design, and only sent once someone turns it on. On: a one-email Kit sequence, and the
//      15-minute job (/api/ops/auto) adds each newly tagged student to it;
//   3. a reminder for every scheduled session, one hour before it starts, SCHEDULED in Kit (lib/ops/reminders.js › makeHour). A session
//      already covered (a rule's email, one made by hand in Kit, one approved in the pop-up) is left alone.
// Whatever can't be done is kept on the program as a problem with a plain reason, shown at the top of Program Design and on the
// program page, and tried again by the daily job (/api/ops/reminders) until it works. Tab "Program Emails" on EP-Programming-Calendar.
import { readPlain, addPlain, updatePlain, createTab, ensureColumns, updateRows } from './store';
import { loadCalendar } from '../calendar';
import { todayET } from '../events';
import { factsOf, buildWelcomeEmail, FIRST_NAME } from './hourtree';
import { hourStatus, makeHour, ruleRows, hourRuleFor } from './reminders';
import { evId } from './emailkit';

export const TAB = 'Program Emails';
export const COLS = ['series', 'program', 'enrolled_tag', 'tag_id', 'welcome_subject', 'welcome_preview', 'welcome_body', 'welcome_state', 'sequence_id', 'sequence_email_id',
  'welcome_on_at', 'swept_at', 'welcomed', 'problems_json', 'last_run', 'updated_by', 'updated_at'];
// Meditation Mondays' one-hour email is made by the website every Monday; launches have no sessions
const SKIP_TRACKS = new Set(['MM', 'LAUNCH']);
export const kitLive = () => process.env.PROGRAM_SETUP_KIT === 'live';
const parse = (s, d) => { try { return JSON.parse(s || '') ?? d; } catch { return d; } };
const clean = (s, n) => String(s ?? '').replace(/\r/g, '').slice(0, n);

let ready = false;
async function table({ fresh = false } = {}) {
  let t = await readPlain(TAB, { light: !fresh && ready }).catch(() => null);
  if (!t) { await createTab(TAB, COLS); t = await readPlain(TAB); }
  if (!ready) { await ensureColumns(TAB, COLS).catch(() => {}); ready = true; }
  return t.rows;
}
const shape = r => ({ ...r.values, row: r.row, problems: parse(r.values.problems_json, []), welcomed: Number(r.values.welcomed) || 0 });
export async function emailRows({ fresh = false } = {}) { return (await table({ fresh })).map(shape).filter(r => r.series); }
export const rowOf = async (series, o) => (await emailRows(o)).find(r => r.series === series) || null;

// The program's sessions still to come (not cancelled), soonest first. A multi-day row standing for the whole program is left out.
const RANGE = /\([A-Za-z]{3}\s*\d{1,2}\s*[–-]\s*[A-Za-z]{3}\s*\d{1,2}\)/;
const comingOf = (cal, series, today = todayET()) => cal.filter(e => e.series === series && e.date >= today && !/cancel/i.test(e.status || '') && !RANGE.test(e.title || ''))
  .sort((a, b) => a.date.localeCompare(b.date));
const nameOf = evs => String(evs.find(e => e.program_name)?.program_name || evs[0]?.title || '').trim();
export const tagNameFor = name => `Enrolled · ${name}`;

// ---- The welcome email's first draft: EP's template with the program's own facts in it, so what staff edit is the real letter ----
// {first name} stays as it is: Kit fills it in for each student.
const CADENCE = { 7: 'every week', 14: 'every other week', 1: 'every day' };
export function welcomeDraft(evs) {
  const first = evs[0], last = evs.at(-1), name = nameOf(evs), f = factsOf(first, {});
  const gap = evs.length > 1 ? Math.round((Date.parse(`${evs[1].date}T12:00:00Z`) - Date.parse(`${first.date}T12:00:00Z`)) / 864e5) : 0;
  const lf = factsOf(last, {}), when = f.time.startsWith('{') ? f.date : `${f.date} at ${f.time} ET / ${f.uk} UK`;
  const rhythm = evs.length > 1 ? ` We meet ${evs.length} times${CADENCE[gap] ? `, ${CADENCE[gap]}` : ''}, until ${lf.date}.` : '';
  const circle = evs.some(e => /circle/i.test(`${e.zoom || ''} ${e.circle_event || ''}`));
  return {
    subject: `Welcome to ${name}`,
    preview: `Your first session is ${f.date}. Here’s what happens next.`,
    body: [
      'Dear {first name},',
      `Welcome to **${name}**. We’re so glad you’re here.`,
      `Your first session is on **${when}**${f.with}.${rhythm}`,
      `About an hour before each session you’ll get an email with the Zoom link${circle ? ', and everything for the course also lives in its Circle space' : ''}. If you can’t make one live, the recording will be shared after the session.`,
      'If you have any questions at all, just reply to this email and we’ll help.',
    ].join('\n\n'),
  };
}
// The letter as it goes to Kit (and as the preview shows it, with "friend" for the first name)
export function welcomeMail(row, { preview = false } = {}) {
  const body = String(row.welcome_body || '').split('{first name}').join(preview ? 'friend' : FIRST_NAME);
  return { subject: row.welcome_subject, preview_text: row.welcome_preview || '', ...buildWelcomeEmail({ eyebrow: row.program, heading: 'Welcome.', body }) };
}

// ---- Set up (and set up again): safe to call any number of times ----
// → { row, made, problems: [{ id, date, title, why }], message }
// rules: the Reminder Rules rows as read (ruleRows), when the caller has them already
export async function setupStudentEmails(series, who = 'Program Design', { now = Date.now(), cal = null, rules = null } = {}) {
  cal ||= await loadCalendar({ fresh: true });
  const all = cal.filter(e => e.series === series && !/cancel/i.test(e.status || ''));
  if (!all.length) return { error: 'This program has no sessions on the Master Schedule.' };
  if (all.every(e => SKIP_TRACKS.has(String(e.track).toUpperCase()))) return { skipped: true, message: '' };
  const name = nameOf(all), coming = comingOf(cal, series);
  const problems = [];
  let row = await rowOf(series, { fresh: true });

  // 1. The Enrolled tag: the one already named on the sessions, or "Enrolled · <program>"; named on every session that has none
  const named = all.flatMap(e => e.enrolled_tags || []).find(Boolean), tag = row?.enrolled_tag || named || tagNameFor(name);
  const bare = all.filter(e => e.sched_id && !(e.enrolled_tags || []).length);
  if (bare.length) await updateRows('details', bare.map(e => ({ id: e.sched_id, changes: { 'Enrolled Tag': tag } })), { who, create: true }).catch(e => console.error('Enrolled tag not named', e.message));
  let tagId = row?.tag_id || '';
  if (!tagId) {
    if (!kitLive()) problems.push({ id: '', why: `The Kit tag “${tag}” is named on the sessions but isn’t made in Kit yet: the dashboard’s Kit setup is switched off (PROGRAM_SETUP_KIT).` });
    else {
      try { tagId = String((await (await import('../kit')).ensureTag(tag)).id || ''); }
      catch (e) { console.error('Enrolled tag not made', e.message); problems.push({ id: '', why: `Kit wouldn’t make the tag “${tag}” just now.` }); }
    }
  }

  // 2. The welcome email: drafted once (a person's edits are never overwritten)
  const draft = welcomeDraft(coming.length ? coming : all);
  const base = { program: name, enrolled_tag: tag, tag_id: tagId };
  if (!row) {
    await table({ fresh: true });
    await addPlain(TAB, { series, ...base, welcome_subject: draft.subject, welcome_preview: draft.preview, welcome_body: draft.body, welcome_state: 'draft', problems_json: '[]' }, { who });
    row = await rowOf(series, { fresh: true });
  }

  // 3. A reminder an hour before every session to come
  const made = [];
  if (coming.length) {
    rules ||= await ruleRows();
    const { status, kitError } = await hourStatus(coming.map(evId), { fresh: true, now });
    if (kitError) problems.push({ id: '', why: `Kit couldn’t be read, so the reminders weren’t checked (${kitError}).` });
    else for (const ev of coming) {
      const id = evId(ev), st = status[id] || {}, title = String(ev.module_title || '').trim() || ev.title, at = { id, date: ev.date, title };
      if (['scheduled', 'sent', 'past'].includes(st.state)) continue;
      if (st.state === 'draft') { problems.push({ ...at, why: 'Its reminder is in Kit as a draft, not scheduled. Open it in Kit and schedule it, or set it up again here.', kit_url: st.kit_url || '' }); continue; }
      const rule = hourRuleFor(rules, ev);
      const ruleAud = rule ? parse(rule.audience_json, {}) : {};
      const audience = ruleAud.include?.length ? ruleAud : tagId ? { include: [{ type: 'tag', id: Number(tagId), name: tag }], exclude: [] } : null;
      try { made.push({ ...at, ...(await makeHour(ev, { audience, label: rule?.name || `${name} · one hour before`, who, template_json: rule?.template_json || '', now })) }); }
      catch (e) { problems.push({ ...at, why: e.message }); }
    }
  }

  const changes = { ...base, problems_json: JSON.stringify(problems), last_run: new Date(now).toISOString(), updated_by: who, updated_at: new Date().toISOString() };
  await updatePlain(TAB, row.row, changes, { who });
  row = { ...row, ...changes, problems };
  const n = made.length, p = problems.length;
  return { row, made, problems, message: [n ? `${n} reminder email${n === 1 ? '' : 's'} scheduled in Kit, an hour before each session.` : '',
    p ? `${p} thing${p === 1 ? '' : 's'} couldn’t be set up: see Student emails on the program page.` : '',
    row.welcome_state !== 'on' ? 'The welcome email is drafted: read it and turn it on.' : ''].filter(Boolean).join(' ') };
}

// The daily retry: every program set up this way that still has sessions to come
export async function setupAll({ now = Date.now() } = {}) {
  const [rows, cal, rules] = await Promise.all([emailRows({ fresh: true }), loadCalendar({ fresh: true }), ruleRows()]);
  const out = [];
  for (const r of rows) {
    if (!comingOf(cal, r.series).length) continue;
    try { const x = await setupStudentEmails(r.series, 'Daily check', { now, cal, rules }); out.push({ series: r.series, made: x.made?.length || 0, problems: x.problems?.length || 0 }); }
    catch (e) { console.error('Student emails retry failed', r.series, e.message); out.push({ series: r.series, error: e.message }); }
  }
  return out;
}

// ---- The welcome email: edit, preview, turn on ----
export async function saveWelcome(series, { subject, preview, body, before = {} }, who) {
  const row = await rowOf(series, { fresh: true });
  if (!row) throw new Error('Set up this program’s student emails first.');
  const v = { welcome_subject: clean(subject, 200).trim(), welcome_preview: clean(preview, 200).trim(), welcome_body: clean(body, 6000).trim() };
  if (!v.welcome_subject || !v.welcome_body) throw new Error('The welcome email needs a subject and a letter.');
  const was = { welcome_subject: before.subject ?? row.welcome_subject, welcome_preview: before.preview ?? row.welcome_preview, welcome_body: before.body ?? row.welcome_body };
  await updatePlain(TAB, row.row, { ...v, updated_by: who, updated_at: new Date().toISOString() }, { before: was, who });
  const next = { ...row, ...v };
  // Already on: Kit's copy follows
  if (row.welcome_state === 'on' && row.sequence_id && row.sequence_email_id) {
    const m = welcomeMail(next), { updateSequenceEmail } = await import('../kit');
    try { await updateSequenceEmail(row.sequence_id, row.sequence_email_id, { subject: m.subject, preview_text: m.preview_text, content: m.content }); }
    catch (e) { console.error('Welcome email not updated in Kit', e.message); return { row: next, warning: 'Saved here, but Kit wouldn’t take the change just now. Save again in a minute.' }; }
  }
  return { row: next };
}

// On: the one-email sequence in Kit (sent straight away), and from now each newly tagged student is added to it
export async function turnOnWelcome(series, who) {
  const row = await rowOf(series, { fresh: true });
  if (!row) throw new Error('Set up this program’s student emails first.');
  if (row.welcome_state === 'on') return { row };
  if (!kitLive()) throw new Error('The dashboard’s Kit setup is switched off (PROGRAM_SETUP_KIT), so the welcome email can’t go to Kit yet. Your wording is saved.');
  if (!row.tag_id) throw new Error(`The program’s Kit tag “${row.enrolled_tag}” isn’t made yet. Press “Set up again” first.`);
  const kit = await import('../kit'), m = welcomeMail(row);
  let seq = row.sequence_id, email = row.sequence_email_id;
  try {
    if (!seq) seq = String((await kit.createSequence({ name: `Welcome · ${row.program}`, time_zone: 'America/New_York', active: true, repeat: false })).id);
    if (!email) email = String((await kit.createSequenceEmail(seq, { subject: m.subject, preview_text: m.preview_text, content: m.content, delay_value: 0, delay_unit: 'hours', published: true })).id);
  } catch (e) {
    console.error('Welcome sequence not made', e.message);
    if (seq) await updatePlain(TAB, row.row, { sequence_id: seq }, { who }).catch(() => {});
    throw new Error('Kit wouldn’t make the welcome email just now. Try again in a minute.');
  }
  const at = new Date().toISOString(), changes = { sequence_id: seq, sequence_email_id: email, welcome_state: 'on', welcome_on_at: at, swept_at: at, updated_by: who, updated_at: at };
  await updatePlain(TAB, row.row, changes, { before: { welcome_state: row.welcome_state }, who });
  return { row: { ...row, ...changes }, sequence_url: kit.sequenceUrl(seq) };
}

// The 15-minute job: everyone tagged since the last look goes into the welcome sequence (Kit never sends it twice to one person)
export async function sweepWelcome({ dry = false } = {}) {
  if (!kitLive()) return { skipped: 'PROGRAM_SETUP_KIT is off' };
  const rows = (await emailRows()).filter(r => r.welcome_state === 'on' && r.tag_id && r.sequence_id);
  if (!rows.length) return { programs: 0, added: 0 };
  const kit = await import('../kit');
  let added = 0;
  for (const r of rows) {
    const since = Date.parse(r.swept_at || r.welcome_on_at) - 60 * 60000, started = new Date().toISOString(); // an hour of overlap: nobody slips between two runs
    try {
      const subs = await kit.tagSubscribers(r.tag_id);
      const fresh = subs.filter(s => Date.parse(s.tagged_at || s.created_at || 0) >= since && s.email_address);
      if (!dry) for (const s of fresh) await kit.addToSequence(r.sequence_id, s.email_address);
      if (!dry) await updatePlain(TAB, r.row, { swept_at: started, welcomed: String(r.welcomed + fresh.length) }, { who: 'Welcome email' });
      added += fresh.length;
    } catch (e) { console.error('Welcome sweep failed', r.series, e.message); }
  }
  return { programs: rows.length, added, dry };
}

// ---- What Program Design shows at the top: programs still to come whose student emails aren't all set ----
export async function studentEmailIssues() {
  const [rows, cal] = await Promise.all([emailRows(), loadCalendar()]);
  return rows.map(r => ({ r, next: comingOf(cal, r.series)[0] })).filter(x => x.next && (x.r.problems.length || x.r.welcome_state !== 'on'))
    .map(({ r, next }) => ({ series: r.series, program: r.program, first: next.date, problems: r.problems, welcome: r.welcome_state || 'draft', href: `/ops/programs/${encodeURIComponent(`P-${r.series}`)}?tab=student-emails` }))
    .sort((a, b) => b.problems.length - a.problems.length || a.first.localeCompare(b.first));
}
