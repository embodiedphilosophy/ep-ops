// Faculty invitations: staff invite a teacher to an offering from the dashboard; the teacher answers Yes or No
// from the email, signs the standard contract online (Jacob's countersignature is added automatically), and is
// then put on the offering's sessions (Teachers + reminder email), so tasks, reminders and onboarding pick
// them up. Everything lives on two tabs of EP-Programming-Calendar, written through store.js (Change Log):
//   Faculty Invitations  one row per invitation, including the signed contract's full text (the archive)
//   Contract Templates   the standard contracts, with {{placeholders}} (Settings → Contracts)
import { isProgramOwn } from './programrow';
import crypto from 'crypto';
import { readPlain, addPlain, updatePlain, createTab, ensureColumns, updateRows, readRows } from './store';
import { sign, verify } from './auth';
import { sendEmail, layout, button, esc } from './email';
import { loadCalendar, loadTeam } from '../calendar';
import { todayET } from '../events';
import { GENERAL_TEMPLATE, GENERAL_NAME } from './agreement';
import { talksFor } from './talkterms';

export const INVITES = 'Faculty Invitations';
export const TEMPLATES = 'Contract Templates';
export const INVITE_COLS = ['id', 'created_at', 'created_by', 'name', 'email', 'kind', 'offering', 'offering_title', 'dates', 'fee', 'fee_unit',
  'message', 'template', 'terms', 'status', 'email_status', 'responded_at', 'signer_name', 'signed_at', 'signer_ip', 'countersigned_by',
  'countersigned_at', 'contract_hash', 'contract_text', 'source', 'subject', 'offered_at', 'offered_by', 'offer_note', 'sent_from', 'chain', 'pick', 'reply_by', 'program', 'step'];
// step: 'ask' on a Program Design draft for someone new to the address book: it goes as the informal first email (no Yes link) and the
// conversation starts 'asked', the formal invitation following from the thread once they're interested (Dec 18 2026)
// chain, pick, reply_by, program: an invitation made from a program's 1st, 2nd and 3rd choices (Program Design › Teachers; invitechain.js).
// It starts 'draft' (the choice to ask now) or 'held'; once sent, no answer by reply_by makes it 'expired' and the next choice becomes the draft.
// source: '' for an invitation, 'onboarding' for the general agreement a teacher signs during onboarding (/teach)
// Two steps (Dec 2026): a conversation starts 'asked' with an informal first email (subject, message) from the team mailbox, no Yes button;
// the formal invitation (fee, agreement, Yes / Not this time) is sent later from the thread: status 'sent', offered_at, offered_by, offer_note.
// An invitation sent straight away (Faculty planning) is 'sent' from the start, with no offered_at.
// sent_from: blank for team@, or Jacob's or Floss's address when the conversation was started from their own Gmail (replies carry on from there).
export const KINDS = ['Course', 'Workshop', 'Lecture', 'Meditation Mondays', 'Wisdom School', 'Sādhana School', 'Teacher training', 'Other'];
export const FEE_UNITS = [{ value: 'session', label: 'per session' }, { value: 'flat', label: 'for the whole offering' }];
export const STATUS_LABEL = { draft: 'Draft', held: 'Held back', asked: 'Asked', sent: 'Invited', declined: 'Declined', expired: 'No answer in time', signed: 'Signed', accepted: 'Accepted', cancelled: 'Cancelled' };
// Agreed to teach: signed the agreement, or accepted an invitation that had none
export const isAgreed = s => s === 'signed' || s === 'accepted';
// The placeholders a contract template can use
export const PLACEHOLDERS = {
  teacher_name: 'the teacher’s name', teacher_email: 'their email', kind: 'Course, Lecture…', offering: 'the offering’s title',
  dates: 'the session dates', sessions: 'how many sessions', fee: 'the fee, e.g. $300 per session', terms: 'the course-specific terms you add',
  today: 'the date it is signed', director: 'the countersigner (Jacob Kyle)',
  offerings_list: 'each offering on its own line, with its dates', terms_or_none: 'the course-specific terms, or “None.”',
};

const TTL = 60 * 24 * 3600; // invitation links work for 60 days
const usd = n => `$${Number(n).toLocaleString('en-US', { minimumFractionDigits: Number(n) % 1 ? 2 : 0 })}`;
const nice = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

async function ensureTab(title, cols) {
  try { await readPlain(title, { light: false }); }
  catch { await createTab(title, cols); return; }
  await ensureColumns(title, cols);
}

export async function loadInvites({ light = true } = {}) {
  try { return (await readPlain(INVITES, { light })).rows.map(r => ({ row: r.row, ...r.values })).filter(r => r.id); }
  catch { return []; }
}
// The sheet's agreements, plus the built-in General Teaching Agreement unless the sheet has its own row of that
// name (which then replaces it; switching that row off with active = FALSE turns the general agreement off too)
export async function loadTemplates() {
  let rows = [];
  try { rows = (await readPlain(TEMPLATES, { light: false })).rows.map(r => r.values).filter(t => t.name); } catch { /* no tab yet */ }
  const live = rows.filter(t => t.body && String(t.active).toUpperCase() !== 'FALSE');
  return rows.some(t => t.name.trim() === GENERAL_NAME) ? live : [...live, GENERAL_TEMPLATE];
}
export const generalTemplate = async () => (await loadTemplates()).find(t => t.name.trim() === GENERAL_NAME) || null;

