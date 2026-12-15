// Teachers › Faculty planning: a year's teacher coordination and scheduling in one place. A plan holds its overview (what Floss reads first),
// the people to invite in ranked groups, what they offered from their reply page, and who has been placed on which session. Nobody is given a
// date in advance: each invitation (a personal email, sent from the writer's own Gmail) links to a reply page where the teacher chooses a topic
// and ticks every date they could teach (Meditation Mondays: core teachers mark the Mondays they can't make; guests tick the fourth Mondays they
// could lead). Staff then place people, and placing sends the Ops invitation (Faculty Invitations, lib/ops/faculty.js) for that date.
// Four dashboard-owned tabs on EP-Programming-Calendar, written through store.js (conflict check, Change Log):
//   Faculty Plans · Plan People · Plan Offers · Plan Placements
// The rules (groups, nudges, cut-offs, the boards, the suggested rota) are in facultyplanmath.js.
import crypto from 'crypto';
import { readPlain, addPlain, addPlainRows, updatePlain, createTab, ensureColumns, updateRows } from './store';
import { sign, verify } from './auth';
import { sendEmail, layout, button, esc } from './email';
import { sendAs, facultySenders } from './gmail';
import { loadCalendar } from '../calendar';
import { todayET } from '../events';
import { SEED_PLAN, SEED_PEOPLE } from './facultyplanseed';
import { planSessions, standing, datesOf, parseThemes, lectureBoard, suggestRota, guestBoard, groupProgress, pickNext, thisWeek, unpickedThemes } from './facultyplanmath';

const PLANS = 'Faculty Plans', PEOPLE = 'Plan People', OFFERS = 'Plan Offers', PLACED = 'Plan Placements';
const PLAN_COLS = ['id', 'name', 'program', 'year', 'lecture_track', 'mm_track', 'lecture_fee', 'mm_fee', 'lecture_minutes', 'core_until', 'nudge_days', 'cutoff_days',
  'priority_text', 'theme_title', 'theme_text', 'needs', 'how', 'order_note', 'guest_note', 'themes', 'status', 'created_at', 'created_by'];
const PEOPLE_COLS = ['id', 'plan', 'role', 'group', 'rank', 'name', 'email', 'approach', 'fits', 'why', 'check', 'research', 'opening', 'status',
  'sent_at', 'sent_by', 'sent_via', 'sent_from', 'nudged_at', 'replied_at', 'gthread', 'gref', 'note', 'updated_at'];
const OFFER_COLS = ['id', 'plan', 'candidate', 'role', 'topic', 'own_title', 'own_note', 'dates', 'note', 'at'];
const PLACED_COLS = ['id', 'plan', 'session', 'date', 'role', 'candidate', 'name', 'email', 'topic', 'invite', 'status', 'at', 'by'];
// Editable fields, by what they are
const PLAN_TEXT = ['theme_title', 'theme_text', 'needs', 'how', 'order_note', 'guest_note', 'themes', 'priority_text', 'lecture_fee', 'mm_fee', 'nudge_days', 'cutoff_days'];
const PERSON_TEXT = ['name', 'email', 'approach', 'fits', 'why', 'check', 'research', 'opening', 'note', 'group', 'rank'];

const rid = p => p + crypto.randomBytes(4).toString('hex');
const lower = s => String(s || '').trim().toLowerCase();
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const nice = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
const first = n => String(n || '').trim().split(/\s+/)[0] || 'there';

async function ensureTab(title, cols) { try { await readPlain(title, { light: false }); } catch { await createTab(title, cols); return; } await ensureColumns(title, cols); }
// A display read goes through the cache; if the tab reads as missing (google.js remembers a missing tab for a minute, even just after the
// seed made it), one fresh read decides
async function rows(title, light) {
  const of = t => t.rows.map(r => ({ row: r.row, ...r.values })).filter(r => r.id);
  try { return of(await readPlain(title, { light })); } catch { if (!light) return []; }
  try { return of(await readPlain(title, { light: false })); } catch { return []; }
}

