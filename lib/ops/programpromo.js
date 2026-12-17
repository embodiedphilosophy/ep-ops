// Program Design › Promotion for a program with no sessions of its own (Wisdom School 2027): everything already planned to promote it, in one
// place. Its emails from the Email Plan (an email for one of its events, or filed under a section named for the program), and for each dated
// lecture the two ad campaigns Ops plans (the 14 days before it; 7 days of retargeting after, lib/ops/adsdrafts.js), with what the Ads Schedule
// holds for them. Pure; nothing is written.
const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const lower = s => String(s || '').trim().toLowerCase();

export function promoOf({ title = '', events = [], plan = [], ads = [] } = {}) {
  const sids = new Set(events.map(e => String(e.sid).toUpperCase())), t = lower(title), lead = t.split(':')[0].trim();
  // a section is the program's when it starts with its title, or with the title's lead and a dot ("Wisdom School 2027 · Past students return")
  const ours = step => !!t && (lower(step).startsWith(t) || (!!lead && lead !== t && lower(step).startsWith(`${lead} ·`)));
  const emails = plan.filter(v => v.id && v.status !== 'Not needed' && ((v.event_id && sids.has(String(v.event_id).toUpperCase())) || ours(v.step)))
    .map(v => ({ id: v.id, date: v.planned_date || '', subject: v.subject || '(no subject)', status: v.status || 'Draft', step: v.step || '', note: v.note || '', kit_id: v.kit_id || '', event_id: v.event_id || '' }))
    .sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
  const lectures = events.filter(e => e.date && !/pathway|course/i.test(`${e.kindId || ''} ${e.kind || ''}`)).sort((a, b) => a.date.localeCompare(b.date));
  const find = (kind, key, val) => ads.find(a => lower(a.kind) === kind && a[key] === val);
  const campaigns = lectures.map(e => {
    const main = find('wisdom', 'ends', e.date), re = find('retarget', 'starts', addDays(e.date, 1));
    return { sid: e.sid, title: e.title, date: e.date,
      main: { starts: addDays(e.date, -14), ends: e.date, status: main?.status || '', campaign: main?.campaign || '' },
      retarget: { starts: addDays(e.date, 1), ends: addDays(e.date, 7), status: re?.status || '', campaign: re?.campaign || '' } };
  });
  return { emails, campaigns };
}