// What can be offered: programs (by series) and single upcoming sessions, from the Master Schedule
export async function offerings() {
  const today = todayET();
  // Cancelled sessions, launch moments (ENROLLMENT OPENS) and a program's own single entry (lib/ops/programrow.js) are never offered
  const all = await loadCalendar();
  const cal = all.filter(e => (e.end_date || e.date) >= today && e.sched_id && !/cancel/i.test(e.status || '') && String(e.track || '').toUpperCase() !== 'LAUNCH' && !isProgramOwn(e, all));
  const bySeries = new Map(), out = [];
  for (const e of cal.sort((a, b) => a.date.localeCompare(b.date) || String(a.time || '').localeCompare(String(b.time || '')))) {
    if (e.series && e.track !== 'MM') {
      if (!bySeries.has(e.series)) bySeries.set(e.series, { key: `series:${e.series}`, title: e.program_name || e.title.split(':')[0].trim(), track: e.track, dates: [], parts: [] });
      const s = bySeries.get(e.series);
      s.dates.push(e.date);
      // each session of a program can be offered on its own (Dec 18 2026): a different teacher for each module
      const own = String(e.public_title || e.title || '').replace(new RegExp(`^${s.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[:—–-]\\s*`, 'i'), '');
      s.parts.push({ key: `event:${e.sched_id}`, title: own || e.title, date: e.date, time: String(e.time || '').replace(/\s*ET$/i, ''), label: `${nice(e.date).replace(/, \d{4}$/, '')}${e.time ? ` · ${String(e.time).replace(/\s*ET$/i, '')}` : ''} · ${own || e.title}` });
    } else out.push({ key: `event:${e.sched_id}`, title: e.title, track: e.track, dates: [e.date] });
  }
  // programs held as Pencilled: an invitation to one is the way they get set up (a yes runs setupPencilled)
  const held = (await (await import('./pencilled')).pencilledRows().catch(() => [])).filter(r => r.status === 'pencilled' && r.start >= today)
    .map(r => ({ key: `pencil:${r.id}`, title: r.name, track: r.track, dates: [r.start], pencilled: true, label: `${nice(r.start).replace(/, \d{4}$/, '')} · ${r.name} (pencilled${r.count > 1 ? `, ${r.count} sessions` : ''})` }));
  return [...bySeries.values(), ...out, ...held].sort((a, b) => a.dates[0].localeCompare(b.dates[0]))
    .map(o => ({ ...o, label: `${nice(o.dates[0]).replace(/, \d{4}$/, '')} · ${o.title}${o.dates.length > 1 ? ` (${o.dates.length} sessions)` : ''}` }));
}

const feeText = inv => inv.fee_text ? inv.fee_text : inv.fee ? `${usd(inv.fee)} ${inv.fee_unit === 'flat' ? 'for the whole offering' : 'per session'}` : 'as agreed';
// The contract with its placeholders filled in
export function fillContract(body, inv, { signedOn = todayET(), director = 'Jacob Kyle' } = {}) {
  const dates = String(inv.dates || '').split(',').map(s => s.trim()).filter(Boolean);
  const v = {
    teacher_name: inv.signer_name || inv.name, teacher_email: inv.email, kind: inv.kind, offering: inv.offering_title,
    dates: dates.map(nice).join('; '), sessions: String(dates.length || ''), fee: feeText(inv), terms: inv.terms || '',
    today: nice(signedOn), director,
    offerings_list: inv.offerings_list || `  • ${inv.offering_title}${inv.kind ? ` (${inv.kind})` : ''}${dates.length ? `: ${dates.map(nice).join('; ')}` : ''}`,
    terms_or_none: String(inv.terms || '').trim() || 'None.',
  };
  return String(body).replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (m, k) => k in v ? v[k] : m);
}

export const inviteToken = inv => sign({ inv: inv.id, email: inv.email }, TTL);
export function readToken(token) { const d = verify(token); return d?.inv ? d : null; }
export const inviteUrl = (base, inv, answer) => `${base}/invite/${inviteToken(inv)}${answer ? `?a=${answer}` : ''}`;

function inviteEmail(inv, base) {
  const first = String(inv.name).split(' ')[0];
  // after a conversation the note is the formal invitation's own (offer_note); blank, it thanks them rather than asking cold
  const note = inv.offered_at ? inv.offer_note : inv.message;
  const plain = inv.offered_at ? `<p>Thank you for wanting to teach <b>${esc(inv.offering_title)}</b> with us. Here is the formal invitation, with the details we talked about.</p>` : `<p>We would love you to teach <b>${esc(inv.offering_title)}</b> with Embodied Philosophy.</p>`;
  return {
    subject: `An invitation to teach: ${inv.offering_title}`,
    html: layout(`Will you teach ${inv.offering_title}?`, `<p>Dear ${esc(first)},</p>
      ${note ? `<p>${esc(note).replace(/\n/g, '<br>')}</p>` : plain}
      <p><b>${esc(inv.kind)}</b> · ${String(inv.dates).split(',').filter(Boolean).map(d => esc(nice(d.trim()))).join(' · ')}<br>Fee: ${esc(feeText(inv))}</p>
      ${button(inviteUrl(base, inv, 'yes'), 'Yes, I’d love to')}
      <p><a href="${esc(inviteUrl(base, inv, 'no'))}" style="color:#5A5346">Not this time</a></p>
      <p style="color:#6E6658;font-size:13px">${inv.template ? 'Saying yes takes you to our standard agreement to read and sign online, then to' : 'Saying yes takes you to'} a short onboarding for your bio, photo and course details.</p>`),
  };
}

