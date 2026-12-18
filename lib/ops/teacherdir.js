// Teachers › Directory (I5): one record per person who teaches with EP. Their sessions come straight from Programs (the Schedule, by the email on the
// session), their invitations from Faculty Invitations, their set-up from the Teachers tab. Nothing is stored here, so nothing can drift: change a
// session in Programs or a bio on the Teachers tab and this page follows. Pure: the page passes the data in, so the rules run on their own.
import { statusFor, lower } from './teacherstatus.js';

const emailsOf = e => [...new Set(String(e.teacher_host_emails || '').split(/[,;\s]+/).map(lower).filter(x => x.includes('@')))];
const keyOf = e => (e.series && e.track !== 'MM' ? `series:${e.series}` : `event:${e.sched_id}`);
const stem = t => String(t || '').split(/[:—–]/)[0].replace(/\s+(wk\s*)?\d+$/i, '').trim();
const MON = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
export const rangeOf = (a, b) => { if (!b || a === b) return MON(a); const [da, ma] = MON(a).split(' '), [db, mb] = MON(b).split(' '); return ma === mb ? `${da}–${db} ${mb}` : `${MON(a)} – ${MON(b)}`; };
export const initials = n => String(n || '?').split(/\s+/).filter(w => /^[A-Za-zĀ-ž]/.test(w) && !/^\[/.test(w)).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
const long = d => d ? new Date(String(d).slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '';

export const FILTERS = [['all', 'Everyone'], ['follow', 'Follow-up due'], ['waiting', 'Invited, waiting'], ['set', 'All set']];
const WORD = { follow: 'Follow-up due', waiting: 'Invited · waiting', set: 'All set', none: 'No sessions' };

// → [{ key, email, name, initials, group: follow|waiting|set|none, word, next: 'Next: …' | 'Nothing scheduled', programs: [...], invites: [...], setup: [...] }]
export function teacherCards(cal, { invites = [], profiles = [], contacts = [], signed = new Set(), today }) {
  const people = new Map();
  const get = (email, name) => { const k = lower(email) || `name:${lower(name)}`; if (!people.has(k)) people.set(k, { key: k, email: lower(email), name: name || '', events: [] }); return people.get(k); };
  for (const p of profiles) if (p.email && String(p.hidden).toUpperCase() !== 'TRUE' && !/\b(test|demo|dummy)\b/i.test(p.name || '')) get(p.email, p.name).profile = p;
  for (const c of contacts) if (c.email && c.name) { const t = get(c.email, c.name); t.contact = c; if (!t.name) t.name = c.name; } // added by hand (lib/ops/teachercontacts.js)
  for (const e of cal) {
    if (!e.sched_id || /cancel/i.test(e.status || '') || (e.end_date || e.date) < today) continue;
    { const ems = emailsOf(e); for (const em of ems) { const t = get(em, ''); if (!t.name && ems.length === 1 && e.teachers && !/[,&]| and /.test(e.teachers)) t.name = String(e.teachers).trim(); t.events.push(e); } }
  }
  const out = [];
  for (const t of people.values()) {
    const p = t.profile || {}, name = p.name || t.name || t.email;
    if (!name || (!t.profile && !t.contact && !t.events.length)) continue;
    const by = new Map(); for (const e of t.events) by.set(keyOf(e), [...(by.get(keyOf(e)) || []), e]);
    const programs = [...by.entries()].map(([key, evs]) => {
      evs.sort((a, b) => a.date.localeCompare(b.date));
      const s = statusFor({ events: evs }, { invites, profiles, signed, today }), last = evs[evs.length - 1];
      return { key, title: (evs[0].series && evs[0].program_name) || stem(evs[0].public_title || evs[0].title) || evs[0].title, start: evs[0].date, when: rangeOf(evs[0].date, last.end_date || last.date),
        sessions: evs.length, confirmed: s?.state === 'confirmed', href: `/ops/programs/${encodeURIComponent(evs[0].series && evs[0].track !== 'MM' ? evs[0].series : evs[0].sched_id)}` };
    }).sort((a, b) => a.start.localeCompare(b.start));
    const mine = invites.filter(i => lower(i.email) === t.email && !['cancelled', 'draft', 'held'].includes(i.status));
    const waiting = mine.some(i => ['sent', 'asked'].includes(i.status)), owed = programs.some(x => !x.confirmed);
    const group = owed ? 'follow' : waiting ? 'waiting' : programs.length ? 'set' : 'none';
    const signedOk = signed.has?.(t.email), onboarded = !!p.onboarded_on, bio = !!p.bio && !!p.photo_url;
    out.push({ key: t.key, email: t.email, name, initials: initials(name), role: p.role || '', added: t.contact ? String(t.contact.added_at || '').slice(0, 10) : '', group, word: WORD[group], programs,
      next: programs[0] ? `Next: ${programs[0].title} · ${programs[0].when}` : 'Nothing scheduled',
      invites: mine.sort((a, b) => String(b.created_at).localeCompare(a.created_at)).map(i => ({ id: i.id, title: i.offering_title || i.offering, status: i.status,
        text: i.status === 'asked' ? `Written to ${long(i.created_at)}` : i.status === 'sent' ? `Invited ${long(i.offered_at || i.created_at)}` : i.status === 'declined' ? `Declined${i.responded_at ? ' on ' + long(i.responded_at) : ''}` : `Said yes${i.responded_at ? ' on ' + long(i.responded_at) : ''}` })),
      setup: [{ label: 'Onboarding', done: onboarded, text: onboarded ? 'Done' : 'Not yet' }, { label: 'Teaching agreement', done: !!signedOk, text: signedOk ? 'Signed' : 'Not signed' },
        { label: 'Bio & headshot', done: bio, text: bio ? 'Current' : !p.bio && !p.photo_url ? 'Missing' : !p.bio ? 'Bio missing' : 'Headshot missing' }] });
  }
  const rank = { follow: 0, waiting: 1, set: 2, none: 3 };
  return out.sort((a, b) => (a.programs[0]?.start || '9').localeCompare(b.programs[0]?.start || '9') || a.name.localeCompare(b.name)).sort((a, b) => (a.group === 'none') - (b.group === 'none'));
}
export const counts = cards => ({ all: cards.length, ...Object.fromEntries(['follow', 'waiting', 'set'].map(k => [k, cards.filter(c => c.group === k).length])) });
