// Program Design › Teachers → Teacher Outreach (Jacob, 17 Dec 2026). Saving a program's 1st, 2nd and 3rd choices makes an invitation for each
// on the Faculty Invitations tab: the first choice as a draft (status 'draft'), the others held back ('held'). Staff edit every one in Teacher
// Outreach, choose who it comes from and its reply-by date, and send the draft. A held invitation becomes a draft (with a task in Today) when every
// choice before it said no (the "Not this time" link) or didn't answer by its reply-by date ('expired'). Nothing is ever sent by itself.
// A yes is the usual one: the teacher goes on the event (faculty.js addToSessions).
import { slotsOf } from './addressbook';
import { curriculumOf } from './curriculum';
import { LETTERS, fillLetter } from './inviteletters';

const lower = s => String(s || '').trim().toLowerCase();
export const chainOf = (series, slot) => `${series}|${slot}`;
export const OPEN = ['draft', 'held'];
export const DONE = ['declined', 'expired'];
export const REPLY_DAYS = 14;
const KIND = { lecture: 'Lecture', workshop: 'Workshop', course: 'Course' };
const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
export const defaultReplyBy = today => addDays(today, REPLY_DAYS);

// The letter a draft starts from; staff change anything before it goes. The Yes and Not this time links are added below it when it is sent.
export function letterFor({ name, what, program, date = '', why = '', me = '' }) {
  const first = String(name || '').split(' ')[0] || 'there';
  const when = date ? ` on ${new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}` : '';
  return {
    subject: `An invitation to teach: ${what}`,
    body: `Dear ${first},

We would love you to teach ${what} for ${program} at Embodied Philosophy${when}.

${why ? `${why}\n\n` : ''}If you can, please say yes with the link below, and we'll send everything you need. If it isn't right for you this time, the other link lets us know, with no hard feelings at all.

Warmly,
${me || 'The Embodied Philosophy team'}`,
  };
}

// Someone new to the address book (Dec 18 2026) is first asked whether it interests them: the informal first letter of Teacher Outreach ›
// Write to a teacher (inviteletters.js), with no Yes link. Sent, it starts the conversation ('asked'); the formal invitation follows from it.
export function firstLetterFor({ name, what, program, type = '', date = '', me = '' }) {
  const about = what.toLowerCase().includes(String(program).toLowerCase()) ? what : `${what} in ${program}`;
  const letter = LETTERS.find(l => l.key === (type === 'lecture' ? 'lecture' : 'course'));
  return fillLetter(letter, { name, program: about, dates: date ? [date] : [], me });
}

// What saving the picks changes on the tab. → { add: [rows], cancel: [ids], skipped: [names with no email] }
export function draftsFor({ series, entry, invites = [], who = '', me = '' }) {
  const rows = curriculumOf(entry), picks = entry.picks || {}, program = entry.title || series;
  const add = [], cancel = [], skipped = [];
  for (const s of slotsOf(rows)) {
    const key = chainOf(series, s.slot), mine = invites.filter(i => i.chain === key && i.status !== 'cancelled'), ps = picks[s.slot] || [];
    if (s.module && !ps.some(p => p?.name)) { for (const i of mine) if (OPEN.includes(i.status)) cancel.push(i.id); continue; }
    const what = `${s.row.title || 'a session'}${s.module ? `, module ${s.module.n}${s.module.title ? ` (${s.module.title})` : ''}` : ''}`;
    const settled = []; // each choice: done (said no or no answer), open, or answered/waiting
    for (let i = 0; i < 3; i++) {
      const p = ps[i], ex = mine.find(x => Number(x.pick) === i + 1);
      if (!p?.name) { if (ex && OPEN.includes(ex.status)) cancel.push(ex.id); settled.push('empty'); continue; }
      if (ex && lower(ex.email) === lower(p.email)) { settled.push(DONE.includes(ex.status) ? 'done' : 'live'); continue; }
      if (ex && !OPEN.includes(ex.status)) { settled.push(DONE.includes(ex.status) ? 'done' : 'live'); continue; } // already sent or answered: kept
      if (ex) cancel.push(ex.id);
      if (!p.email) { skipped.push(p.name); settled.push('empty'); continue; }
      const ready = settled.every(x => x === 'empty' || x === 'done');
      const date = s.row.sid ? entry._dates?.[s.row.sid] || '' : '';
      const l = p.new ? firstLetterFor({ name: p.name, what, program, type: s.row.type, date, me }) : letterFor({ name: p.name, what, program, date, me });
      add.push({ name: p.name, email: lower(p.email), kind: KIND[s.row.type] || 'Other', offering: s.row.sid ? `event:${s.row.sid}` : `plan:${series}/${s.slot}`,
        offering_title: `${program}: ${what}`, dates: s.row.sid ? entry._dates?.[s.row.sid] || '' : '', subject: l.subject, message: l.body, status: ready ? 'draft' : 'held',
        chain: key, pick: String(i + 1), program: series, created_by: who, step: p.new ? 'ask' : '' });
      settled.push('live');
    }
  }
  return { add, cancel, skipped };
}

// The daily look (and each "Not this time"): invitations past their reply-by date with no answer expire, and a held one whose earlier choices
// all said no or didn't answer becomes the draft. → { expire: [ids], ready: [invites] }
export function nextSteps(invites, today) {
  const expire = invites.filter(i => i.chain && i.status === 'sent' && i.reply_by && i.reply_by < today).map(i => i.id);
  const status = i => (expire.includes(i.id) ? 'expired' : i.status);
  const ready = [];
  const chains = new Map(); for (const i of invites) if (i.chain && i.status !== 'cancelled') chains.set(i.chain, [...(chains.get(i.chain) || []), i]);
  for (const list of chains.values()) {
    const byPick = list.sort((a, b) => Number(a.pick) - Number(b.pick));
    for (const i of byPick) {
      if (status(i) !== 'held') { if (!DONE.includes(status(i))) break; continue; }
      if (byPick.filter(x => Number(x.pick) < Number(i.pick)).every(x => DONE.includes(status(x)))) ready.push(i);
      break;
    }
  }
  return { expire, ready };
}