// Send (or re-send) the email. Without email set up, the invitation still works: staff copy the link.
async function deliver(inv, base) {
  if (!process.env.RESEND_API_KEY) return 'not sent: email isn’t set up here, copy the link';
  try { await sendEmail({ to: inv.email, ...inviteEmail(inv, base) }); return `sent ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`; }
  catch (e) { console.error('Invitation email failed', e.message); return 'email failed, copy the link'; }
}

// The program or session an invitation is for; a single session of a series can also be offered on its own (Faculty planning places one lecture
// at a time; Write to a teacher can choose one session of a program)
export async function offeringFor(key) {
  const offs = await offerings(), off = offs.find(o => o.key === key);
  if (off) return off;
  for (const o of offs) { const p = (o.parts || []).find(x => x.key === key); if (p) return { key, title: p.title.toLowerCase().startsWith(o.title.replace(/\s+\d+$/, '').toLowerCase()) ? p.title : `${o.title}: ${p.title}`, track: o.track, dates: [p.date] }; }
  const id = String(key).startsWith('event:') ? key.slice(6) : '';
  const e = id && (await loadCalendar()).find(x => x.sched_id === id && x.date >= todayET());
  return e ? { key, title: e.public_title || e.title, track: e.track, dates: [e.date] } : null;
}

export async function createInvite(f, who, base) {
  await ensureTab(INVITES, INVITE_COLS);
  const off = await offeringFor(f.offering);
  if (!off) throw new Error('Pick what you are inviting them to');
  const tpls = await loadTemplates();
  // No agreement is allowed: the teacher then simply accepts (see accept below)
  if (f.template && !tpls.some(t => t.name === f.template)) throw new Error('That agreement isn’t in Settings → Contracts any more');
  const id = 'F' + crypto.randomBytes(4).toString('hex');
  const inv = {
    id, created_at: new Date().toISOString(), created_by: who, name: f.name, email: f.email, kind: f.kind, offering: off.key,
    offering_title: f.title || off.title, dates: off.dates.join(', '), fee: f.fee, fee_unit: f.fee_unit, message: f.message,
    template: f.template, terms: f.terms, status: 'sent',
  };
  inv.email_status = await deliver(inv, base);
  await addPlain(INVITES, inv, { who });
  // the invitation form now opens over the inbox, which reads invitations through the cache: expire it so the new conversation shows at once
  try { (await import('./refresh')).refreshSite(); } catch (e) { console.error('Refresh after the invitation failed', e.message); }
  return { ...inv, link: inviteUrl(base, inv) };
}

// Step one: the informal first email. It goes from the team mailbox like any reply (so their answer lands on the thread), and starts the
// conversation as 'asked'. Nothing for them to click: the formal invitation comes later (offerInvite).
export async function askTeacher(f, who) {
  await ensureTab(INVITES, INVITE_COLS);
  const off = await offeringFor(f.offering);
  if (!off) throw new Error('Pick the program you’re writing about');
  const subject = String(f.subject || '').trim(), body = String(f.body || '').trim();
  if (!subject) throw new Error('Give the email a subject');
  if (!body) throw new Error('Write the email first');
  const { kindFor } = await import('./inviteletters');
  const { inviteSenders } = await import('./gmail');
  const from = String(f.from || '').trim().toLowerCase(), person = from ? inviteSenders().find(s => s.email === from && !s.team) : null;
  if (from && !person && !inviteSenders().some(s => s.email === from)) throw new Error('That address can’t send from here. Choose another.');
  const id = 'F' + crypto.randomBytes(4).toString('hex');
  const inv = {
    id, created_at: new Date().toISOString(), created_by: who, name: String(f.name).trim(), email: String(f.email).trim(), kind: KINDS.includes(f.kind) ? f.kind : kindFor(off.key),
    offering: off.key, offering_title: off.title, dates: off.dates.join(', '), subject, message: body, status: 'asked', sent_from: person ? person.email : '',
  };
  const row = await addPlain(INVITES, inv, { who });
  const { sendReply } = await import('./inbox');
  const m = await sendReply(inv, body, who, [], { subject });
  await updatePlain(INVITES, row, { email_status: m.via }, { before: { status: 'asked' }, who });
  try { (await import('./refresh')).refreshSite(); } catch (e) { console.error('Refresh after the first email failed', e.message); }
  return { ...inv, email_status: m.via };
}

