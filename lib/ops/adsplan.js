// What an ads switch starts from, worked out from the launch alone (no database, no Meta), so the launch wizard on screen and the server agree.
// The launch's playbooks carry no ads settings, so the starting budget by playbook is here; it is edited on the campaign afterwards.
const BUDGET_BY_PLAYBOOK = { 'PB-chitheads': 3000, 'PB-lecture': 4000, 'PB-special': 6000, 'PB-course': 5000, 'PB-workshop': 5000, 'PB-wisdom': 6000, 'PB-ss-term': 10000,
  'PB-enrol': 10000, 'PB-event': 5000, 'PB-countdown': 6000, 'PB-festival': 5000, 'PB-offer': 5500 };  // the last five: retired playbooks, kept for launches made from them   // cents a day (a targeting test spreads it over 5 ad sets)
export const startingBudget = (playbookId, structure) => structure === 'advantage' ? 6000 : (BUDGET_BY_PLAYBOOK[playbookId] || 5000);

const addDays = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const ok = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
// Start and end come from the launch's key dates: doors open and doors close when it has them, else two weeks before the day, to the day
export function adDates(dates) {
  const d = dates || {}, start = ok(d.open) ? d.open : ok(d.event) ? addDays(d.event, -14) : '', end = ok(d.close) ? d.close : ok(d.event) ? d.event : ok(d.term) ? d.term : '';
  return { start_date: start, end_date: end };
}

// The morning rules start from these (the handoff's: return 1.5×, cost per lead $1.50), then are edited on the campaign. Y = raise_threshold, Z = off_threshold.
export const RULE_DEFAULTS = {
  Purchase: { metric: 'roas', raise_threshold: 1.5, off_threshold: 1.2 }, Lead: { metric: 'cpl', raise_threshold: 1.5, off_threshold: 2.5 },
};

// The launch a relaunch should follow: the program's newest launch (this campaign's own launch included, in case its dates moved) that starts after this campaign ended
// and has not already finished. → { launch, dates } or null
export function newerLaunch(c, launch, all, now = today()) {
  const after = c.end_date || c.start_date || now;
  const found = all.filter(l => l.id === launch.id || (launch.event_id && l.event_id === launch.event_id))
    .map(l => ({ launch: l, dates: adDates(l.dates) }))
    .filter(x => x.dates.start_date && x.dates.start_date > after && (!x.dates.end_date || x.dates.end_date >= now))
    .sort((a, b) => a.dates.start_date.localeCompare(b.dates.start_date));
  return found[0] || null;
}

