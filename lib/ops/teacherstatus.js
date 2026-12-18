import { isProgramOwn } from './programrow.js';

// Teacher status per program (Teachers & Programs, phase 2). Programs owns sessions, Teachers owns people: a session points at a teacher by
// email (Teacher/Host Emails, the key the Teachers tab already uses), so nothing is stored twice and nothing here writes. The page passes the
// data in (the program rows, the Faculty Invitations rows, the Teachers tab, who has signed), so the rules can be tested on their own.

export const STATES = {
  needs_teacher: { label: 'Needs a teacher', cls: 'risk' },
  invited_waiting: { label: 'Invited · waiting', cls: 'soon' },
  added_by_hand: { label: 'Added by hand · follow-up due', cls: 'soon' },
  confirmed: { label: 'Teachers confirmed', cls: 'ok' },
};
// the session's teacher emails (the same reading as emailsOf in lib/events.js, kept here so these rules run on their own)
const emailsOf = e => [...new Set(String(e.teacher_host_emails || e['teacher/host emails'] || e.emails || '').split(/[,;\s]+/).map(x => x.trim().toLowerCase()).filter(x => x.includes('@')))];
export const lower = s => String(s || '').trim().toLowerCase();
const names = ev => String(ev.teachers || '').split(/,|&| and /).map(s => s.trim()).filter(Boolean);
const keyOf = ev => (ev.series && ev.track !== 'MM' ? `series:${ev.series}` : `event:${ev.sched_id}`);
const list = (xs, n = 3) => xs.length > n ? `${xs.slice(0, n).join(', ')} and ${xs.length - n} more` : xs.join(', ').replace(/, ([^,]*)$/, xs.length > 1 ? ' and $1' : ', $1');

const NO_TEACHER = new Set(['LAUNCH']);
// An invitation counts for a session when it is for the session's whole program (series) or for that one session (event:<id>)
const forSession = (i, e) => i.offering === keyOf(e) || i.offering === `event:${e.sched_id}`;

// One program row → { state, label, cls, note, open, total, followUp: [emails still owed onboarding or materials] } (null when nothing is coming up)
export function statusFor(row, { invites = [], profiles = [], signed = new Set(), today }) {
  // A LAUNCH row (e.g. "ENROLLMENT OPENS") marks when enrolment opens: it's a launch moment, not a session, so it never needs a teacher
  // and a program's own single entry beside its sessions (lib/ops/programrow.js) is the program, not a session
  const coming = (row.events || []).filter(e => e.sched_id && !NO_TEACHER.has(String(e.track || '').toUpperCase()) && !/cancel/i.test(e.status || '') && (e.end_date || e.date) >= today && !isProgramOwn(e, row.events));
  if (!coming.length) return null;
  const byEmail = new Map(profiles.map(p => [lower(p.email), p]));
  const mine = invites.filter(i => coming.some(e => forSession(i, e)));
  const open = mine.filter(i => ['sent', 'asked'].includes(i.status)), agreed = new Set(mine.filter(i => ['accepted', 'signed'].includes(i.status)).map(i => lower(i.email)));
  const declined = mine.filter(i => i.status === 'declined');
  let needs = 0, waiting = 0, byHand = 0, ok = 0; const follow = new Set(), waitNames = new Set();
  for (const e of coming) {
    const em = emailsOf(e).map(lower), nm = names(e);
    if (!em.length && !nm.length) {
      const inv = open.filter(i => forSession(i, e));
      if (inv.length) { waiting++; inv.forEach(i => waitNames.add(String(i.name).split(' ')[0])); } else needs++;
      continue;
    }
    // named: confirmed when they said yes here, or were added by hand and are fully set up (agreement signed, profile with a bio and headshot)
    const who = em.length ? em : nm.map(() => '');
    const owed = who.filter(x => { if (x && agreed.has(x)) return false; const p = byEmail.get(x); return !(x && signed.has(x) && p?.bio && p?.photo_url); });
    if (owed.length) { byHand++; owed.forEach(x => follow.add(x || 'no-email')); } else ok++;
  }
  const total = coming.length;
  const state = needs ? 'needs_teacher' : waiting ? 'invited_waiting' : byHand ? 'added_by_hand' : 'confirmed';
  const note = {
    needs_teacher: declined.length && needs === total ? `${declined[0].name.split(' ')[0]} declined` : needs === total ? 'No teacher named' : `${needs} of ${total} session${total === 1 ? '' : 's'} need a teacher`,
    invited_waiting: `Invited ${list([...waitNames])}, waiting for a reply${needs ? ` · ${needs} still open` : ''}`,
    added_by_hand: `Entered in Programming, never invited here: ${follow.size} ${follow.size === 1 ? 'hasn’t' : 'haven’t'} had onboarding or materials`,
    confirmed: total > 1 ? 'Every session has a teacher, all set up' : 'Teacher set up',
  }[state];
  return { state, ...STATES[state], note, open: needs, waiting, total, followUp: [...follow] };
}

// The chips above the list: how many programs are in each state
export const summarize = list_ => Object.fromEntries(Object.keys(STATES).map(k => [k, list_.filter(s => s?.state === k).length]));

// ---- Matching typed names to teacher records (the one-time review list: never guess silently) ----
const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
function lev(a, b) { const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]); for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; }
// → [{ name, sessions, matched: {email,name} | null, candidates: [{email,name,why}] }]: exact matches come back matched; the rest need a person to look
export function matchNames(events, profiles, today) {
  const by = new Map();
  for (const e of events) {
    if (/cancel/i.test(e.status || '') || (e.end_date || e.date) < today) continue;
    const em = emailsOf(e);
    // a session whose names all have emails is already linked
    names(e).forEach((n, i) => { if (em[i] || em.length >= names(e).length) return; { const g = by.get(fold(n)); by.set(fold(n), { name: g?.name || n, sessions: [...(g?.sessions || []), e.sched_id] }); } });
  }
  const pf = profiles.filter(p => p.name || p.preferred_name);
  return [...by.values()].map(g => {
    const f = fold(g.name), exact = pf.filter(p => [p.name, p.preferred_name].some(x => fold(x) === f));
    if (exact.length === 1) return { ...g, matched: { email: lower(exact[0].email), name: exact[0].name }, candidates: [] };
    const cands = pf.map(p => { const pn = fold(p.name), last = f.split(' ').pop(), plast = pn.split(' ').pop();
      const why = exact.includes(p) ? 'same name' : lev(f, pn) <= 2 ? 'spelled almost the same' : last.length > 2 && last === plast ? 'same surname' : f.split(' ')[0] === pn.split(' ')[0] && f.split(' ')[0].length > 3 ? 'same first name' : '';
      return why && { email: lower(p.email), name: p.name, why }; }).filter(Boolean).slice(0, 4);
    return { ...g, matched: null, candidates: cands };
  }).sort((a, b) => a.name.localeCompare(b.name));
}