// Already agreed outside Ops (Dec 18 2026, Jake: "I might have started the conversation by email separately"): no first email and no formal
// invitation. The yes is recorded as a conversation (status accepted, source "agreed elsewhere", with a team note), the teacher goes on the
// sessions as a yes from the invitation would put them, and nothing is sent to them: staff then look over their onboarding in Ops, add what
// we already have, and send the onboarding invitation from there. An open conversation for the same person and program becomes this yes.
export async function agreedElsewhere(f, who) {
  await ensureTab(INVITES, INVITE_COLS);
  const off = await offeringFor(f.offering);
  if (!off) throw new Error('Pick the program or session they’ve agreed to teach');
  const name = String(f.name || '').trim(), email = String(f.email || '').trim().toLowerCase();
  const { kindFor } = await import('./inviteletters');
  const now = new Date().toISOString(), lower = x => String(x || '').trim().toLowerCase();
  const open = (await loadInvites({ light: false })).find(r => lower(r.email) === email && r.offering === off.key && ['asked', 'sent', 'draft', 'held'].includes(r.status));
  const fee = String(f.fee || '').replace(/[^0-9.]/g, ''), unit = FEE_UNITS.some(u => u.value === f.fee_unit) ? f.fee_unit : 'session';
  let inv;
  if (open) {
    const fields = { status: 'accepted', responded_at: now, source: 'agreed elsewhere', ...(fee ? { fee, fee_unit: unit } : {}) };
    await updatePlain(INVITES, open.row, fields, { before: { status: open.status }, who });
    inv = { ...open, ...fields };
  } else {
    inv = { id: 'F' + crypto.randomBytes(4).toString('hex'), created_at: now, created_by: who, name, email, kind: KINDS.includes(f.kind) ? f.kind : kindFor(off.key),
      offering: off.key, offering_title: off.title, dates: off.dates.join(', '), fee, fee_unit: unit, message: '', status: 'accepted', responded_at: now,
      source: 'agreed elsewhere', email_status: 'not sent: agreed outside Ops' };
    await addPlain(INVITES, inv, { who });
  }
  await addToSessions(inv);
  const { addMessage } = await import('./inbox');
  await addMessage({ thread: `inv:${inv.id}`, dir: 'note', author: who, body: `${name.split(' ')[0] || 'They'} agreed to teach this outside Ops (by email or in person), so no invitation was sent from here. Next: look over their onboarding and send it.` }, who)
    .catch(e => console.error('The note on the agreement failed', e.message));
  try { (await import('./refresh')).refreshSite(); } catch (e) { console.error('Refresh after recording the yes failed', e.message); }
  return inv;
}

// Step two: the formal invitation, from the conversation: fee, agreement and terms are settled now, and the email has Yes / Not this time
export async function offerInvite(id, f, who, base) {
  await ensureTab(INVITES, INVITE_COLS);
  const inv = (await loadInvites({ light: false })).find(r => r.id === id);
  if (!inv) throw new Error('That conversation isn’t there any more');
  if (inv.status !== 'asked') throw new Error(inv.status === 'sent' ? 'The formal invitation has already gone. Use Send again to repeat it.' : 'This conversation is closed');
  const tpls = await loadTemplates();
  if (f.template && !tpls.some(t => t.name === f.template)) throw new Error('That agreement isn’t in Settings → Contracts any more');
  const fields = {
    status: 'sent', kind: KINDS.includes(f.kind) ? f.kind : inv.kind, offering_title: String(f.title || '').trim() || inv.offering_title, fee: f.fee, fee_unit: f.fee_unit,
    template: f.template || '', terms: f.template ? f.terms || '' : '', offer_note: String(f.message || '').trim(), offered_at: new Date().toISOString(), offered_by: who,
  };
  fields.email_status = await deliver({ ...inv, ...fields }, base);
  await updatePlain(INVITES, inv.row, fields, { before: { status: 'asked' }, who });
  try { (await import('./refresh')).refreshSite(); } catch (e) { console.error('Refresh after the invitation failed', e.message); }
  return { ...inv, ...fields, link: inviteUrl(base, inv) };
}

export async function resendInvite(id, who, base) {
  const inv = (await loadInvites({ light: false })).find(r => r.id === id);
  if (!inv) throw new Error('No such invitation');
  if (inv.status !== 'sent') throw new Error('Only an open invitation can be sent again');
  const email_status = await deliver(inv, base);
  await updatePlain(INVITES, inv.row, { email_status }, { before: { status: inv.status }, who });
  return { link: inviteUrl(base, inv), email_status };
}

export async function cancelInvite(id, who) {
  const inv = (await loadInvites({ light: false })).find(r => r.id === id);
  if (!inv) throw new Error('No such invitation');
  if (isAgreed(inv.status)) throw new Error('They have already agreed to teach; this can’t be cancelled here');
  await updatePlain(INVITES, inv.row, { status: 'cancelled' }, { before: { status: inv.status }, who });
}

export async function findByToken(token) {
  const t = readToken(token);
  if (!t) return null;
  const inv = (await loadInvites({ light: false })).find(r => r.id === t.inv && r.email.toLowerCase() === String(t.email).toLowerCase());
  return inv || null;
}

async function notifyStaff(inv, line, base) {
  if (!process.env.RESEND_API_KEY) return;
  const team = await loadTeam().catch(() => []);
  const to = [...new Set([inv.created_by, ...team.filter(m => m.director).map(m => m.name)])]
    .map(n => team.find(m => m.name === n || m.email === n)?.email).filter(Boolean);
  if (to.length) await sendEmail({ to, subject: `${inv.name}: ${line}`, html: layout(line, `<p><b>${esc(inv.name)}</b> ${esc(line.toLowerCase())} for <b>${esc(inv.offering_title)}</b>.</p>${button(`${base}/ops/teachers?view=invitations`, 'Open Invitations')}`) }).catch(e => console.error('Notify failed', e.message));
}

export async function decline(token, base) {
  const inv = await findByToken(token);
  if (!inv) throw new Error('This link has expired. Please reply to the email instead.');
  if (!['sent', 'asked'].includes(inv.status)) return inv;
  await updatePlain(INVITES, inv.row, { status: 'declined', responded_at: new Date().toISOString() }, { before: { status: inv.status }, who: inv.email });
  await notifyStaff(inv, 'Declined the invitation', base);
  // one of a program's choices: the next choice's draft is made ready now, not at tomorrow's check
  if (inv.chain) { try { await (await import('./invitedrafts')).advanceChains(inv.email); } catch (e) { console.error('Moving to the next choice failed', e.message); } }
  return { ...inv, status: 'declined' };
}

