// Reminder rules (Teachers & Email, phase 3). Each rule says which sessions it covers, when its email goes out relative
// to the session, who gets it and what it says. A daily job (and the "Create now" button) turns every upcoming session into a
// Kit email, recorded in the Email Plan so the calendar and the Emails list show it. Rules start OFF.
//   • Kit stays the sender. The job makes a DRAFT, or schedules it only when the rule's "Schedule automatically" is on.
//   • Teacher reminders and Meditation Mondays are not rules here: see BUILT_IN.
import { readPlain, updatePlain, updateRow, createTab, ensureColumns } from './store';
import { loadCalendar } from '../calendar';
import { todayET } from '../events';
import { minutesOf } from './templates/facts';
import { etToIso, filterOf, audienceText } from './emailrender';
import { createBroadcast } from '../kit';
import { planRows, addPlan, opsHash } from './emailplan';
import { kitHashOf } from './emailsync';
import { evId, kitSnapshot } from './emailkit';
import { buildHourEmail, templateOf, factsOf, TEMPLATE_KEYS, FIRST_NAME } from './hourtree';
import { eventIdsOf, draftUrl } from '../kit';

export const RULE_COLS = ['id', 'name', 'tracks', 'title_match', 'sends', 'audience_json', 'subject', 'body', 'button_label', 'template_json', 'enabled', 'auto_schedule', 'last_run', 'last_result', 'updated_by', 'updated_at'];
const BODY = 'Hello,\n\n{title} is on {day} at {time}.\n\nWe will see you there.';
// Defaults for the rules in the handoff; tracks and words are editable on the page. All off until someone picks an audience and switches them on.
export const SEED = [
  { id: 'R001', name: 'Sādhana School weekly session', tracks: 'SS', title_match: '', sends: '60m' },
  { id: 'R002', name: 'Wisdom School pathway session', tracks: 'WS,WSQ', title_match: '', sends: '60m' },
  { id: 'R003', name: 'Wisdom School Monthly Lecture', tracks: 'WSML', title_match: '', sends: 'd0@08:00,30m' },
  { id: 'R004', name: 'Open Session and Practicum', tracks: '', title_match: 'open session|practicum', sends: 'd-1@09:00,60m' },
  { id: 'R005', name: 'SLBT mentees', tracks: '', title_match: 'slbt', sends: '60m' },
].map(r => ({ ...r, audience_json: JSON.stringify({ include: [], exclude: [] }), subject: 'We begin {soon}: {title}', body: BODY, button_label: 'Join on Zoom', enabled: '', auto_schedule: '' }));
// Things people ask about that are deliberately not rules here
export const BUILT_IN = [
  { key: 'mm', name: 'Meditation Mondays: “We begin in one hour”', how: 'Made automatically each Monday morning by the website and scheduled in Kit for one hour before the session, to Meditation Pass, Wisdom School and Wisdom School Plus members, with the Zoom link, the Circle link and the replays link. No session that Monday (cancelled or a holiday) means no email. Once it is made it is in Kit, where you can change that week’s email. The wording for every week is set in the website. Ops flags a hand-made “today at 12pm ET” email as a duplicate.' },
  { key: 'teachers', name: 'Teacher reminders: a week before, the day before, the day of', how: 'The daily job sends these to every teacher and course host named on that session, each at their own address, and to anyone else listed in its Reminder emails. Nobody on other sessions.' },
];

let ready = false;
export async function ruleRows({ light = true } = {}) {
  let t = await readPlain('Reminder Rules', { light: light && ready }).catch(() => null);
  if (!t) { await createTab('Reminder Rules', RULE_COLS, SEED); t = await readPlain('Reminder Rules'); }
  if (!ready) { await ensureColumns('Reminder Rules', RULE_COLS).catch(() => {}); ready = true; }
  return t.rows;
}
const yes = v => String(v).trim().toUpperCase() === 'TRUE';
export const ruleOf = r => ({ ...r.values, _row: r.row, enabled: yes(r.values.enabled), auto_schedule: yes(r.values.auto_schedule) });

