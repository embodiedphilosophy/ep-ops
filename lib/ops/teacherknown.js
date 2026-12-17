// Program Design › Teachers (Jacob, 17 Dec 2026): what is already known about who teaches each event, before any 1st, 2nd or 3rd choice is needed.
// From the schedule (the event's Teachers & Hosts), the faculty plan's lecture board (placed on that date, or offered it) and the invitations
// for that event. Pure. → { [sid]: { on: [names], placed: { name, topic, status } | null, offered: [{ name, topic }] } }
import { namesOf } from './addressbook';

const STATUS = { asked: 'written to', sent: 'invited', accepted: 'said yes', signed: 'signed', declined: 'said no', expired: 'no answer in time' };
export function knownTeachers({ events = [], board = [], invites = [] } = {}) {
  const out = {};
  for (const e of events) {
    const row = board.find(r => r.session === e.sid);
    const inv = n => invites.filter(i => i.offering === `event:${e.sid}` && String(i.name || '').toLowerCase() === String(n || '').toLowerCase() && i.status !== 'cancelled')
      .sort((a, b) => String(b.created_at).localeCompare(a.created_at))[0];
    const placed = row?.placed ? { name: row.placed.name, topic: row.placed.topic || '', status: STATUS[inv(row.placed.name)?.status] || 'placed in the plan' } : null;
    const on = namesOf(e.teachers);
    const offered = (row?.offered || []).filter(o => !o.placedElsewhere && o.name !== placed?.name).map(o => ({ name: o.name, topic: o.topic || '' }));
    if (on.length || placed || offered.length) out[e.sid] = { on, placed, offered };
  }
  return out;
}
// Settled: someone is on the event, or placed and has said yes
export const settled = k => !!k && (k.on.length > 0 || ['said yes', 'signed'].includes(k.placed?.status));