// Sign: archive the exact text they agreed to (with a fingerprint), countersign, and put them on the sessions
export async function signContract(token, { name, agree }, { ip = '', base = '' } = {}) {
  const inv = await findByToken(token);
  if (!inv) throw new Error('This link has expired. Please reply to the email instead.');
  if (inv.status === 'signed') return inv;
  if (inv.status !== 'sent') throw new Error('This invitation is no longer open.');
  const signer = String(name || '').trim();
  if (signer.length < 3) throw new Error('Type your full name to sign');
  if (!agree) throw new Error('Tick the box to agree');
  const tpl = (await loadTemplates()).find(t => t.name === inv.template);
  if (!tpl) throw new Error('The contract is missing. Please reply to the email and we’ll sort it out.');
  const team = await loadTeam().catch(() => []);
  const director = team.find(m => m.director)?.name || 'Jacob Kyle';
  const now = new Date().toISOString(), today = todayET();
  const text = fillContract(tpl.body, { ...inv, signer_name: signer }, { signedOn: today, director });
  const fields = {
    status: 'signed', responded_at: inv.responded_at || now, signer_name: signer, signed_at: now, signer_ip: String(ip).slice(0, 60),
    countersigned_by: director, countersigned_at: now, contract_text: text,
    contract_hash: crypto.createHash('sha256').update(text).digest('hex').slice(0, 16),
  };
  await updatePlain(INVITES, inv.row, fields, { before: { status: 'sent' }, who: inv.email });
  const done = { ...inv, ...fields };
  await addToSessions(done).catch(e => console.error('Adding the teacher to sessions failed', e.message));
  if (process.env.RESEND_API_KEY) {
    await sendEmail({ to: inv.email, subject: `Signed: your agreement for ${inv.offering_title}`, html: layout('Thank you, and welcome', `<p>Your agreement for <b>${esc(inv.offering_title)}</b> is signed and countersigned by ${esc(director)}. Keep this link to read or print it any time:</p>
      ${button(`${base}/invite/${token}/contract`, 'Your signed agreement')}
      <p>Next: a short onboarding for your bio, photo and course details. Sign in with this email address.</p>${button(`${base}/teach`, 'Start onboarding')}
      <p style="color:#6E6658;font-size:13px">You’ll also get an invitation from Gusto, our payroll service, to add your payment details. We never see your bank details.</p>`) }).catch(e => console.error('Signed email failed', e.message));
  }
  await notifyStaff(done, 'Signed the agreement', base);
  return done;
}

// An invitation without an agreement: they accept, go on the sessions and get their onboarding link
export async function accept(token, { base = '' } = {}) {
  const inv = await findByToken(token);
  if (!inv) throw new Error('This link has expired. Please reply to the email instead.');
  if (isAgreed(inv.status)) return inv;
  if (inv.status !== 'sent') throw new Error('This invitation is no longer open.');
  if (inv.template) throw new Error('This invitation has an agreement to sign first.');
  const now = new Date().toISOString();
  await updatePlain(INVITES, inv.row, { status: 'accepted', responded_at: now }, { before: { status: 'sent' }, who: inv.email });
  const done = { ...inv, status: 'accepted', responded_at: now };
  await addToSessions(done).catch(e => console.error('Adding the teacher to sessions failed', e.message));
  const { sendOnboardingLink } = await import('./people');
  await sendOnboardingLink(inv, base);
  await notifyStaff(done, 'Accepted the invitation', base);
  return done;
}

// The signed teacher goes on every session of the offering: their name in Teachers and their email in the
// reminder emails (added to whoever is there already, never replacing anyone)
export async function addToSessions(inv) {
  const [kind, ref] = String(inv.offering).split(':');
  // A pencilled program: the yes makes the program (idempotent), instead of adding a name to sessions that don't exist yet
  if (kind === 'plan') return 0; // a Curriculum row with no event yet: nothing to put them on until it has a date
  if (kind === 'pencil') { const p = await (await import('./pencilled')).setupPencilled(ref, inv, 'Teacher’s yes'); return p.series ? 1 : 0; }
  const [sched, det] = await Promise.all([readRows('schedule'), readRows('details')]);
  const D = Object.fromEntries(det.map(r => [r.id, r.fields]));
  const ids = kind === 'event' ? [ref] : sched.filter(r => String(D[r.id]?.Series || '').trim() === ref && !/cancel/i.test(r.fields.Status)).map(r => r.id);
  const add = (list, v, sep) => { const xs = String(list || '').split(/[,;]/).map(s => s.trim()).filter(Boolean); return xs.some(x => x.toLowerCase() === v.toLowerCase()) ? xs.join(sep) : [...xs, v].join(sep); };
  const S = Object.fromEntries(sched.map(r => [r.id, r.fields]));
  const who = 'Faculty invitation';
  await updateRows('schedule', ids.filter(id => S[id]).map(id => ({ id, changes: { 'Teachers & Hosts': add(S[id]['Teachers & Hosts'], inv.name, ', ') } })), { who });
  await updateRows('details', ids.map(id => ({ id, changes: { 'Teacher/Host Emails': add(D[id]?.['Teacher/Host Emails'], inv.email.toLowerCase(), ', ') } })), { who, create: true });
  // The cached calendar expires now, so the teacher can sign in straight away (they are known by the sessions they're on)
  // and the website shows them on the sessions, instead of up to a few minutes later
  try { (await import('./refresh')).refreshSite(); } catch (e) { console.error('Refresh after adding the teacher failed', e.message); }
  return ids.length;
}

