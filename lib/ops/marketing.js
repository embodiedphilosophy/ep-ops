// Marketing (Dec 17 2026, Jake's "Marketing portal redesign" canvas): the pure rules behind Marketing Calendar, Email Promotions,
// Ad Campaigns and Performance. No network here: the pages read Kit, the calendar and the Ads Schedule tab and hand the rows in.
// Tested by scripts/ops-test/marketing.mjs.

const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const pad = n => String(n).padStart(2, '0');
export const addDays = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const dayDiff = (a, b) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 864e5);
const valid = (y, m, d) => { const x = new Date(Date.UTC(y, m - 1, d)); return x.getUTCMonth() === m - 1 && x.getUTCDate() === d; };

// The send date a Kit draft's note gives ("send Tue 5 Jan", "Mon Dec 14", "send Thu Jan 7 2027"). A draft has no date in Kit until
// someone schedules it, but the team writes the plan in its internal description. A date after the word "send" wins over any other;
// with no year, the one nearest today (from 60 days back) is taken. '' when the note names none.
export function plannedDateOf(text, today) {
  const s = String(text || '');
  const re = /(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?(?:\s+(20\d\d))?|(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?!\d)(?:,?\s+(20\d\d))?/gi;
  const found = [];
  for (const m of s.matchAll(re)) {
    const day = Number(m[1] || m[5]), mon = MON[String(m[2] || m[4]).toLowerCase()], year = Number(m[3] || m[6]) || 0;
    if (!mon || !day) continue;
    found.push({ at: m.index, day, mon, year });
  }
  if (!found.length) return '';
  const send = s.search(/\bsend\b/i);
  const pick = (send >= 0 && found.find(f => f.at > send)) || found[0];
  const ty = Number(today.slice(0, 4));
  const years = pick.year ? [pick.year] : [ty - 1, ty, ty + 1];
  const options = years.filter(y => valid(y, pick.mon, pick.day)).map(y => `${y}-${pad(pick.mon)}-${pad(pick.day)}`);
  if (!options.length) return '';
  if (pick.year) return options[0];
  return options.filter(d => dayDiff(d, today) >= -60).sort((a, b) => Math.abs(dayDiff(a, today)) - Math.abs(dayDiff(b, today)))[0] || '';
}

// What an email still needs before it can be scheduled, from the team's note ("CHECK: add teacher + time", "Jake to confirm …",
// "BEFORE SENDING: exclude …"). '' when the note asks for nothing.
export function needsOf(subject, text) {
  if (/\[needs content\]/i.test(subject || '')) return 'Its content';
  const m = String(text || '').match(/(?:check(?: before scheduling)?|before sending|jake to confirm|needs?)\s*:?\s+([^·\n]+)/i);
  if (!m) return '';
  const t = m[1].replace(/\s+/g, ' ').trim().replace(/[.;,]$/, '');
  if (!t) return '';
  const out = t.length > 70 ? `${t.slice(0, 68).trim()}…` : t;
  return out[0].toUpperCase() + out.slice(1);
}

// Email Promotions: every promotional email in Kit, in the three groups the page shows. `emails` is lib/ops/emailkit.js emailList().emails.
// Reminders (one hour before a session) and old drafts are counted, not listed: they are Program Design's and Kit tidying's.
export function emailGroups(emails, today) {
  const open = (emails || []).filter(x => !x.archived);
  const stale = x => (x.flags || []).includes('stale') || (x.flags || []).includes('duplicate');
  const promo = x => x.kind !== 'reminder' && !x.mm;
  const drafts = open.filter(x => x.state === 'draft' && promo(x) && !stale(x)).map(x => {
    const planned = plannedDateOf(`${x.description} ${x.subject}`, today);
    return { ...x, planned, needs: needsOf(x.subject, x.description), late: !!planned && planned < today };
  });
  const dated = drafts.filter(x => x.planned).sort((a, b) => a.planned.localeCompare(b.planned));
  const undated = drafts.filter(x => !x.planned).sort((a, b) => String(a.subject).localeCompare(String(b.subject)));
  const scheduled = open.filter(x => x.state === 'scheduled' && promo(x)).sort((a, b) => String(a.when).localeCompare(String(b.when)));
  const reminders = open.filter(x => x.state === 'scheduled' && !promo(x));
  const from = addDays(today, -30);
  const sent = open.filter(x => x.state === 'sent' && promo(x) && x.date >= from).sort((a, b) => String(b.when).localeCompare(String(a.when)));
  return { dated, undated, scheduled, reminders, sent, stale: open.filter(x => x.state === 'draft' && stale(x)).length };
}

// The programs and events that begin in a window, for the Marketing Calendar: each series (or title) once, on its first date, so a
// term of eight Wednesdays shows "begins" once. Meditation Mondays, internal and cancelled sessions are left out.
export function programStarts(events, from, to) {
  const first = new Map();
  for (const e of events || []) {
    if (!e?.date || /cancel/i.test(e.status || '') || /internal/i.test(e.audience || '') || String(e.track).toUpperCase() === 'MM') continue;
    const key = String(e.series || e.title || e.id).trim().toLowerCase();
    const have = first.get(key);
    if (!have || e.date < have.date) first.set(key, e);
  }
  return [...first.values()].filter(e => e.date >= from && e.date <= to).sort((a, b) => a.date.localeCompare(b.date))
    .map(e => ({ id: e.sched_id || e.id, title: e.title, date: e.date, track: e.track, series: !!e.series }));
}

// A month as weeks, Monday first: [[{ date, inMonth }…7]…]. month: 'YYYY-MM'.
export function monthWeeks(month) {
  const [y, m] = month.split('-').map(Number), first = `${y}-${pad(m)}-01`;
  const dow = new Date(`${first}T12:00:00Z`).getUTCDay(), start = addDays(first, -((dow + 6) % 7));
  const weeks = [];
  for (let d = start; weeks.length < 6; ) {
    const w = Array.from({ length: 7 }, (_, i) => { const date = addDays(d, i); return { date, inMonth: date.slice(0, 7) === month }; });
    if (!w.some(x => x.inMonth)) break;
    weeks.push(w); d = addDays(d, 7);
  }
  return weeks;
}
export const monthOf = (sp, today) => (/^\d{4}-\d{2}$/.test(String(sp || '')) ? String(sp) : today.slice(0, 7));
export const shiftMonth = (month, n) => { const [y, m] = month.split('-').map(Number), d = new Date(Date.UTC(y, m - 1 + n, 1)); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`; };
export const monthName = month => new Date(`${month}-01T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const lastOf = month => addDays(`${shiftMonth(month, 1)}-01`, -1);

// Campaign states, from the Ads Schedule's status column: running, or planned and not yet in Meta, or over
export const isRunning = c => String(c.status || '').toLowerCase() === 'running';
export const isPlanned = c => ['', 'planned', 'built'].includes(String(c.status || '').toLowerCase());
export const isBuilt = c => String(c.status || '').toLowerCase() === 'built' || !!String(c.metaId || c.meta_campaign_id || '').trim();

// The month strip on the Marketing Calendar: the campaigns that touch the month, each with its first and last day (1-based) inside it.
// `campaigns`: lib/ops/adscalendar.js toCampaign() rows. Grouped into the three lanes the Ad Campaigns page uses.
export const STRIP_LANES = [['Always on', ['quiz', 'pass', 'wisdom']], ['Pay what you can', ['pwyc']], ['Moments', ['resolution', 'enrolment', 'retreat', 'event', 'retarget', 'other']]];
export function monthStrip(campaigns, month) {
  const from = `${month}-01`, to = lastOf(month), days = Number(to.slice(8));
  const touching = (campaigns || []).filter(c => c.campaign && !/^(ended|stopped)$/i.test(c.status || '') && (!c.ends || c.ends >= from) && (!c.starts || c.starts <= to) && (c.starts || c.ends || isRunning(c)));
  return { days, lanes: STRIP_LANES.map(([name, kinds]) => {
    const ends = [], bars = [];   // bars that overlap in time go on separate lines of the lane
    for (const c of touching.filter(x => kinds.includes(x.kind)).sort((x, y) => (x.starts || '').localeCompare(y.starts || ''))) {
      const a = c.starts && c.starts > from ? Number(c.starts.slice(8)) : 1, b = c.ends && c.ends < to ? Number(c.ends.slice(8)) : days;
      let line = ends.findIndex(e => e < a); if (line < 0) line = ends.length;
      ends[line] = b;
      bars.push({ ...c, a, b, line, running: isRunning(c), more: !c.ends || c.ends > to });
    }
    return { name, lines: ends.length, bars };
  }).filter(l => l.bars.length) };
}

// Campaigns starting soon that aren't in Meta yet, soonest first (the Ad Campaigns "Coming up" cards and the calendar's count)
export const comingUp = (campaigns, today, n = 4) => (campaigns || [])
  .filter(c => c.campaign && c.starts && c.starts >= today && isPlanned(c))
  .sort((a, b) => a.starts.localeCompare(b.starts)).slice(0, n);
export const notBuiltBy = (campaigns, today, days) => (campaigns || [])
  .filter(c => c.campaign && c.starts && c.starts <= addDays(today, days) && isPlanned(c) && !isBuilt(c) && (!c.ends || c.ends >= today));

// What a campaign needs before it starts: real facts from its row, each done or not. Nothing is guessed: a page that isn't named is
// "not set". windows: the Site PWYC Windows rows (the website switches a course to pay what you can inside its window).
export function needsFor(c, windows = []) {
  const win = (windows || []).find(w => String(w.slug || '').trim() && String(w.slug).trim() === String(c.slug || '').trim() && /^(true|yes|)$/i.test(String(w.publish ?? 'TRUE').trim()));
  const winOk = !!win && (!c.starts || String(win.starts) === c.starts) && (!c.ends || String(win.ends) === c.ends);
  return [
    { key: 'page', text: c.landing || c.slug ? 'Landing page named' : 'Landing page not named yet', done: !!(c.landing || c.slug) },
    c.kind === 'pwyc' && { key: 'price', text: winOk ? `Pay what you can ${shortDay(c.starts)} to ${shortDay(c.ends)}` : win ? 'Pay-what-you-can window has other dates' : 'No pay-what-you-can window yet', done: winOk },
    { key: 'meta', text: isBuilt(c) ? 'Built in Meta, waiting for its day' : 'Not built in Meta yet', done: isBuilt(c) },
    c.feeds && { key: 'feeds', text: `Leads on to ${c.feeds}`, done: true, info: true },
  ].filter(Boolean);
}
export const shortDay = iso => (iso ? new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '…');

// "Past ads say": the What works finding that fits a campaign best. A finding about the same topic (a word of the campaign's name in the
// finding's group), else one about daily budget, else the strongest. `findings`: lib/ops/adshistory.js historyView().working.
const SMALL = new Set(['the', 'and', 'with', 'from', 'pwyc', 'course', 'lecture', 'school', 'term', 'enrolment', 'campaign', 'what', 'your']);
export function hintFor(c, findings) {
  const list = (findings || []).filter(f => f && (f.text || f.label));
  if (!list.length) return null;
  const words = String(c.campaign || '').toLowerCase().split(/[^a-zāīūṛṝḷṅñṭḍṇśṣḥṃ]+/).filter(w => w.length > 3 && !SMALL.has(w));
  const label = f => String(f.label || f.text || '').toLowerCase();
  return list.find(f => words.some(w => label(f).includes(w))) || list.find(f => /a day/.test(label(f))) || list[0];
}

// Performance: a plain sentence on whole-list sends against small, targeted ones, from Kit's own totals. null when there aren't both.
export function emailLesson(stats) {
  const rate = (xs, k) => xs.reduce((t, x) => t + x[k], 0) / Math.max(1, xs.reduce((t, x) => t + x.recipients, 0));
  const big = (stats || []).filter(x => x.recipients >= 10000), small = (stats || []).filter(x => x.recipients >= 50 && x.recipients < 2000);
  if (!big.length || !small.length) return null;
  const best = [...small].sort((a, b) => b.clicks / b.recipients - a.clicks / a.recipients)[0];
  return { bigOpen: rate(big, 'opens'), bigClick: rate(big, 'clicks'), bigCount: big.length, best, bestClick: best.clicks / best.recipients };
}
export const pct = (x, d = 1) => (x == null || !isFinite(x) ? '—' : `${(x * 100).toFixed(x * 100 < 1 && x > 0 ? 2 : d)}%`);
