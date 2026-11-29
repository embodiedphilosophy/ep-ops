// Business › Forecast: does the month cover its costs? This file READS the books (Revenue & Metrics sheet tabs, the dashboard's own payroll) and hands plain rows to
// forecastmath.js, which does the arithmetic. It never writes. Totals only: no individual's pay, no email, no name ever leaves here.
//   Sales       Transactions tab   (live: Make fills it from Stripe, PayPal and the rest)
//   Ad spend    Ad Spend tab       (daily, from Meta)
//   Bank costs  Expenses tab       (manual: imported from the bank about once a month; the forecast says so and uses the plan when it is old)
//   Plan        Budget tab         (edited by hand)
//   Seasons     Prior Years 2022-2025 tab
//   Pay         Business › Payroll (lib/ops/payroll.js, the same sums staff see)
import { readRange, colLetter, SHEET_TAG } from '../google';
import { todayET } from '../events';
import { revalidateTag } from 'next/cache';
import { monthView, payrollChanged } from './payroll';
import { getConfig } from './alerts';
import { loadTotals } from './forecastimport';
import { subscriptionsFrom, floorFrom } from './floormath';
import { loadAdFacts, getFloorBasis } from './adsfloor';
import { compute, addMonths, ledgerFrom, spendFrom, expensesFrom, budgetFrom, seasonFrom, findHeadings, LEDGER_NEED } from './forecastmath';

const SHEET = () => process.env.METRICS_SHEET_ID || '1gK_02Szjd76AYEUCNcUHAXZtJZh5PYIwSpzrek4OSYs';
export const MONTH = /^\d{4}-\d{2}$/;
const TABS = { ledger: 'Transactions', spend: 'Ad Spend', expenses: 'Expenses', budget: 'Budget', prior: 'Prior Years 2022-2025', subs: 'Subscriptions' };

async function tab(name, { rows = 6000, cols = 'AZ' } = {}, fresh = false) {
  try { return await readRange(SHEET(), `'${name}'!A1:${cols}${rows}`, fresh ? { fresh: true } : {}); }
  catch { return null; }
}
// The sales tab can be long: read the headings first, then only the columns that matter. The two tag columns (Source, Campaign) come in a second, narrow read so the Email column beside them is never read.
async function readLedger(fresh) {
  const head = await tab(TABS.ledger, { rows: 10 }, fresh);
  if (!head) return null;
  const h = findHeadings(head, { date: ['date', 'day', 'transaction date', 'created'], gross: ['gross', 'gross amount', 'gross revenue'], fees: ['fees', 'fee', 'processor fees', 'processor fee'], refunds: ['refunds', 'refund', 'refunded'], source: ['source', 'utm source'], campaign: ['campaign', 'utm campaign'] }, LEDGER_NEED);
  if (h.lacking.length) return head;
  const main = ['date', 'gross', 'fees', 'refunds'].map(k => h.at[k]).filter(i => i !== undefined), last = colLetter(Math.max(...main));
  const values = (await tab(TABS.ledger, { rows: 30000, cols: last }, fresh)) || head;
  const tags = ['source', 'campaign'].map(k => h.at[k]).filter(i => i !== undefined);
  if (!tags.length || values === head) return values;
  try {
    const lo = Math.min(...tags), hi = Math.max(...tags), extra = await readRange(SHEET(), `'${TABS.ledger}'!${colLetter(lo)}1:${colLetter(hi)}30000`, fresh ? { fresh: true } : {});
    extra.forEach((r, i) => { if (!values[i]) return; for (const t of tags) values[i][t] = r?.[t - lo]; });
  } catch { /* the tags are a bonus: without them launch email sales simply aren't separated */ }
  return values;
}

// Pay for the month, as totals: staff (salary, hourly, other) and faculty sessions, each split into what is dated by today and what is still to come
async function readPayroll(month, today) {
  try {
    const v = await monthView(month), live = v.lines.filter(l => l.removed !== 'yes');
    const acc = (ls, f) => ls.reduce((s, l) => s + (f(l) ? l.amount_due || 0 : 0), 0);
    const staff = live.filter(l => l.kind !== 'faculty'), fac = live.filter(l => l.kind === 'faculty');
    const done = l => String(l.date || `${month}-28`) <= today;
    return { ok: true, staff: { accrued: acc(staff, done), scheduled: acc(staff, l => !done(l)), lines: staff.length, missing: staff.filter(l => l.amount_due == null).length, hourly: acc(staff.filter(l => l.kind === 'hourly'), () => true) },
      faculty: { accrued: acc(fac, done), scheduled: acc(fac, l => !done(l)), sessions_scheduled: fac.filter(l => !done(l)).length, missing_sessions: fac.filter(l => l.amount_due == null).length, lines: fac.length } };
  } catch { return { ok: false, note: 'Payroll couldn’t be worked out just now, so payroll and teacher fees use the plan.' }; }
}