// The teacher's conversation in Teacher Outreach, for onboarding (Dec 19 2026): their newest one that isn't cancelled (an onboarding
// signature isn't a conversation). confirm: with none, record their yes as agreed outside Ops for their first offering, so there is a
// conversation for their onboarding invitation and its reply, and the inbox shows them as having said yes. → the invitation row, or null
export const offeringRef = o => !o ? '' : (o.sessions || []).length === 1 && o.sessions[0].sched_id ? `event:${o.sessions[0].sched_id}` : `series:${o.key}`;
export async function conversationFor(email, { confirm = false, name = '', offs = [], who = 'dashboard' } = {}) {
  const e = String(email || '').trim().toLowerCase();
  const mine = (await loadInvites({ light: false })).filter(r => String(r.email).trim().toLowerCase() === e && r.status !== 'cancelled' && r.source !== 'onboarding')
    .sort((a, b) => String(b.created_at).localeCompare(a.created_at));
  if (mine.length || !confirm) return mine.find(r => ['accepted', 'signed'].includes(r.status)) || mine[0] || null;
  if (!offs.length) throw new Error('They aren’t on any upcoming session yet, so there is nothing to confirm');
  const off = offs[0], inv = await agreedElsewhere({ name, email: e, offering: offeringRef(off) }, who);
  return (await loadInvites({ light: false })).find(r => r.id === inv.id) || inv;
}
// A teacher's yes, recorded by the team ("They've already confirmed"): their conversation becomes a yes (or one is made), so Teacher Outreach
// shows them as confirmed. Their session reminders don't wait on this or on onboarding: they go to everyone named on a session.
export async function confirmTeacher(email, { name, offs, who }) {
  const had = await conversationFor(email);
  if (had && ['accepted', 'signed'].includes(had.status)) return { inv: had, already: true };
  const inv = had || await conversationFor(email, { confirm: true, name, offs, who });
  if (!had) return { inv, already: false };
  const now = new Date().toISOString();
  await updatePlain(INVITES, inv.row, { status: 'accepted', responded_at: now }, { before: { status: inv.status }, who });
  const { addMessage } = await import('./inbox');
  await addMessage({ thread: `inv:${inv.id}`, dir: 'note', author: who, body: `${String(name || inv.name).split(' ')[0]} confirmed outside Ops (by email or in person), recorded by ${who}.` }, who).catch(() => {});
  return { inv: { ...inv, status: 'accepted' }, already: false };
}

// What a signed invitation owes, session by session (Finance → To pay reads this)
export function earnings(inv) {
  if (!isAgreed(inv.status) || !Number(inv.fee)) return [];
  const dates = String(inv.dates).split(',').map(s => s.trim()).filter(Boolean).sort();
  if (inv.fee_unit === 'flat') return dates.length ? [{ key: `${inv.id}:all`, date: dates.at(-1), amount: Number(inv.fee), what: inv.offering_title }] : [];
  return dates.map((d, i) => ({ key: `${inv.id}:${d}`, date: d, amount: Number(inv.fee), what: `${inv.offering_title}, session ${i + 1}` }));
}

// ---------- the agreement step in teacher onboarding (/teach) ----------
// A teacher who reaches onboarding without having signed an agreement (staff added them, or the invitation had none)
// reads and signs the General Teaching Agreement there. It is archived on the same Faculty Invitations tab
// (source = onboarding), so Faculty → Invitations, the printable copy and the fingerprint all work the same way.
export const ONBOARDING_FEE = 'as agreed with EP in writing for each offering';
// terms: each offering's fee and session length as set in Ops (talksFor with all), added to its line where set (Dec 19 2026)
const offeringLines = (offs, terms = [], tail = () => '') => offs.length ? offs.map(o => {
  const ds = [...new Set((o.sessions || []).map(x => x.date))].sort();
  const when = ds.length > 3 ? `${ds.length} sessions, ${nice(ds[0])} to ${nice(ds.at(-1))}` : ds.map(nice).join('; ');
  const t = terms.find(x => x.key === o.key), more = t ? tail(t) : '';
  return `  • ${o.title}${when ? `: ${when}` : ''}${more ? ` (${more})` : ''}`;
}).join('\n') : '  • the offerings EP and the Contractor agree in writing';
const feeFor = terms => !terms.some(t => t.terms.fee) ? ONBOARDING_FEE
  : terms.every(t => t.terms.fee) ? 'as set out for each offering above' : 'as set out for each offering above, and otherwise as agreed with EP in writing';
const onboardingInv = (email, name, offs, terms = [], tail) => ({
  name, email, kind: 'General', offering_title: GENERAL_NAME, offerings_list: offeringLines(offs, terms, tail), fee_text: feeFor(terms),
  dates: [...new Set(offs.flatMap(o => (o.sessions || []).map(x => x.date)))].sort().join(', '),
});
const sameEmail = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
async function director() { return (await loadTeam().catch(() => [])).find(m => m.director)?.name || 'Jacob Kyle'; }

