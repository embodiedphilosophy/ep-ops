// What "New launch" on a program's Launch tab starts with, so staff check details instead of typing them again.
// Pure: given the program's sessions (sorted by date), the whole Master Schedule and today, it returns the wizard's
// starting values plus a plain list of what was filled in and what is still missing.
import { SUGGESTED } from './launches';

const addDays = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
// The kind a launch is saved with: its playbook's name
const KIND = { 'PB-chitheads': 'CHITHEADS Live Interview', 'PB-lecture': 'One-off Lecture', 'PB-special': 'Special Event', 'PB-course': 'Course', 'PB-workshop': 'Weekend Workshop', 'PB-wisdom': 'Wisdom School Launch', 'PB-ss-term': 'Sādhana School Term' };
const nice = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

// { title, group, track, sessions, full, today, evId } → { name, kind, event_id, playbook_id, dates, landing_url, tag_name, filled, unfilled }
export function launchPrefill({ title, group, track = '', sessions, full = [], today, evId }) {
  const all = sessions.filter(e => e?.date), upcoming = all.filter(e => e.date >= today), next = upcoming[0] || all[0];
  const start = all[0]?.date || '';
  const filled = [], unfilled = [];
  const out = { name: title, kind: '', event_id: next ? evId(next) : '', playbook_id: '', dates: {}, landing_url: '', tag_name: '' };
  if (!start) return { ...out, filled, unfilled: ['the dates'] };

  // Which of the seven playbooks fits (a launch Jake already listed for this moment wins, e.g. Enrollment · Winter 2027)
  const listed = SUGGESTED.find(s => (s.match && s.match.test(title)) || s.dates.term === start || s.dates.event === start);
  const many = all.length > 1;
  const pick = listed?.playbook_id
    || (/chitheads/i.test(title) ? 'PB-chitheads'
    : /navar[aā]tr|festival|meditation resolution|special/i.test(title) ? 'PB-special'
    : group === 'sadhana' && many ? 'PB-ss-term'
    : group === 'wisdom' && many ? 'PB-wisdom'
    : track === 'SSWW' || /workshop|weekend/i.test(title) ? 'PB-workshop'
    : many ? 'PB-course' : 'PB-lecture');
  out.playbook_id = pick; out.kind = KIND[pick];

  if (pick === 'PB-ss-term') {
    // Doors open: the listed date, else the latest "ENROLLMENT OPENS" on the Master Schedule in the 90 days before the start
    const opens = full.filter(e => /enrol+ment opens/i.test(e.title || '') && e.date < start && e.date >= addDays(start, -90)).sort((a, b) => b.date.localeCompare(a.date))[0];
    const open = listed?.dates.open || opens?.date || '';
    const close = listed?.dates.close || addDays(start, -1);
    out.dates = { term: start, close, ...(open ? { open } : {}) };
    filled.push(`Term starts ${nice(start)} (the first session)`);
    filled.push(`Doors close ${nice(close)}${listed?.dates.close ? '' : ' (the day before the first session)'}`);
    if (open) filled.push(`Doors open ${nice(open)}${opens && !listed?.dates.open ? ' (from “Enrollment opens” on the Master Schedule)' : ''}`);
    else unfilled.push('the date doors open');
  } else {
    out.dates = { event: start };
    filled.push(`${pick === 'PB-wisdom' || pick === 'PB-course' ? 'First session' : pick === 'PB-lecture' ? 'The lecture' : pick === 'PB-chitheads' ? 'The interview' : 'First day'}: ${nice(start)}`);
    if (pick === 'PB-wisdom') { if (listed?.dates.open) { out.dates.open = listed.dates.open; filled.push(`Launch day ${nice(listed.dates.open)}`); } else unfilled.push('the launch day'); }
  }
  const enrol = ['PB-ss-term', 'PB-wisdom', 'PB-course', 'PB-workshop'].includes(pick);

  // Landing page: the sign-up link the sessions already carry
  const link = all.map(e => e.open_url || e.registration_url).find(Boolean) || '';
  if (link) { out.landing_url = link; filled.push(`Landing page: ${link}`); } else unfilled.push('the landing page link');

  // Enrolment tag: the program's own Enrolled Tag, else a new one named after it (made in Kit only when the launch is created)
  const tag = all.flatMap(e => e.enrolled_tags || [])[0];
  if (tag) { out.tag_name = tag; filled.push(`Enrolment tag in Kit: ${tag}`); }
  else if (enrol) { out.tag_name = `Enrolled · ${title}`; filled.push(`Enrolment tag in Kit: Enrolled · ${title} (new)`); }

  filled.unshift(`Name, and the “${out.kind}” playbook`);
  return { ...out, filled, unfilled };
}