// Everything about one plan (or the first active one), with its sessions and the rules applied. light: display reads (cached).
async function loadPlans({ light = true } = {}) { return (await rows(PLANS, light)).filter(p => p.status !== 'archived'); }
export async function loadPlan(id, { light = true, today = todayET() } = {}) {
  const plans = await loadPlans({ light });
  const plan = plans.find(p => p.id === id) || plans.find(p => p.status === 'active') || plans[0];
  if (!plan) return { plans, plan: null };
  const [people, offers, placements, cal] = await Promise.all([rows(PEOPLE, light), rows(OFFERS, light), rows(PLACED, light), loadCalendar().catch(() => [])]);
  const mine = x => x.plan === plan.id;
  const candidates = people.filter(mine), O = offers.filter(mine), P = placements.filter(mine);
  const sessions = planSessions(plan, cal);
  const nd = Number(plan.nudge_days) || 7, cd = Number(plan.cutoff_days) || 14;
  const people2 = candidates.map(c => ({ ...c, standing: standing(c, { offers: O, today, nudgeDays: nd, cutoffDays: cd }), offers: O.filter(o => o.candidate === c.id) }));
  const board = lectureBoard(plan, sessions, { candidates, offers: O, placements: P });
  const rota = suggestRota(sessions, { candidates, offers: O, placements: P });
  const guests = guestBoard(sessions, { candidates, offers: O, placements: P });
  const lectureGroups = groupProgress('lecture', candidates, { offers: O, today, cutoffDays: cd, openCount: board.filter(r => r.open).length });
  const guestGroups = groupProgress('mm_guest', candidates, { offers: O, today, cutoffDays: cd, openCount: guests.filter(g => !g.placed && !g.offered.length).length });
  const steps = thisWeek(plan, { board, rota, guests, candidates, offers: O, today, lectureGroups, guestGroups });
  return { plans, plan, sessions, people: people2, offers: O, placements: P, board, rota, guests, lectureGroups, guestGroups, steps, unpicked: unpickedThemes(plan, O), today };
}

// Load the first plan (The Attention Project 2027) from facultyplanseed.js, once. Emails come from the Team and Teachers tabs where the
// person is already known.
export async function seedPlan(who) {
  await Promise.all([ensureTab(PLANS, PLAN_COLS), ensureTab(PEOPLE, PEOPLE_COLS), ensureTab(OFFERS, OFFER_COLS), ensureTab(PLACED, PLACED_COLS)]);
  if ((await rows(PLANS, false)).some(p => p.id === SEED_PLAN.id)) throw new Error('This plan is already loaded');
  const known = new Map();
  try { const { teamRows } = await import('./people'); for (const r of await teamRows()) if (r.email && r.name) known.set(lower(r.name), r.email); } catch { /* no Team tab in tests */ }
  try { const { teacherRows } = await import('./teachers'); for (const r of await teacherRows({ fresh: false })) { const v = r.values || r; if (v.email && v.name && !known.has(lower(v.name))) known.set(lower(v.name), lower(v.email)); } } catch { /* fine */ }
  const now = new Date().toISOString();
  await addPlain(PLANS, { ...SEED_PLAN, created_at: now, created_by: who }, { who });
  await addPlainRows(PEOPLE, SEED_PEOPLE.map(p => ({ id: rid('P'), plan: SEED_PLAN.id, ...p, rank: String(p.rank), email: known.get(lower(p.name)) || '', updated_at: now })), { who, label: 'Faculty plan people' });
  return SEED_PLAN.id;
}

export async function savePlanText(id, changes, who) {
  const plan = (await rows(PLANS, false)).find(p => p.id === id); if (!plan) throw new Error('That plan isn’t there any more');
  const c = Object.fromEntries(Object.entries(changes || {}).filter(([k]) => PLAN_TEXT.includes(k)).map(([k, v]) => [k, String(v ?? '').slice(0, 4000)]));
  if (!Object.keys(c).length) throw new Error('Nothing to save');
  await updatePlain(PLANS, plan.row, c, { before: Object.fromEntries(Object.keys(c).map(k => [k, plan[k] ?? ''])), who });
}