// Where this teacher stands: 'signed' (any agreement signed, by invitation or here), 'needed' (with the text to
// read), or 'none' (staff and contractors, who have their own agreements, or the general agreement is switched off)
export async function agreementFor(email, offs, { name = '' } = {}) {
  const mine = (await loadInvites({ light: true })).filter(r => sameEmail(r.email, email));
  const { teamRows } = await import('./people');
  const team = (await teamRows().catch(() => [])).find(r => r.active && sameEmail(r.email, email));
  const staff = !!team && String(team.type || '').toLowerCase() !== 'teacher';
  const setup = await termsSetup(email, offs, mine);
  // Giving talks inside a larger program, and nothing else: short terms for each talk instead of the full agreement (Dec 19 2026).
  // Staff and contractors have their own agreement, but a talk they give is paid on its own, so they confirm its terms even when they
  // are on other things too (Dec 19 2026: before, a second offering dropped them straight to "not needed", with nowhere to set the fee)
  const talk = await talkAgreement(offs, mine, setup, { staff });
  if (talk) return talk;
  const signed = mine.filter(r => r.status === 'signed')
    .sort((a, b) => String(b.signed_at).localeCompare(String(a.signed_at)))[0];
  if (signed) return { status: 'signed', id: signed.id, title: signed.offering_title, signed_at: signed.signed_at, signer: signed.signer_name,
    countersigned_by: signed.countersigned_by, link: `/invite/${inviteToken(signed)}/contract` };
  if (staff) return { status: 'none', why: 'staff' };
  const tpl = await generalTemplate();
  if (!tpl) return { status: 'none', why: 'off' };
  // On more than one thing (or a course): the full agreement, with each offering's fee and session length set in Ops written into its list
  const terms = talksFor(offs, { ...setup, all: true });
  return { status: 'needed', terms, raw: setup.raw,
    text: fillContract(tpl.body, onboardingInv(email, name || 'the Contractor', offs, terms, setup.tail), { director: await director() }) };
}

// What the terms are read from: how each offering is taught (a talk or not), the terms set in Ops (their Teachers row, onb_terms) and their invitations
async function termsSetup(email, offs, mine) {
  const { parseTerms, agreementTail } = await import('./talkterms'), { loadPages, profileFor, pageMode } = await import('../teach');
  const [pages, prof] = await Promise.all([offs.length ? loadPages({ fresh: false }).catch(() => []) : [], offs.length ? profileFor(email).catch(() => null) : null]);
  return { modeOf: o => o.mode || pageMode(o, pages.find(p => p.offering === o.key) || null), saved: parseTerms(prof?.onb_terms),
    invites: mine.filter(r => ['signed', 'sent', 'accepted'].includes(r.status)), raw: String(prof?.onb_terms || ''), tail: agreementTail };
}

// Terms for talks (lib/ops/talkterms.js): when every one of their offerings is a talk inside a larger program. 'signed' once each talk has a
// signed invitation of its own (here or sent from Faculty), else 'needed' with kind 'talk', the talks and their terms (ready: all set by Ops)
// staff: on the Team tab as staff or a contractor, whose talks get terms even alongside other offerings
async function talkAgreement(offs, mine, setup, { staff = false } = {}) {
  if (!offs.length) return null;
  const { termsReady } = await import('./talkterms');
  const talks = talksFor(offs, setup);
  if (!talks.length || (talks.length !== offs.length && !staff)) return null;
  const signed = talks.map(t => mine.filter(r => r.offering === t.key && r.status === 'signed').sort((a, b) => String(b.signed_at).localeCompare(String(a.signed_at)))[0]);
  if (signed.every(Boolean)) {
    const last = signed.sort((a, b) => String(b.signed_at).localeCompare(String(a.signed_at)))[0];
    return { status: 'signed', kind: 'talk', id: last.id, title: last.offering_title, signed_at: last.signed_at, signer: last.signer_name, countersigned_by: last.countersigned_by, link: `/invite/${inviteToken(last)}/contract` };
  }
  return { status: 'needed', kind: 'talk', talks: talks.filter((t, i) => !signed[i]), ready: talks.every((t, i) => signed[i] || termsReady(t.terms)), raw: setup.raw };
}
async function talkNote(offs) {
  const { loadCopy } = await import('../teachcopy'), { scopesOf, fillCopy } = await import('../teachcopy-defaults');
  return fillCopy(await loadCopy({ scope: scopesOf(offs[0]) }).catch(() => ({})), 'talk_terms_note');
}

