// The Scaffolding on the Master Schedule calendar (17 Dec 2026): every Sunday the newsletter goes out, and the Friday
// before it, when the issue must be written and finished. Upcoming Sundays show even before the Thursday cron makes
// their row ("Not started"); past Sundays show only if they have a row. The Friday item carries a ! within a week of it
// while the issue still has blanks (the same blanks lib/scaffolding.js marks [NEEDS CONTENT]). Both open that issue's editor in a
// pop-up (issue = its Sunday; programs/EmailPop.js).
import { buildIssue, nextSunday, addDays } from '../scaffolding';

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const nice = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });
const AFTER = { Sent: 'Sent', Scheduled: 'Scheduled in Kit', 'In Kit': 'Draft built in Kit', Skipped: 'Skipped', Draft: 'Being written in Ops' };

// list: numberIssues() output. → calendar items for the 'scaffolding' layer
export function scaffoldingItems(list, today, { back = 35, ahead = 182 } = {}) {
  const from = addDays(today, -back), to = addDays(today, ahead), week = addDays(today, 7);
  const byDate = new Map(list.filter(i => ISO.test(i.send_date)).map(i => [i.send_date, i]));
  const sundays = new Set([...byDate.keys()].filter(d => d >= from && d <= to));
  for (let d = nextSunday(today); d <= to; d = addDays(d, 7)) sundays.add(d);
  const items = [];
  for (const sun of [...sundays].sort()) {
    const i = byDate.get(sun), fri = addDays(sun, -2), href = `/ops/scaffolding?date=${sun}`;
    const state = i?.state || 'Not started';
    const gaps = i ? buildIssue({ ...(i.raw || {}), send_date: sun }, []).gaps : ['the whole issue'];
    const settled = ['Sent', 'Scheduled', 'In Kit', 'Skipped'].includes(state);
    const finished = settled || !gaps.length;
    const warn = [];
    if (!finished && fri <= week) {
      warn.push(fri < today ? `Its Friday deadline has passed` : fri === today ? 'Due today' : `Due ${nice(fri)}`);
      warn.push(i ? `Still needs: ${gaps.join(', ')}` : 'Not started yet');
    }
    items.push({ id: `nl-due-${sun}`, layer: 'scaffolding', date: fri, title: 'Scaffolding due',
      sub: [`For ${nice(sun)}`, finished ? (settled ? AFTER[state] : 'Written, ready to build in Kit') : i ? `Needs: ${gaps.join(', ')}` : 'Not started'].join(' · '),
      href, issue: sun, done: finished && state !== 'Skipped', warn, kit: i?.kit_url || '' });
    items.push({ id: `nl-send-${sun}`, layer: 'scaffolding', date: sun, title: `Scaffolding sends${i?.number ? ` · No. ${i.number}` : ''}`,
      sub: AFTER[state] || 'Not started', href, issue: sun, done: state === 'Sent', kit: i?.kit_url || '' });
  }
  return items;
}