// "60m" = 60 minutes before the session. "d0@08:00" = the day of, at 8:00 ET. "d-1@09:00" = the day before, at 9:00 ET.
export function parseSends(text) {
  const out = [], bad = [];
  for (const raw of String(text || '').split(',').map(s => s.trim()).filter(Boolean)) {
    let m;
    if ((m = raw.match(/^(\d{1,4})m$/i)) && +m[1] > 0) out.push({ token: raw, type: 'before', minutes: +m[1] });
    else if ((m = raw.match(/^d(-?\d{1,2})@(\d{1,2}):(\d{2})$/i)) && +m[2] < 24 && +m[3] < 60) out.push({ token: raw, type: 'day', days: +m[1], at: `${m[2].padStart(2, '0')}:${m[3]}` });
    else bad.push(raw);
  }
  return { sends: out, bad };
}
export function sendsText(text) {
  return parseSends(text).sends.map(s => s.type === 'before' ? (s.minutes % 60 === 0 ? `${s.minutes / 60} hour${s.minutes === 60 ? '' : 's'}` : `${s.minutes} minutes`) + ' before'
    : `${s.days === 0 ? 'The day of' : s.days === -1 ? 'The day before' : `${-s.days} days before`}, ${s.at} ET`).join(' · ');
}
const addDays = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const hhmm = mins => `${String(mins / 60 | 0).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
const etDay = iso => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
const etTime = iso => new Date(iso).toLocaleTimeString('en-GB', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

// Does this rule cover this session?
export function covers(rule, ev) {
  const tracks = String(rule.tracks || '').split(',').map(s => s.trim().toUpperCase()).filter(Boolean);
  const re = rule.title_match ? (() => { try { return new RegExp(rule.title_match, 'i'); } catch { return null; } })() : null;
  if (!tracks.length && !re) return false;
  const okTrack = !tracks.length || tracks.includes(String(ev.track).toUpperCase());
  const okTitle = !re || re.test([ev.title, ev.internal_title, ev.program, ev.series].join(' '));
  return okTrack && okTitle;
}
// When each of the rule's emails goes out for one session → [{ token, iso }] (iso is the UTC instant)
export function sendTimes(rule, ev) {
  const start = minutesOf(ev.time); if (start == null) return { error: 'start time' };
  const { sends } = parseSends(rule.sends);
  return { times: sends.map(s => ({ token: s.token, iso: s.type === 'before' ? new Date(Date.parse(etToIso(ev.date, hhmm(start))) - s.minutes * 60000).toISOString() : etToIso(addDays(ev.date, s.days), s.at) })) };
}
const zoomOf = ev => ev.zoom_link || ev.zoom_registration || '';

// What the rules would do for the next `days` days, and (unless dry) do it.
//   → [{ rule, event, key, send_at, state: 'new' | 'made' | 'exists' | 'skip', why? }]
//   For one program's sessions (Programs › Sessions): eventIds limits it to those sessions, onlyToken to the sends it
//   keeps (the one-hour ones), and force makes them even when the rule is switched off (as drafts, never scheduled).
export async function runReminders({ dry = true, days = 14, ruleId = '', now = Date.now(), eventIds = null, onlyToken = null, force = false } = {}) {
  const [rules, cal, plan] = await Promise.all([ruleRows({ light: dry }), loadCalendar(), planRows({ light: dry }).catch(() => [])]);
  const today = todayET(), until = addDays(today, days), have = new Set(plan.map(r => r.values.launch_id).filter(Boolean));
  // Sessions whose one-hour email Program Design made (launch_id "P:E047:60m", lib/ops/studentemails.js): a rule never makes a second
  const designed = new Set(plan.map(r => String(r.values.launch_id || '')).filter(l => l.startsWith('P:')).map(l => l.split(':')[1]));
  const ids = eventIds && new Set(eventIds.map(x => String(x).toUpperCase()));
  const items = [];
  for (const r of rules.map(ruleOf).filter(x => (ruleId ? x.id === ruleId : true))) {
    const events = cal.filter(e => e.date >= today && e.date <= until && !/cancel/i.test(e.status) && covers(r, e) && (!ids || ids.has(evId(e))));
    for (const ev of events) {
      const t = sendTimes(r, ev), id = evId(ev);
      if (t.error) { items.push({ rule: r, event: { id, title: ev.title, date: ev.date }, state: 'skip', why: `The Master Schedule has no ${t.error}.` }); continue; }
      t.times.forEach((st, i) => {
        if (onlyToken && !onlyToken(st.token)) return;
        const key = `${r.id}:${id}:${st.token}`;
        const it = { rule: r, event: { id, title: ev.title, date: ev.date, time: ev.time }, key, send_at: st.iso, token: st.token, _ev: ev };
        if (Date.parse(st.iso) <= now) return; // already past: nothing to show or make
        if (have.has(key) || (isHourToken(st.token) && designed.has(id))) it.state = 'exists';
        else if (!zoomOf(ev)) { it.state = 'skip'; it.why = 'The Master Schedule has no Zoom link for it yet.'; }
        else if (!JSON.parse(r.audience_json || '{}').include?.length) { it.state = 'skip'; it.why = 'The rule has no audience yet.'; }
        else it.state = 'new';
        items.push(it);
      });
    }
  }
  if (dry) return items.map(({ _ev, ...x }) => x);
  const made = [];
  for (const it of items.filter(x => x.state === 'new' && (x.rule.enabled || force))) {
    try {
      const ev = it._ev, r = it.rule, zoom = zoomOf(ev), aud = JSON.parse(r.audience_json || '{}');
      const before = Math.round((Date.parse(startOf(ev)) - Date.parse(it.send_at)) / 60000);
      const mail = buildHourEmail(templateOf(r.template_json, ev), ev, { zoom, minutesBefore: before });
      const subject = mail.subject, blocks = [{ type: 'html', html: mail.content }];
      const fields = { subject, preview_text: mail.preview_text, description: `[${it.event.id}] Reminder · ${r.name} · ${audienceText(aud)} · ${it.token}`,
        email_template_id: HOUR_TEMPLATE(), subscriber_filter: filterOf(aud) };
      const schedule = r.enabled && r.auto_schedule;
      const b = await sendMail(fields, mail, schedule ? it.send_at : null);
      const v = { subject, preview_text: mail.preview_text, blocks_json: JSON.stringify(blocks) };
      await addPlan({ event_id: it.event.id, launch_id: it.key, step: r.name, type: 'Reminder', planned_date: etDay(it.send_at), planned_time_et: etTime(it.send_at), owner: 'Reminder rule', status: schedule ? 'Scheduled' : 'Draft',
        kit_id: String(b.id), subject, preview_text: mail.preview_text, blocks_json: v.blocks_json, audience_json: r.audience_json, kit_hash: kitHashOf({ ...fields, ...b }), synced_ops_hash: opsHash(v), note: `Made by reminder rule ${r.id}` }, 'Reminder rule');
      it.state = 'made'; made.push(it);
    } catch (e) { console.error('Reminder not made', it.key, e.message); it.state = 'skip'; it.why = 'Kit would not take it just now.'; }
  }
  // remember when each rule last ran and what it did (a run for one program's sessions isn't the rule's run)
  if (ids) return items.map(({ _ev, ...x }) => x);
  const when = new Date().toISOString();
  for (const r of rules.map(ruleOf).filter(x => x.enabled && (ruleId ? x.id === ruleId : true))) {
    const mine = items.filter(i => i.rule.id === r.id), n = mine.filter(i => i.state === 'made').length;
    await updatePlain('Reminder Rules', r._row, { last_run: when, last_result: `${n} made, ${mine.filter(i => i.state === 'skip').length} skipped, ${mine.filter(i => i.state === 'exists').length} already there` }, { who: 'Reminder rule' }).catch(() => {});
  }
  return items.map(({ _ev, ...x }) => x);
}

// ---- The one-hour reminder, session by session (Programs › Sessions) ----
// A send counts as "the one-hour reminder" when it goes 45 to 90 minutes before the session.
export const isHourToken = token => parseSends(token).sends.some(s => s.type === 'before' && s.minutes >= 45 && s.minutes <= 90);
const kitState = b => b.published_at ? 'sent' : b.send_at ? 'scheduled' : 'draft';

// → { [eventId]: { state, rule?, send_at?, kit_url?, why? } }
//   state: 'scheduled' | 'sent' | 'draft' (made, not scheduled in Kit) | 'missing' (can be made) | 'blocked' (can't be made yet: why)
//          | 'norule' (no reminder rule sends a one-hour email for this session) | 'past'
// Reads only: the rules, the calendar, the Email Plan and Kit's broadcast list (cached two minutes).
export async function hourStatus(eventIds, { fresh = false, now = Date.now() } = {}) {
  const ids = eventIds.map(x => String(x).toUpperCase());
  const [rules, cal, plan, snap] = await Promise.all([ruleRows(), loadCalendar(), planRows().catch(() => []), kitSnapshot({ fresh })]);
  const byKit = Object.fromEntries((snap.broadcasts || []).map(b => [String(b.id), b]));
  const out = {};
  for (const id of ids) {
    const ev = cal.find(e => evId(e) === id);
    if (!ev) { out[id] = { state: 'blocked', why: 'Not on the Master Schedule.' }; continue; }
    const start = minutesOf(ev.time), startIso = start == null ? null : etToIso(ev.date, hhmm(start));
    // 1. One the rules made (the Email Plan remembers it); Kit says whether it is still a draft, scheduled or sent
    const mine = rules.map(ruleOf).filter(r => covers(r, ev) && parseSends(r.sends).sends.some(x => isHourToken(x.token)));
    const made = plan.map(p => p.values).find(p => String(p.event_id).toUpperCase() === id && /^(R\d+|P):/.test(p.launch_id) && isHourToken(String(p.launch_id).split(':').slice(2).join(':')));
    if (made) {
      const b = byKit[made.kit_id];
      out[id] = { state: b ? kitState(b) : String(made.status).toLowerCase() === 'scheduled' ? 'scheduled' : 'draft', rule: made.step, send_at: b?.send_at || '', kit_url: made.kit_id ? draftUrl(made.kit_id) : '' };
      continue;
    }
    // 2. One made by hand in Kit: it carries the session's [E0xx] and goes out 40 to 90 minutes before the start
    const byHand = startIso && (snap.broadcasts || []).find(b => b.send_at && eventIdsOf(b).includes(id) && (m => m >= 40 && m <= 90)((Date.parse(startIso) - Date.parse(b.send_at)) / 60000));
    if (byHand) { out[id] = { state: kitState(byHand), rule: 'Made in Kit', send_at: byHand.send_at, kit_url: draftUrl(byHand.id) }; continue; }
    if (!mine.length) { out[id] = { state: 'norule' }; continue; }
    const r = mine[0], t = sendTimes(r, ev);
    if (t.error) { out[id] = { state: 'blocked', rule: r.name, why: 'The session has no start time.' }; continue; }
    const st = t.times.find(x => isHourToken(x.token));
    if (Date.parse(st.iso) <= now) { out[id] = { state: 'past', rule: r.name }; continue; }
    if (!zoomOf(ev)) { out[id] = { state: 'blocked', rule: r.name, why: 'No Zoom link for this session yet.' }; continue; }
    if (!JSON.parse(r.audience_json || '{}').include?.length) { out[id] = { state: 'blocked', rule: r.name, why: `The rule “${r.name}” has no audience yet (Settings › Student reminders).` }; continue; }
    out[id] = { state: 'missing', rule: r.name, send_at: st.iso, scheduleable: r.enabled && r.auto_schedule };
  }
  return { status: out, kitError: snap.error || '' };
}

// ---- The one-hour email, approved by a person (Programs › Sessions › Set up, app/ops/programs/HourDialog.js) ----
// The email itself is lib/ops/hourtree.js (EP's hand-made reminder, as Kit editor blocks). hourDraft: what the pop-up starts from:
// the rule's wording (template_json, with {placeholders} still in it), the session's start time and the send time worked out from
// the rule. hourPreview: the email as it will look, for the pop-up. approveHour: saves a changed start time on the session
// (Master Schedule › Time), then makes the email in Kit SCHEDULED at the confirmed send time, whatever the rule's "Schedule
// automatically" says, because a person has read and approved it.
const HOUR_TEMPLATE = () => Number(process.env.HOUR_TEMPLATE_ID || 5602939); // "EP — Welcome / Onboarding (sections + steps)", as the hand-made reminders use
const ruleForHour = (rules, ev) => rules.map(ruleOf).find(r => covers(r, ev) && parseSends(r.sends).sends.some(x => isHourToken(x.token)));
const startOf = ev => { const m = minutesOf(ev.time); return m == null ? '' : etToIso(ev.date, hhmm(m)); };
const cleanTemplate = t => Object.fromEntries(TEMPLATE_KEYS.map(k => [k, String(t?.[k] ?? '').slice(0, k === 'intro' || k === 'checklist' ? 3000 : 400)]));
// Kit's editor blocks first; if Kit refuses them, the same email as HTML
async function sendMail(fields, mail, sendAt) {
  try { return await createBroadcast({ ...fields, content_tree: mail.content_tree, theme: mail.theme, send_at: sendAt }); }
  catch (e) { console.error('Kit refused the reminder blocks, sending HTML:', e.message); return createBroadcast({ ...fields, content: mail.content, send_at: sendAt }); }
}

export async function hourDraft(id, { now = Date.now() } = {}) {
  const [rules, cal, plan] = await Promise.all([ruleRows(), loadCalendar({ fresh: true }), planRows({ light: false }).catch(() => [])]);
  const ev = cal.find(e => evId(e) === String(id).toUpperCase());
  if (!ev) return { error: 'This session isn’t on the Master Schedule.' };
  const r = ruleForHour(rules, ev);
  if (!r) return { error: 'No reminder rule sends a one-hour email for this session. Add one in Settings › Student reminders.' };
  const aud = JSON.parse(r.audience_json || '{}');
  if (!aud.include?.length) return { error: `The rule “${r.name}” has no audience yet (Settings › Student reminders).` };
  const token = parseSends(r.sends).sends.find(x => isHourToken(x.token)).token;
  if (plan.some(p => p.values.launch_id === `${r.id}:${evId(ev)}:${token}`)) return { error: 'This session’s one-hour email is already in Kit.' };
  const start = startOf(ev), before = parseSends(token).sends[0].minutes;
  return {
    id: evId(ev), title: String(ev.module_title || '').trim() || ev.title, date: ev.date, time: ev.time || '', zoom: zoomOf(ev),
    rule: { id: r.id, name: r.name, audience: audienceText(aud) }, token, minutes_before: before, template: templateOf(r.template_json, ev),
    send_at: start ? new Date(Date.parse(start) - before * 60000).toISOString() : '', start_at: start, now,
  };
}

// The email as it will look, for the pop-up's preview (nothing is written)
export async function hourPreview({ id, template, time, send_at }) {
  const cal = await loadCalendar();
  const ev0 = cal.find(e => evId(e) === String(id).toUpperCase());
  if (!ev0) return { error: 'This session isn’t on the Master Schedule.' };
  const ev = { ...ev0, time: String(time || ev0.time || '') }, start = startOf(ev);
  const before = start && Date.parse(send_at || '') ? Math.round((Date.parse(start) - Date.parse(send_at)) / 60000) : 60;
  const mail = buildHourEmail(cleanTemplate(template), ev, { zoom: zoomOf(ev), minutesBefore: before });
  // Kit fills in the first name when it sends; the preview shows the fallback
  const shown = s => String(s).split(FIRST_NAME).join('friend');
  return { subject: shown(mail.subject), preview_text: shown(mail.preview_text), html: shown(mail.content), facts: factsOf(ev, { zoom: zoomOf(ev), minutesBefore: before }) };
}

export async function approveHour({ id, template, time, send_at, save_wording = false }, who, { now = Date.now() } = {}) {
  const d = await hourDraft(id, { now });
  if (d.error) return { error: d.error };
  const [rules, cal] = await Promise.all([ruleRows({ light: false }), loadCalendar({ fresh: true })]);
  let ev = cal.find(e => evId(e) === d.id);
  const r = rules.map(ruleOf).find(x => x.id === d.rule.id);
  const t = String(time || '').trim(), words = cleanTemplate(template);
  if (minutesOf(t) == null) return { error: 'Give the session a start time, like 10am ET.' };
  if (!d.zoom) return { error: 'The session has no Zoom link yet. Add one under Links › Join first.' };
  if (!words.subject.trim() || !words.intro.trim()) return { error: 'The email needs a subject and its opening paragraph.' };
  // Check everything before anything is written
  const timeChanged = t !== String(ev.time || '').trim(), start = startOf({ ...ev, time: t }), sendMs = Date.parse(send_at || '');
  if (!sendMs) return { error: 'Choose when the email goes out.' };
  if (sendMs <= now + 5 * 60000) return { error: 'The send time has to be at least five minutes from now.' };
  if (sendMs >= Date.parse(start)) return { error: 'The email has to go out before the session starts.' };
  // 1. The session's own time, if it changed (or was missing)
  if (timeChanged) {
    await updateRow('schedule', d.id, { Time: t }, { before: { Time: ev.time || '' }, who });
    ev = { ...ev, time: t };
  }
  // 2. The email, scheduled in Kit
  const iso = new Date(sendMs).toISOString(), aud = JSON.parse(r.audience_json || '{}');
  const mail = buildHourEmail(words, ev, { zoom: d.zoom, minutesBefore: Math.round((Date.parse(start) - sendMs) / 60000) });
  const fields = { subject: mail.subject, preview_text: mail.preview_text, description: `[${d.id}] Reminder · ${r.name} · ${audienceText(aud)} · ${d.token}`,
    email_template_id: HOUR_TEMPLATE(), subscriber_filter: filterOf(aud) };
  const b = await sendMail(fields, mail, iso);
  const blocks = [{ type: 'html', html: mail.content }], v = { subject: mail.subject, preview_text: mail.preview_text, blocks_json: JSON.stringify(blocks) };
  await addPlan({ event_id: d.id, launch_id: `${r.id}:${d.id}:${d.token}`, step: r.name, type: 'Reminder', planned_date: etDay(iso), planned_time_et: etTime(iso), owner: who, status: 'Scheduled',
    kit_id: String(b.id), subject: mail.subject, preview_text: mail.preview_text, blocks_json: v.blocks_json, audience_json: r.audience_json, kit_hash: kitHashOf({ ...fields, ...b }), synced_ops_hash: opsHash(v), note: `Approved by ${who}` }, who);
  // 3. Keep the wording for the rule's other sessions too, if asked
  if (save_wording) {
    await updatePlain('Reminder Rules', r._row, { template_json: JSON.stringify(words), subject: words.subject, updated_by: who, updated_at: new Date().toISOString() },
      { before: { template_json: r.template_json || '', subject: r.subject }, who }).catch(() => {});
  }
  return { ok: true, kit_id: b.id, kit_url: draftUrl(b.id), send_at: iso, time_changed: timeChanged };
}

// ---- The one-hour email, made by Program Design (lib/ops/studentemails.js) ----
// For one session, with no person in the loop: the rule's wording when a rule covers the session (else EP's standard reminder),
// SCHEDULED in Kit for an hour before the start, to `audience` ({ include: [{ type: 'tag', id, name }] }). Recorded in the Email Plan
// as "P:<session>:60m", so Programs › Sessions, the rules and the weekly check all see it. Throws a plain sentence when it can't.
export async function makeHour(ev, { audience, label, who = 'Program Design', template_json = '', now = Date.now() }) {
  const id = evId(ev), start = startOf(ev), zoom = zoomOf(ev);
  if (!start) throw new Error('The session has no start time.');
  if (!zoom) throw new Error('The session has no Zoom link yet.');
  if (!audience?.include?.length) throw new Error('Nobody to send it to yet: the program’s Kit tag isn’t made.');
  const sendMs = Date.parse(start) - 60 * 60000;
  if (sendMs <= now + 5 * 60000) throw new Error('It starts within the hour, too late to schedule.');
  const iso = new Date(sendMs).toISOString(), mail = buildHourEmail(templateOf(template_json, ev), ev, { zoom, minutesBefore: 60 });
  const fields = { subject: mail.subject, preview_text: mail.preview_text, description: `[${id}] Reminder · ${label} · ${audienceText(audience)} · 60m`,
    email_template_id: HOUR_TEMPLATE(), subscriber_filter: filterOf(audience) };
  let b;
  try { b = await sendMail(fields, mail, iso); } catch (e) { console.error('Kit refused a Program Design reminder', id, e.message); throw new Error('Kit wouldn’t take the email just now.'); }
  const blocks_json = JSON.stringify([{ type: 'html', html: mail.content }]);
  await addPlan({ event_id: id, launch_id: `P:${id}:60m`, step: label, type: 'Reminder', planned_date: etDay(iso), planned_time_et: etTime(iso), owner: who, status: 'Scheduled',
    kit_id: String(b.id), subject: mail.subject, preview_text: mail.preview_text, blocks_json, audience_json: JSON.stringify(audience),
    kit_hash: kitHashOf({ ...fields, ...b }), synced_ops_hash: opsHash({ subject: mail.subject, preview_text: mail.preview_text, blocks_json }), note: 'Made by Program Design' }, who);
  return { kit_id: b.id, send_at: iso };
}
// The rule that covers a session's one-hour email, if any (its audience and wording win over the program's own tag)
export const hourRuleFor = (rules, ev) => ruleForHour(rules, ev);