async function personOf(id) { const p = (await rows(PEOPLE, false)).find(r => r.id === id); if (!p) throw new Error('That person isn’t on the plan any more'); return p; }
export async function savePerson(id, changes, who) {
  const p = await personOf(id);
  const c = Object.fromEntries(Object.entries(changes || {}).filter(([k]) => PERSON_TEXT.includes(k)).map(([k, v]) => [k, String(v ?? '').trim().slice(0, 2000)]));
  if ('email' in c && c.email && !EMAIL.test(c.email)) throw new Error('That email address doesn’t look right');
  if ('email' in c) c.email = lower(c.email);
  if (!Object.keys(c).length) throw new Error('Nothing to save');
  await updatePlain(PEOPLE, p.row, { ...c, updated_at: new Date().toISOString() }, { before: Object.fromEntries(Object.keys(c).map(k => [k, p[k] ?? ''])), who });
}
export async function addPerson(planId, f, who) {
  const plan = (await rows(PLANS, false)).find(p => p.id === planId); if (!plan) throw new Error('That plan isn’t there any more');
  const name = String(f.name || '').trim(); if (name.length < 2) throw new Error('Their name, please');
  if (!['lecture', 'mm_core', 'mm_guest'].includes(f.role)) throw new Error('Pick lectures or Meditation Mondays');
  if (f.email && !EMAIL.test(String(f.email).trim())) throw new Error('That email address doesn’t look right');
  const row = { id: rid('P'), plan: planId, role: f.role, group: f.group || (f.role === 'lecture' ? 'g3' : f.role === 'mm_core' ? 'core' : 'wave3'), rank: String(f.rank || 99), name,
    email: lower(f.email), approach: String(f.approach || '').slice(0, 300), fits: '', why: String(f.why || '').slice(0, 300), check: '', research: String(f.research || '').slice(0, 500), opening: '', status: 'ready', updated_at: new Date().toISOString() };
  await addPlain(PEOPLE, row, { who }); return row;
}
// Mark people as ready to invite (a group's turn, or one person now), or set them aside (skipped) / back
export async function setStatus(ids, status, who) {
  if (!['ready', 'skipped', '', 'declined'].includes(status)) throw new Error('Unknown status');
  const all = await rows(PEOPLE, false), mine = all.filter(p => ids.includes(p.id));
  for (const p of mine) if (!p.sent_at || status === 'declined') await updatePlain(PEOPLE, p.row, { status, updated_at: new Date().toISOString() }, { before: { status: p.status || '' }, who });
  return mine.length;
}
// A group's turn: its top-ranked people, as many as there are dates still without an offer
export async function startGroup(planId, role, group, who) {
  const d = await loadPlan(planId, { light: false });
  const open = role === 'lecture' ? d.board.filter(r => r.open).length : role === 'mm_guest' ? d.guests.filter(g => !g.placed && !g.offered.length).length : 0;
  const pick = pickNext(role, group, d.people, open);
  if (!pick.length) throw new Error('Everyone in that group has been invited');
  await setStatus(pick.map(p => p.id), 'ready', who); return pick.map(p => p.name);
}

// ---------- the emails ----------
const replyToken = c => sign({ fp: c.id, plan: c.plan, email: lower(c.email) }, 150 * 24 * 3600);
const replyUrl = (base, c) => `${base}/offer/${replyToken(c)}`;

