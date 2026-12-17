// The pay-what-you-can day-8 rules (from the Meta ads strategy doc; "run longer" added Dec 17 2026). On a campaign's 8th morning:
// - it has FAILED if every ad set is already paused, or its 7-day return is under 1.2× after $75 has been spent. A failed campaign is
//   paused and every later pay-what-you-can slot moves a week earlier, in the same order;
// - it is DOING WELL if its 7-day return is 1.5× or more after $75, with at least 3 sales. It runs a week longer (its window and its ads)
//   and every later slot moves a week later, in the same order.
// Pure rules; the run is in adsproposals.js.
import { toCampaign } from './adscalendar';

export const MIN_SPEND = 75, MIN_RETURN = 1.2, WIN_RETURN = 1.5, WIN_SALES = 3, EXTRA_DAYS = 7;
export const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const money = n => `$${Math.round(n * 100) / 100}`.replace(/\.0+$/, '');

// Due for its day-8 check: a running pay-what-you-can campaign from its 8th morning on, until it ends
export const dayEightDue = (c, today) => c.kind === 'pwyc' && c.status === 'running' && !!c.starts && today >= addDays(c.starts, 7) && (!c.ends || today <= c.ends);

// adsets: [{ status }] from Meta; insights: { spend, value, purchases? } for the last 7 days → { failed, won, why, spend, ret }
export function judge({ adsets, insights }) {
  const spend = Number(insights?.spend || 0), value = Number(insights?.value || 0), ret = spend ? value / spend : 0;
  const sales = insights?.purchases == null ? null : Number(insights.purchases);
  const allPaused = adsets.length > 0 && adsets.every(a => String(a.status).toUpperCase().includes('PAUSED'));
  if (allPaused) return { failed: true, why: 'Every ad set is already paused.', spend, ret };
  if (spend >= MIN_SPEND && ret < MIN_RETURN) return { failed: true, why: `It returned ${ret.toFixed(2)}× on ${money(spend)} in 7 days, under ${MIN_RETURN}×.`, spend, ret };
  if (spend < MIN_SPEND) return { failed: false, why: `Spent ${money(spend)} so far, under the ${money(MIN_SPEND)} needed to judge it, so it runs on.`, spend, ret };
  if (ret >= WIN_RETURN && (sales === null || sales >= WIN_SALES)) return { failed: false, won: true, why: `It returned ${ret.toFixed(2)}× on ${money(spend)} in 7 days${sales === null ? '' : ` (${sales} sales)`}, at or above ${WIN_RETURN}×.`, spend, ret };
  return { failed: false, why: `It returned ${ret.toFixed(2)}× on ${money(spend)} in 7 days${ret >= WIN_RETURN ? ` but with only ${sales} ${sales === 1 ? 'sale' : 'sales'}` : ''}, so it runs the full two weeks.`, spend, ret };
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

// What running a week longer does. The winner's end (on the schedule and its site window) moves EXTRA_DAYS later; every later
// pay-what-you-can slot not yet started moves EXTRA_DAYS later too, in the same order. → { won, shifts, windows }
export function planExtend(rows, wonRow, windowRows = []) {
  const all = rows.map(r => toCampaign(r.values || r, r.row));
  const w = all.find(c => c.row === wonRow);
  if (!w || w.kind !== 'pwyc') throw new Error('That isn’t a pay-what-you-can campaign on the schedule.');
  if (!w.ends) throw new Error(`${w.campaign} has no end date, so it can’t run a week longer.`);
  const later = all.filter(c => c.kind === 'pwyc' && c.row !== w.row && c.starts > w.starts && ['planned', 'built'].includes(c.status)).sort((a, b) => a.starts.localeCompare(b.starts));
  const shifts = later.map(c => ({ row: c.row, campaign: c.campaign, slug: c.slug, metaId: c.metaId, from: { starts: c.starts, ends: c.ends }, to: { starts: addDays(c.starts, EXTRA_DAYS), ends: c.ends ? addDays(c.ends, EXTRA_DAYS) : '' } }));
  const newEnd = addDays(w.ends, EXTRA_DAYS);
  if (shifts[0] && shifts[0].to.starts <= newEnd) throw new Error('The new dates would overlap.');
  const win = (slug, starts) => windowRows.find(x => String(x.values.slug).trim().toLowerCase() === slug && String(x.values.starts).trim() === starts);
  const windows = [];
  const ww = win(w.slug, w.starts);
  if (ww) windows.push({ row: ww.row, campaign: w.campaign, from: { ends: ww.values.ends }, to: { ends: addDays(ww.values.ends, EXTRA_DAYS) } });
  for (const s2 of shifts) { const x = win(s2.slug, s2.from.starts); if (x) windows.push({ row: x.row, campaign: s2.campaign, from: { starts: x.values.starts, ends: x.values.ends }, to: s2.to }); }
  return { won: { row: w.row, campaign: w.campaign, slug: w.slug, metaId: w.metaId, from: { ends: w.ends }, to: { ends: newEnd } }, shifts, windows };
}
// Undo: the same rows back the other way (each sheet step's from and to swapped)
export const reverseSteps = steps => steps.map(x => ({ ...x, from: x.to, to: x.from }));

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