// The month before, whole: what teachers and hourly contractors are owed for it (paid early this month)
async function readPrev(month) {
  try { const v = await monthView(month), live = v.lines.filter(l => l.removed !== 'yes'), sum = ls => ls.reduce((s, l) => s + (l.amount_due || 0), 0); return { faculty: sum(live.filter(l => l.kind === 'faculty')), hourly: sum(live.filter(l => l.kind === 'hourly')) }; } catch { return null; }
}

const memo = new Map();   // payroll takes a fresh look at the schedule: keep it for five minutes
export async function forecastFor(month = todayET().slice(0, 7), { fresh = false, today = todayET() } = {}) {
  if (!MONTH.test(month || '')) throw Object.assign(new Error('Pick a month like 2026-11'), { user: true });
  const [ledgerV, spendV, expV, budgetV, priorV, subsV] = await Promise.all([readLedger(fresh), tab(TABS.spend, {}, fresh), tab(TABS.expenses, {}, fresh), tab(TABS.budget, { rows: 80 }, fresh), tab(TABS.prior, { rows: 80 }, fresh), tab(TABS.subs, { rows: 80, cols: 'L' }, fresh)]);
  if ([ledgerV, spendV, expV, budgetV].every(v => v == null)) return { version: 2, ok: false, month, error: 'Ops couldn’t read the Revenue & Metrics sheet just now, so there is no forecast. Try again in a few minutes.' };
  const key = `${month}|${today}`, hit = memo.get(key);
  if (fresh) { payrollChanged(); try { revalidateTag(SHEET_TAG, { expire: 0 }); } catch { /* outside a request */ } }   // payroll reads the schedule and its own tabs from cached copies (PR #105): a fresh forecast expires them first
  const payroll = !fresh && hit && Date.now() - hit.at < 300000 ? hit.v : await readPayroll(month, today);
  if (payroll.ok && !payroll.prev) payroll.prev = await readPrev(addMonths(month, -1));   // last month's work is what leaves the bank this month
  memo.set(key, { at: Date.now(), v: payroll });
  const contractors = await loadTotals({ light: !fresh });
  let cfg = null; try { cfg = await getConfig(); } catch { /* the ceiling is unknown */ }
  const ceiling = cfg && cfg.monthly_ceiling_cents > 0 ? cfg.monthly_ceiling_cents / 100 : 0;
  const ledger = ledgerV ? ledgerFrom(ledgerV) : { ok: false };
  const out = compute({
    month, today, ledger, spend: spendV ? spendFrom(spendV) : { ok: false }, expenses: expV ? expensesFrom(expV) : { ok: false },
    budget: budgetV ? budgetFrom(budgetV) : { ok: false, lines: [], months: [] }, prior: priorV ? seasonFrom(priorV, month) : { ok: false, factor: null, note: 'The earlier years’ tab couldn’t be read.' }, payroll, contractors, ceiling, ceilingKnown: !!cfg,
  });
  // The revenue floor (current month only): what the ads must bring once subscriptions and launches are counted. lib/ops/floormath.js; the ads' side is read by lib/ops/adsfloor.js
  let floor = null;
  if (out.phase === 'current') {
    const [basis, ads] = await Promise.all([getFloorBasis().catch(() => 'bare'), loadAdFacts({ month, today, fresh }).catch(() => ({ ok: false, reason: 'Ops couldn’t read the ads just now.' }))]);
    floor = floorFrom({ forecast: out, subs: subsV ? subscriptionsFrom(subsV) : { ok: false, note: 'The Subscriptions tab couldn’t be read, so Ops can’t say what the subscriptions cover.' }, tagged: ledger.tagged || [], basis, ads });
    if (floor && ads.notes?.length) floor.notes = ads.notes;
  }
  return { ok: true, ...out, floor };
}


// The current month's floor for the pages that show only the ads' side of it (Ads › Autonomy, Room to widen): the same figures as the forecast, kept for two minutes. → the floor or null.
let floorMemo = null;
export async function currentFloor({ fresh = false } = {}) {
  if (!fresh && floorMemo && Date.now() - floorMemo.at < 120000) return floorMemo.v;
  let v = null; try { const f = await forecastFor(todayET().slice(0, 7), { fresh }); v = f.ok ? f.floor : null; } catch { v = null; }
  floorMemo = { at: Date.now(), v };
  return v;
}