// The whole email, in three parts: the greeting, the personal opening (drafted by Ops, edited by the sender) and the rest. Every part is
// editable for that one email. → { subject, greeting, opening, rest }
export function draftEmail(plan, c, { base = '', sender = 'Floss Harry', openDates = [] } = {}) {
  const link = base ? replyUrl(base, c) : '[the reply link is added when it’s sent]', year = plan.year, fee = r => `$${Number(plan[r] || 0)}`;
  const sign = `Warmly,\n${sender}\nEmbodied Philosophy`;
  const greeting = `Dear ${first(c.name)},`;
  if (c.role === 'mm_core') return { subject: `Meditation Mondays, January to March ${year}`, greeting, opening: c.opening || '',
    rest: `I'm putting together the Meditation Mondays rota for January to March. From January each sit is 30 minutes at 12pm ET, and the fee is ${fee('mm_fee')}. Could you tell me any Mondays you can't make? The link below lists them all. The fourth Monday of each month goes to a guest teacher, so it isn't on the list.\n\nMark the Mondays you can't make: ${link}\n\nI'll share the rota once everyone has replied.\n\n${sign}` };
  if (c.role === 'mm_guest') return { subject: `Would you lead a Meditation Monday for us in ${year}?`, greeting, opening: c.opening || '',
    rest: `Every Monday at 12pm ET, Embodied Philosophy holds a live meditation on Zoom for our Meditation Pass and Wisdom School members. From January each sit is 30 minutes. This year Wisdom School's theme is ${plan.name.replace(/\s+\d{4}$/, '')}, so the practices will be in conversation with the monthly lectures.\n\nOn the fourth Monday of each month a guest teacher leads the sit, from their own tradition and in their own way. The fee is ${fee('mm_fee')}. Would you lead one? The link below lists the dates: tick every one you could do, and I'll confirm one with you.\n\nChoose your dates: ${link}\n\nIf you'd rather talk it through first, I'd be glad to set up a call.\n\n${sign}` };
  const name = plan.name.replace(/\s+\d{4}$/, ''), n = parseThemes(plan.themes).length;
  return { subject: `Teaching at Wisdom School in ${year}: ${name}`, greeting, opening: c.opening || '',
    rest: `I'd love to invite you to give a lecture for Wisdom School at Embodied Philosophy in ${year}. Our theme for the year is ${name}. ${String(plan.theme_text || '').replace(/^The Attention Project is Wisdom School’s theme for \d{4}\.\s*/, '')}\n\nLectures are live on Zoom at 6pm ET on a Tuesday, ${plan.lecture_minutes || 90} minutes for the lecture and questions together, and recorded for our members. The honorarium is ${fee('lecture_fee')}.\n\nThere are ${n || 'twelve'} monthly themes you're welcome to take up, or you can propose a topic of your own. The link below shows them all, along with every lecture date still open in ${year}${openDates.length ? ` (${openDates.length} at the moment)` : ''}. Please tick every date that could work for you, and I'll come back to you with one.${plan.priority_text ? ` We're especially keen to confirm ${plan.priority_text}, so if one of those suits you, it would be a great help.` : ''}\n\nChoose your topic and dates: ${link}\n\nIf you'd rather talk it through first, I'd be glad to set up a call.\n\n${sign}` };
}
export function draftNudge(plan, c, { base = '', sender = 'Floss Harry' } = {}) {
  const link = base ? replyUrl(base, c) : '[the reply link]';
  return { subject: `Re: ${draftEmail(plan, c).subject}`, body: `Dear ${first(c.name)},\n\nI'm bringing this back to the top of your inbox in case it slipped past in a busy week. We'd still love to have you this year. A quick "not this year" would also help us plan.\n\nHere's the link again: ${link}\n\nWarmly,\n${sender}` };
}
const joinEmail = (greeting, opening, rest) => [greeting, opening, rest].map(s => String(s || '').trim()).filter(Boolean).join('\n\n');

// Who an invitation goes out as, unless someone picks otherwise: Jacob for returning faculty, Group 1 and returning Meditation Monday guests
// (the people most likely to answer him), Floss for everyone else. A nudge always goes from whoever sent the invitation, in the same thread.
export function defaultSender(c, senders = facultySenders()) {
  if (c.sent_from) { const s = senders.find(x => x.email === lower(c.sent_from)); if (s) return s; }
  const jacob = senders.find(x => /^jacob@/i.test(x.email)), floss = senders.find(x => /^floss@/i.test(x.email));
  const toJacob = (c.role === 'lecture' && ['returning', 'g1'].includes(c.group)) || (c.role === 'mm_guest' && c.group === 'guest');
  return (toJacob ? jacob : floss) || senders[0] || null;
}

// Send the invitation (or the nudge) as Jacob or Floss, from their own Gmail (it lands in their Sent folder and the reply comes back to them);
// otherwise they send it themselves and mark it as sent. INBOX_TEST_TO sends everything to one test address instead (nothing reaches a real
// teacher while it is set). Refused while the opening Ops drafted is still in the email word for word: the sender makes it their own first.
export async function sendInvitation(id, { greeting, opening, rest, subject, manual = false, nudge = false, as = '' }, user, base) {
  const c = await personOf(id), plan = (await rows(PLANS, false)).find(p => p.id === c.plan);
  if (!plan) throw new Error('That plan isn’t there any more');
  if (!c.email) throw new Error(`Add ${first(c.name)}’s email address first`);
  if (!nudge && c.sent_at) throw new Error('This invitation has already gone. Use the nudge instead.');
  if (nudge && !c.sent_at) throw new Error('Send the invitation first');
  const text = nudge ? String(rest || '').trim() : joinEmail(greeting, opening, rest);
  if (!text) throw new Error('The email is empty');
  const drafted = String(c.opening || '').trim();
  if (!nudge && drafted && text.includes(drafted)) throw new Error('Make the opening line your own first: it is still word for word what Ops drafted');
  if (!nudge && drafted && !String(opening || '').trim()) throw new Error('Write the personal opening first');
  const link = replyUrl(base, c);
  const body = text.replace(/\[the reply link is added when it’s sent\]|\[the reply link\]/g, link);
  const who = user.name || user.email, now = new Date().toISOString(), test = process.env.INBOX_TEST_TO;
  let via = 'marked as sent by hand', extra = {}, sentBy = who;
  if (!manual && !nudge) await ensureTab(PEOPLE, PEOPLE_COLS);   // the sent_from column, on a plan loaded before it existed (before anything is sent)
  if (!manual) {
    const senders = facultySenders();
    if (!senders.length) throw new Error('Sending from Gmail isn’t set up here. Copy the email into your own Gmail, send it, then press “I sent it myself”.');
    const s = nudge ? defaultSender(c, senders) : (senders.find(x => x.email === lower(as)) || defaultSender(c, senders));
    if (!s) throw new Error('Choose who to send it as first');
    if (nudge && c.sent_from && lower(c.sent_from) !== s.email) throw new Error(`The invitation went from ${c.sent_from}, which can’t send from here any more. Send the nudge from that inbox yourself.`);
    const r = await sendAs({ from: s.email, name: s.name, to: test || c.email, subject: String(subject || '').slice(0, 200) || draftEmail(plan, c).subject, text: body,
      threadId: nudge ? c.gthread : '', inReplyTo: nudge ? c.gref : '' });
    const by = lower(user.email) === s.email ? '' : ` by ${who}`;
    via = test ? `sent to the test address, from ${s.email}${by}` : `sent from ${s.email}${by}`; sentBy = s.name;
    extra = nudge ? {} : { gthread: r.threadId, gref: r.ref, sent_from: s.email };
  }
  const fields = nudge ? { nudged_at: now, updated_at: now } : { sent_at: now, sent_by: sentBy, sent_via: via, status: 'sent', updated_at: now, ...extra };
  await updatePlain(PEOPLE, c.row, fields, { before: { sent_at: c.sent_at || '', ...(nudge ? { nudged_at: c.nudged_at || '' } : {}) }, who });
  return { via, link: manual ? link : '' };
}

// ---------- the teacher's reply (public, the signed link is the key) ----------
export async function replyContext(token) {
  const t = (d => (d?.fp ? d : null))(verify(token)); if (!t) return null;
  const c = (await rows(PEOPLE, false)).find(p => p.id === t.fp && lower(p.email) === t.email); if (!c) return null;
  const d = await loadPlan(c.plan, { light: true });
  if (!d.plan) return null;
  const today = d.today, taken = new Set(d.placements.filter(p => p.status !== 'removed').map(p => p.session));
  const lectures = d.sessions.lectures.filter(s => s.date >= today && !taken.has(s.sched_id)).map(s => ({ date: s.date }));
  const priorityEnd = `${d.plan.year}-03-31`;
  const core = d.sessions.core.filter(s => s.date >= today).map(s => ({ date: s.date }));
  const guest = d.sessions.guest.filter(s => s.date >= today && !d.guests.find(g => g.session === s.sched_id)?.placed).map(s => ({ date: s.date }));
  const mine = d.offers.filter(o => o.candidate === c.id).sort((a, b) => String(b.at).localeCompare(a.at))[0] || null;
  return { candidate: { id: c.id, name: c.name, role: c.role, status: c.status }, plan: { id: d.plan.id, name: d.plan.name, year: d.plan.year, theme_text: d.plan.theme_text,
    lecture_fee: d.plan.lecture_fee, mm_fee: d.plan.mm_fee, minutes: d.plan.lecture_minutes || '90', priority_text: d.plan.priority_text, themes: parseThemes(d.plan.themes) },
  dates: c.role === 'lecture' ? lectures : c.role === 'mm_core' ? core : guest, priorityEnd, mine };
}

// Save what they chose (a later answer replaces the earlier one), and tell whoever sent the invitation
export async function saveReply(token, f, base) {
  const ctx = await replyContext(token); if (!ctx) throw new Error('This link has expired. Please reply to the email instead.');
  const c = await personOf(ctx.candidate.id), now = new Date().toISOString();
  if (f.decline) {
    await updatePlain(PEOPLE, c.row, { status: 'declined', replied_at: now, updated_at: now }, { before: { status: c.status || '' }, who: c.email });
    await tellSender(c, `${c.name} can’t teach this year`, `<p>${esc(c.name)} replied “Not this year” from the reply page.</p>`, base); return { declined: true };
  }
  const allowed = new Set(ctx.dates.map(d => d.date)), dates = [...new Set((f.dates || []).filter(d => allowed.has(d)))].sort();
  const role = c.role, topic = String(f.topic || '').trim().slice(0, 200), ownTitle = String(f.own_title || '').trim().slice(0, 200);
  if (role === 'lecture') {
    if (!topic && !ownTitle) throw new Error('Choose a topic, or propose your own');
    if (topic && !ctx.plan.themes.some(t => t.title === topic)) throw new Error('Choose one of the themes, or propose your own');
    if (!dates.length) throw new Error('Tick at least one date that could work');
  }
  if (role === 'mm_guest' && !dates.length) throw new Error('Tick at least one Monday you could lead');
  await ensureTab(OFFERS, OFFER_COLS);
  const offer = { id: rid('O'), plan: c.plan, candidate: c.id, role, topic: ownTitle ? '' : topic, own_title: ownTitle, own_note: String(f.own_note || '').trim().slice(0, 800), dates: dates.join(', '),
    note: String(f.note || '').trim().slice(0, 1200), at: now };
  // a newer answer replaces the older one: the older row is kept (history), marked as replaced by clearing its dates
  const old = (await rows(OFFERS, false)).filter(o => o.candidate === c.id && datesOf(o.dates).length);
  for (const o of old) await updatePlain(OFFERS, o.row, { dates: '', note: `${o.note ? o.note + ' · ' : ''}replaced ${now.slice(0, 10)}` }, { before: { dates: o.dates }, who: c.email });
  await addPlain(OFFERS, offer, { who: c.email });
  await updatePlain(PEOPLE, c.row, { status: 'replied', replied_at: now, updated_at: now }, { before: { status: c.status || '' }, who: c.email });
  const what = role === 'mm_core' ? (dates.length ? `can’t make ${dates.map(nice).join(', ')}` : 'can make every Monday') : `offered ${dates.map(nice).join(', ')}${role === 'lecture' ? ` · ${ownTitle ? `own topic: ${ownTitle}` : topic}` : ''}`;
  await tellSender(c, `${c.name} replied`, `<p><b>${esc(c.name)}</b> ${esc(what)}.</p>${offer.note ? `<p>“${esc(offer.note)}”</p>` : ''}${button(`${base}/ops/teachers?view=planning&plan=${encodeURIComponent(c.plan)}&tab=${role === 'lecture' ? 'lectures' : 'meditation'}`, 'Open the faculty plan')}`, base);
  return offer;
}
async function tellSender(c, subject, html, base) {
  if (!process.env.RESEND_API_KEY) return;
  try {
    const { teamRows } = await import('./people');
    const team = await teamRows().catch(() => []), by = team.find(m => m.name === c.sent_by || m.email === lower(c.sent_by));
    const to = by?.email || team.find(m => /^floss/i.test(m.name || ''))?.email; if (!to) return;
    await sendEmail({ to: process.env.INBOX_TEST_TO || to, subject, html: layout(subject, html) });
  } catch (e) { console.error('Telling the sender failed', e.message); }
}

// ---------- placing people ----------
// A lecture or a guest sit: the session takes the teacher's topic as its title (lectures), and the Ops invitation for that date goes out
// (Faculty Invitations; the General Teaching Agreement unless they have already signed one). A core Monday: the teacher goes straight onto
// the session (they already teach with EP), with no invitation.
export async function place(planId, { session, candidate, topic = '', date = '' }, who, base) {
  const d = await loadPlan(planId, { light: false });
  if (!d.plan) throw new Error('That plan isn’t there any more');
  const c = d.people.find(p => p.id === candidate); if (!c) throw new Error('That person isn’t on the plan any more');
  const s = [...d.sessions.lectures, ...d.sessions.mondays].find(x => x.sched_id === session); if (!s) throw new Error('That session isn’t on the Master Schedule any more');
  if (d.placements.some(p => p.status !== 'removed' && p.session === session)) throw new Error('Someone is already placed on that date. Take them off first.');
  if (!c.email) throw new Error(`Add ${first(c.name)}’s email address first`);
  const role = c.role, now = new Date().toISOString();
  await ensureTab(PLACED, PLACED_COLS);
  let invite = '';
  if (role === 'mm_core') {
    const { addToSessions } = await import('./faculty');
    await addToSessions({ name: c.name, email: c.email, offering: `event:${session}` });
  } else {
    const { createInvite, signedEmails, generalTemplate } = await import('./faculty');
    const signed = (await signedEmails().catch(() => new Set())).has(lower(c.email)), tpl = signed ? null : await generalTemplate().catch(() => null);
    const title = role === 'lecture' ? `${d.plan.program}: ${topic || s.public_title || 'Monthly lecture'}` : `Meditation Monday (guest), ${nice(s.date)}`;
    const inv = await createInvite({ name: c.name, email: c.email, kind: role === 'lecture' ? 'Lecture' : 'Meditation Mondays', offering: `event:${session}`, title,
      fee: role === 'lecture' ? d.plan.lecture_fee : d.plan.mm_fee, fee_unit: 'session', template: tpl?.name || '', terms: '',
      message: role === 'lecture' ? `Thank you for offering to teach. We’d love you to give the ${new Date(s.date + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' })} lecture${topic ? `, “${topic}”` : ''}.` : 'Thank you for offering a guest sit. This is the Monday we’d love you to lead.' }, who, base);
    invite = inv.id;
    if (role === 'lecture' && topic) {
      const theme = parseThemes(d.plan.themes).find(t => t.title === topic);
      await updateRows('details', [{ id: session, changes: { 'Public Title': topic, ...(theme?.question ? { 'Public Note': theme.question } : {}) } }], { who, create: true });
    }
  }
  const row = { id: rid('X'), plan: planId, session, date: s.date, role, candidate: c.id, name: c.name, email: c.email, topic: topic || '', invite, status: 'placed', at: now, by: who };
  await addPlain(PLACED, row, { who });
  try { (await import('./refresh')).refreshSite(); } catch { /* outside a request */ }
  return row;
}
// Take someone off a date (a lecture's or guest's open invitation is cancelled; a core teacher is left on the session for staff to change in Programs)
export async function unplace(planId, id, who) {
  const p = (await rows(PLACED, false)).find(r => r.id === id && r.plan === planId); if (!p) throw new Error('That placement isn’t there any more');
  if (p.invite) { const { cancelInvite } = await import('./faculty'); await cancelInvite(p.invite, who).catch(e => { throw new Error(`${e.message}. Change the session in Programs instead.`); }); }
  await updatePlain(PLACED, p.row, { status: 'removed' }, { before: { status: p.status }, who });
}
// Approve the core rota as Ops suggested it (or with the changes staff made): every Monday not placed yet gets its teacher
export async function approveRota(planId, picks, who, base) {
  const d = await loadPlan(planId, { light: false }), out = [];
  for (const r of d.rota) {
    if (r.placed) continue;
    const pick = (picks && picks[r.session]) || r.pick; if (!pick) continue;
    out.push(await place(planId, { session: r.session, candidate: pick }, who, base));
  }
  return out.length;
}

// For Today: the active plan's steps this week (light reads; none when there is no plan yet)
export async function planWeek() {
  const d = await loadPlan('', { light: true }).catch(() => null);
  return d?.plan ? { plan: d.plan, steps: d.steps } : null;
}
