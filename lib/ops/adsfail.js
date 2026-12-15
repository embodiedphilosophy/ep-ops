// The pay-what-you-can fail-early rule (from the Meta ads strategy doc). On a campaign's 8th morning it has failed if
// every ad set is already paused, or its 7-day return is under 1.2× after $75 has been spent. A failed campaign is
// paused and every later pay-what-you-can slot moves a week earlier, in the same order. Pure rules; the run is in adsproposals.js.
import { toCampaign } from './adscalendar';

export const MIN_SPEND = 75, MIN_RETURN = 1.2;
export const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const money = n => `$${Math.round(n * 100) / 100}`.replace(/\.0+$/, '');

// Due for its day-8 check: a running pay-what-you-can campaign from its 8th morning on, until it ends
export const dayEightDue = (c, today) => c.kind === 'pwyc' && c.status === 'running' && !!c.starts && today >= addDays(c.starts, 7) && (!c.ends || today <= c.ends);

// adsets: [{ status }] from Meta; insights: { spend, value } for the last 7 days → { failed, why, spend, ret }
export function judge({ adsets, insights }) {
  const spend = Number(insights?.spend || 0), value = Number(insights?.value || 0), ret = spend ? value / spend : 0;
  const allPaused = adsets.length > 0 && adsets.every(a => String(a.status).toUpperCase().includes('PAUSED'));
  if (allPaused) return { failed: true, why: 'Every ad set is already paused.', spend, ret };
  if (spend >= MIN_SPEND && ret < MIN_RETURN) return { failed: true, why: `It returned ${ret.toFixed(2)}× on ${money(spend)} in 7 days, under ${MIN_RETURN}×.`, spend, ret };
  if (spend < MIN_SPEND) return { failed: false, why: `Spent ${money(spend)} so far, under the ${money(MIN_SPEND)} needed to judge it, so it runs on.`, spend, ret };
  return { failed: false, why: `It returned ${ret.toFixed(2)}× on ${money(spend)} in 7 days, so it runs the full two weeks.`, spend, ret };
}

// What approving does. rows: [{ row, values }] of the Ads Schedule; windowRows: [{ row, values }] of Site PWYC Windows.
// Later pay-what-you-can slots (not yet started) move 7 days earlier; the failed one ends today. → { failed, shifts, windows }
export function planShift(rows, failedRow, today, windowRows = []) {
  const all = rows.map(r => toCampaign(r.values || r, r.row));
  const f = all.find(c => c.row === failedRow);
  if (!f || f.kind !== 'pwyc') throw new Error('That isn’t a pay-what-you-can campaign on the schedule.');
  const later = all.filter(c => c.kind === 'pwyc' && c.row !== f.row && c.starts > f.starts && ['planned', 'built'].includes(c.status)).sort((a, b) => a.starts.localeCompare(b.starts));
  const shifts = later.map(c => ({ row: c.row, campaign: c.campaign, slug: c.slug, metaId: c.metaId, from: { starts: c.starts, ends: c.ends }, to: { starts: addDays(c.starts, -7), ends: c.ends ? addDays(c.ends, -7) : '' } }));
  // The order never changes, and nothing lands on top of the one before it
  shifts.forEach((s, i) => { if (i && s.to.starts <= shifts[i - 1].to.ends) throw new Error('The new dates would overlap.'); });
  const win = (slug, starts) => windowRows.find(w => String(w.values.slug).trim().toLowerCase() === slug && String(w.values.starts).trim() === starts);
  const windows = [];
  const lastDay = [f.ends && f.ends < today ? f.ends : today, f.starts].sort().pop(); // never before its own first day
  const fw = win(f.slug, f.starts);
  if (fw && fw.values.ends > lastDay) windows.push({ row: fw.row, campaign: f.campaign, from: { ends: fw.values.ends }, to: { ends: lastDay } });
  for (const s of shifts) { const w = win(s.slug, s.from.starts); if (w) windows.push({ row: w.row, campaign: s.campaign, from: { starts: w.values.starts, ends: w.values.ends }, to: s.to }); }
  return { failed: { row: f.row, campaign: f.campaign, slug: f.slug, metaId: f.metaId, from: { ends: f.ends }, to: { ends: lastDay } }, shifts, windows };
}

// Meta's times are exact moments. Moving one by whole days keeps its New York clock time (so a 00:00 start stays at midnight across the March clock change).
const ET = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const wall = ms => Object.fromEntries(ET.formatToParts(new Date(ms)).filter(p => p.type !== 'literal').map(p => [p.type, Number(p.value)]));
export function shiftMoment(iso, days) {
  const t = Date.parse(String(iso || '').replace(/([+-]\d\d)(\d\d)$/, '$1:$2'));
  if (!Number.isFinite(t)) return '';
  const w = wall(t), as = Date.UTC(w.year, w.month - 1, w.day + days, w.hour, w.minute, w.second);   // the same clock time, days earlier/later, read as if it were UTC
  let guess = as + (t - Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second));          // first guess: keep the old offset
  const g = wall(guess), off = Date.UTC(g.year, g.month - 1, g.day, g.hour, g.minute, g.second) - guess;
  guess = as - off;                                                                                   // correct for the offset on the new day
  return new Date(guess).toISOString();
}