// Sign it during onboarding. offs: the teacher's current offerings (read fresh by the caller).
export async function signOnboardingAgreement(email, offs, { name, agree }, { ip = '', base = '' } = {}) {
  const signer = String(name || '').trim();
  if (signer.length < 3) throw new Error('Type your full name to sign');
  if (!agree) throw new Error('Tick the box to agree');
  const now = await agreementFor(email, offs, { name: signer });
  if (now.status === 'signed') return now;
  if (now.kind === 'talk') return confirmTalkTerms(email, offs, now, signer, { ip, base });
  if (now.status !== 'needed') throw new Error('There’s no agreement for you to sign here. If that’s a surprise, reply to your onboarding email.');
  const tpl = await generalTemplate(), dir = await director();
  const at = new Date().toISOString(), terms = now.terms || [], { agreementTail, termsText } = await import('./talkterms');
  const text = fillContract(tpl.body, onboardingInv(email, signer, offs, terms, agreementTail), { director: dir });
  await ensureTab(INVITES, INVITE_COLS);
  const inv = {
    name: signer, kind: 'General', offering_title: GENERAL_NAME, dates: onboardingInv(email, signer, offs).dates, fee: '', fee_unit: '',
    id: 'F' + crypto.randomBytes(4).toString('hex'), created_at: at, created_by: 'Teacher onboarding', email: String(email).toLowerCase(),
    offering: '', template: tpl.name, status: 'signed', email_status: '', responded_at: at, signer_name: signer, signed_at: at,
    signer_ip: String(ip).slice(0, 60), countersigned_by: dir, countersigned_at: at, contract_text: text,
    contract_hash: crypto.createHash('sha256').update(text).digest('hex').slice(0, 16), source: 'onboarding',
  };
  await addPlain(INVITES, inv, { who: inv.email });
  // Each offering with a fee set in Ops gets its own signed line (kind as the offering's, its fee and dates), so Payroll pays it session by
  // session as it does a talk; the General row above holds the agreement itself and no fee
  for (const t of terms.filter(x => x.terms.fee)) {
    const line = termsText([t], { name: signer });
    await addPlain(INVITES, {
      name: signer, kind: t.kind === 'talk' ? 'Talk' : 'Offering', offering: t.key, offering_title: t.whole ? `${t.whole}: ${t.title}` : t.title, dates: t.dates.join(', '),
      fee: t.terms.fee, fee_unit: t.terms.unit, id: 'F' + crypto.randomBytes(4).toString('hex'), created_at: at, created_by: 'Teacher onboarding', email: inv.email,
      template: `${GENERAL_NAME} (fee)`, status: 'signed', email_status: '', responded_at: at, signer_name: signer, signed_at: at, signer_ip: inv.signer_ip,
      countersigned_by: dir, countersigned_at: at, contract_text: line, contract_hash: crypto.createHash('sha256').update(line).digest('hex').slice(0, 16), source: 'onboarding',
    }, { who: inv.email });
  }
  const link = `${base}/invite/${inviteToken(inv)}/contract`;
  if (process.env.RESEND_API_KEY) {
    const { loadCopy } = await import('../teachcopy'), { scopesOf } = await import('../teachcopy-defaults'), { agreeEmail } = await import('./onboardmails');
    const words = await loadCopy({ scope: scopesOf(offs[0]) }).catch(() => ({}));
    await sendEmail({ to: inv.email, ...agreeEmail({ first: signer.split(' ')[0], words, link }) }).catch(e => console.error('Signed email failed', e.message));
  }
  await notifyStaff({ ...inv, offering_title: 'their teaching (signed during onboarding)' }, 'Signed the General Teaching Agreement', base);
  return { status: 'signed', id: inv.id, title: inv.offering_title, signed_at: at, signer, countersigned_by: dir, link: `/invite/${inviteToken(inv)}/contract` };
}

// Confirming the terms for their talks: one Faculty Invitations row per talk (kind 'Talk', its fee, signed), so Payroll and Faculty see it
async function confirmTalkTerms(email, offs, now, signer, { ip = '', base = '' } = {}) {
  // Read again, fresh, so a second press (or a reload in between) can't file the same talk twice
  const fresh = (await loadInvites({ light: false })).filter(r => sameEmail(r.email, email) && r.status === 'signed');
  now = { ...now, talks: now.talks.filter(t => !fresh.some(r => r.offering === t.key)) };
  if (!now.talks.length) return agreementFor(email, offs, { name: signer });
  if (!now.ready) throw new Error('We’re still settling the details of your talk. Carry on with onboarding, and we’ll email you when they’re ready to confirm.');
  const { termsText } = await import('./talkterms');
  const dir = await director(), at = new Date().toISOString(), note = await talkNote(offs);
  await ensureTab(INVITES, INVITE_COLS);
  let last;
  for (const t of now.talks) {
    const text = termsText([t], { name: signer, note });
    last = {
      name: signer, kind: 'Talk', offering: t.key, offering_title: t.whole ? `${t.whole}: ${t.title}` : t.title, dates: t.dates.join(', '), fee: t.terms.fee, fee_unit: t.terms.unit,
      id: 'F' + crypto.randomBytes(4).toString('hex'), created_at: at, created_by: 'Teacher onboarding', email: String(email).toLowerCase(),
      template: 'Talk terms', status: 'signed', email_status: '', responded_at: at, signer_name: signer, signed_at: at, signer_ip: String(ip).slice(0, 60),
      countersigned_by: dir, countersigned_at: at, contract_text: text, contract_hash: crypto.createHash('sha256').update(text).digest('hex').slice(0, 16), source: 'onboarding',
    };
    await addPlain(INVITES, last, { who: last.email });
  }
  (await import('./refresh')).refreshSite();
  await notifyStaff({ ...last, offering_title: `${now.talks.length === 1 ? 'their talk' : `${now.talks.length} talks`} (terms confirmed during onboarding)` }, 'Confirmed the terms for their talk', base);
  return { status: 'signed', kind: 'talk', id: last.id, title: last.offering_title, signed_at: at, signer, countersigned_by: dir, link: `/invite/${inviteToken(last)}/contract` };
}

// For lists of teachers (Faculty → Onboarding, /teach for directors): who has signed any agreement, in one read
export async function signedEmails() {
  return new Set((await loadInvites({ light: true })).filter(r => r.status === 'signed').map(r => String(r.email).trim().toLowerCase()));
}
