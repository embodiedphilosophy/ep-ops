// "Jake is away" and the week's standing duties, as plain functions (no imports, so scripts/ops-test/away.mjs can run them on their own).

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const iso = d => d.toISOString().slice(0, 10);
const at = s => new Date(`${s}T12:00:00Z`);
export const addDays = (s, n) => iso(new Date(at(s).getTime() + n * 864e5));
const nice = s => at(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const yes = v => /^(true|yes|on|1)$/i.test(String(v || '').trim());

// The Away tab's one row → { on, text, ended, who, covering, rule }. "On" means the setting is switched on and today is inside it;
// ended = it was on and its last day has passed (the return briefing's cue to start nagging again).
// It stays on until the later of "until" and "possibly until", so a long leave doesn't quietly drop its banner.
export function awayState(row, today) {
  const r = row || {}, last = [r.until, r.possibly_until].filter(d => DATE.test(d || '')).sort().pop() || '';
  const started = !DATE.test(r.from || '') || r.from <= today;
  const set = yes(r.active) && !!String(r.who || '').trim();
  const on = set && started && (!last || last >= today), ended = set && !!last && last < today;
  const first = n => String(n || '').trim().split(/\s+/)[0], cov = String(r.covering || '').trim(), who = first(r.who);
  const until = DATE.test(r.until || '') ? ` until ${nice(r.until)}` : '', maybe = DATE.test(r.possibly_until || '') && r.possibly_until !== r.until ? `, possibly to ${nice(r.possibly_until)}` : '';
  const text = on ? `${who} is away${until}${until ? maybe : maybe.replace(/^, possibly/, ' until, possibly')}.${cov ? ` ${first(cov)} is covering. Questions go to ${first(cov)}.` : ''}` : '';
  return { on, ended, text, who: String(r.who || '').trim(), covering: cov, rule: String(r.rule || '').trim(), from: r.from || '', until: r.until || '', possibly_until: r.possibly_until || '' };
}

// When is a duty next due, on or after today? → 'YYYY-MM-DD' or null (no fixed day: "Weekly", or one whose date has passed)
export function dutyDate(day, today) {
  const d = String(day || '').trim().toLowerCase();
  if (!d) return null;
  if (DATE.test(d)) return d >= today ? d : null;
  if (/^daily|every day/.test(d)) return today;
  const FULL = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'], wk = FULL.findIndex((x, i) => d === x || d === DAYS[i] || d === `${DAYS[i]}.` || d === `${x}s`);
  if (wk >= 0) { const cur = at(today).getUTCDay(); return addDays(today, (wk - cur + 7) % 7); }
  const [y, m] = today.split('-').map(Number), lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate(), eom = `${y}-${String(m).padStart(2, '0')}-${lastDay}`;
  if (/month.?end|end of (the )?month/.test(d)) return eom;
  if (/last week of (the )?month/.test(d)) { const from = addDays(eom, -6); return today >= from ? today : from; }
  const a = d.match(/^([a-z]{3})[a-z]*\.?\s+(\d{1,2})$/), b = d.match(/^(\d{1,2})\s+([a-z]{3})[a-z]*$/);
  const mon = a ? MONTHS.indexOf(a[1]) : b ? MONTHS.indexOf(b[2]) : -1, dom = a ? Number(a[2]) : b ? Number(b[1]) : 0;
  if (mon >= 0 && dom) { const t = `${y}-${String(mon + 1).padStart(2, '0')}-${String(dom).padStart(2, '0')}`; return t >= today ? t : `${y + 1}${t.slice(4)}`; }   // a date that has gone by this year comes round next year
  return null;
}

// The duties to show: active ones due in the next 5 weeks, plus those with no fixed day, soonest first.
// → [{ duty, day, owner, link, money, date, when, state }] with state 'today' | 'week' | 'later' | 'open'
export function weekDuties(list, today, { horizon = 35 } = {}) {
  const out = [];
  for (const r of list || []) {
    if (!String(r.duty || '').trim() || /^(no|false|0)$/i.test(String(r.active || '').trim())) continue;
    const date = dutyDate(r.day, today);
    if (date && date > addDays(today, horizon)) continue;
    const state = !date ? 'open' : date === today ? 'today' : date <= addDays(today, 6) ? 'week' : 'later';
    out.push({ duty: String(r.duty).trim(), day: String(r.day || '').trim(), owner: String(r.owner || '').trim(), link: String(r.link || '').trim(), money: yes(r.money), date, state,
      when: !date ? String(r.day || '').trim() || 'Any day' : state === 'today' ? 'Today' : at(date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }) });
  }
  const rank = { today: 0, week: 1, later: 2, open: 1.5 };
  return out.sort((a, b) => rank[a.state] - rank[b.state] || String(a.date || '9').localeCompare(String(b.date || '9')));
}

export const DUTY_COLS = ['duty', 'day', 'owner', 'link', 'active', 'money'];
// What the leave starts with (Jake's list, Dec 2026). Matt and the directors edit it in Settings → Team and roles → Standing duties.
export const DUTY_SEED = [
  { duty: 'Read the ad digest and check Ad Campaigns › Live in Meta', day: 'Monday', owner: 'Matt', link: '/ops/campaigns?view=live', active: 'TRUE' },
  { duty: 'Read the daily ad digest', day: 'Daily', owner: 'Matt', link: '/ops/campaigns?view=live', active: 'TRUE' },
  { duty: 'Scaffolding for Sunday is queued', day: 'Thursday', owner: 'Floss', link: '/ops/publish?view=newsletter', active: 'TRUE' },
  { duty: 'Weekly check-in (day and time to be confirmed)', day: 'Weekly', owner: 'Matt', link: '', active: 'TRUE' },
  { duty: 'Mentorship 1:1s happen (Mary, Tias, Nataraj)', day: 'Last week of the month', owner: 'Matt', link: '/ops/mentorship?view=one-to-ones', active: 'TRUE' },
  { duty: 'Finalize payroll and send it to Irene', day: 'Month end', owner: 'Matt', link: '/ops/business?view=payroll', active: 'TRUE', money: 'TRUE' },
  { duty: 'Way of the Waves balances due', day: 'Feb 15', owner: 'Matt', link: '/ops/programs', active: 'TRUE', money: 'TRUE' },
  { duty: 'Lodge payment (Irene)', day: 'Mar 1', owner: 'Irene', link: '/ops/business?view=payroll', active: 'TRUE', money: 'TRUE' },
];

