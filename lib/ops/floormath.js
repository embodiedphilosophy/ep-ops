// THE REVENUE FLOOR, as plain arithmetic: no sheet, no database, no clock (today is passed in), so every number can be checked by hand.
// lib/ops/forecast.js reads the books and lib/ops/adsfloor.js reads the ads; this file only does the sums.
//
// Jake's model: there is no ceiling on ads that are paying their way. There IS a floor: the month has to bring in a certain amount, and once the subscriptions (MRR) and the launches
// are counted, what is left has to come from the ads.
//   needed         the month's break-even revenue from the forecast: the bare minimum (running costs) or the target (everything: loan, tax, owner draw). Bare minimum unless a director chooses the target.
//   MRR            what the subscriptions bring in a month (the Subscriptions tab: the last full month's "Total sub rev"; if this month's subscription charges so far are already higher, those).
//   launches       what the month's launches bring that is NOT an ad sale: the launch's email sales so far in full, plus the planned launch money still expected (the forecast counts a launch that
//                  has not started its ads at half its plan). Ad sales of a launch are counted under the ads, never twice.
//   ads must bring max(0, needed - MRR - launches)
//   brought so far the ads' revenue this month so far (real sales where a campaign can be matched to them, Meta's number for the rest; never both for one campaign)
//   pace           the last 7 full days' ad revenue as a daily rate, carried to the end of the month
// THE FLOOR NEVER CHANGES A RULE: it does not touch the 1.2x pause line or the 1.5x raise line and nothing changes by itself because of it. It only says where the month stands.
import { addMonths, monthName, r2 } from './forecastmath.js';

export const RETURN_LINE = 1.2;          // below this return the rules turn an ad set off: spending more at such a return would not close a gap
export const PACE_BEHIND = 0.95;         // projected ad revenue under 95% of what is needed: behind
export const PACE_AHEAD = 1.10;          // 110% or more: ahead (in between: on pace)
export const MIN_SPEND_DAYS = 3;         // fewer days with ad spend than this in the last 7: not enough to read a pace from
export const EMAIL_SOURCES = ['kit', 'convertkit', 'email', 'newsletter'];   // the same words Launch results reads as "email"
export const STATUS_LABEL = { behind: 'Behind the floor', on_pace: 'On pace', ahead: 'Ahead of the floor', not_enough_data: 'Not enough to say' };
export const BASES = ['bare', 'target'];
export const BASIS_WORD = { bare: 'the bare minimum (the running costs)', target: 'the target (everything: running costs, loan, tax and owner draw)' };

const usd = n => `${n < 0 ? '−' : ''}$${Math.round(Math.abs(n)).toLocaleString('en-US')}`;
const x2 = v => `${+Number(v).toFixed(2)}×`;

// ---- The Subscriptions tab: Month | one column per plan | Total sub rev | MoM change (title rows above). Read by heading NAME.
// → { ok, byMonth: { '2026-10': 15911.8 }, asOf, note }. A "-" or empty cell is 0; a month with nothing at all is left out.
const num = v => { const s = String(v ?? '').trim(); if (!s || /^[-—–]$/.test(s)) return null; const n = Number(s.replace(/[^0-9.\-]/g, '')); return Number.isFinite(n) ? (/^\(.*\)$/.test(s) ? -n : n) : null; };
export function subscriptionsFrom(values) {
  const rows = (values || []).map(r => r || []), hi = rows.slice(0, 10).findIndex(r => String(r[0] ?? '').trim().toLowerCase() === 'month');
  if (hi < 0) return { ok: false, byMonth: {}, note: 'The Subscriptions tab has no “Month” heading, so subscription income can’t be read.' };
  const head = rows[hi].map(c => String(c ?? '').trim().toLowerCase()), at = head.findIndex(c => /^total( sub(scription)?s?)?( rev(enue)?)?$/.test(c) || c === 'total sub rev');
  if (at < 0) return { ok: false, byMonth: {}, note: 'The Subscriptions tab has no “Total sub rev” column, so subscription income can’t be read.' };
  const byMonth = {};
  for (const r of rows.slice(hi + 1)) { const m = String(r[0] ?? '').trim(); if (!/^\d{4}-\d{2}$/.test(m)) continue; const v = num(r[at]); if (v != null) byMonth[m] = r2(v); }
  return { ok: true, byMonth, note: '' };
}

// The month's MRR: the last full month with subscription income (looking back up to 3 months), or this month's subscription income so far if that is already more.
export function mrrOf(subs, month) {
  if (!subs?.ok) return { ok: false, amount: null, note: subs?.note || 'The Subscriptions tab couldn’t be read, so Ops can’t say what the subscriptions cover.' };
  const recent = [-1, -2, -3].map(k => addMonths(month, k)).map(m => ({ month: m, total: subs.byMonth[m] ?? 0 }));
  const last = recent.find(x => x.total > 0), soFar = r2(subs.byMonth[month] || 0);
  const base = last ? last.total : 0, amount = r2(Math.max(base, soFar));
  const text = !last && !soFar ? 'No subscription income is on the Subscriptions tab for the last three months, so subscriptions are counted as nothing.'
    : soFar > base ? `${usd(soFar)} of subscription income is already in this month, more than ${last ? `${monthName(last.month)}’s ${usd(base)}` : 'any recent month'}, so that is what is counted.`
      : `${monthName(last.month)}’s subscription income (${usd(base)}), counted as what the subscriptions bring in a month; ${monthName(month)} so far is ${usd(soFar)}.`;
  return { ok: true, amount, from_month: last?.month || null, so_far: soFar, recent: recent.reverse(), note: text };
}

// The launches: the forecast's planned launch lines (Budget plan) with their email sales so far. tagged: the ledger's [{ day, net, source, campaign }]. → { lines, expected, actual_so_far, total }
export function launchOf({ launches = [], tagged = [], month, today, daysLeft }) {
  const lines = launches.map(l => {
    const mine = l.word ? tagged.filter(t => t.day >= `${month}-01` && t.day <= today && EMAIL_SOURCES.includes(t.source) && t.campaign.includes(l.word)) : [];
    const actual = r2(mine.reduce((s, t) => s + t.net, 0)), expected = daysLeft > 0 ? r2(Math.max(0, (l.counted || 0) - actual)) : 0;
    return { line: l.line, plan: l.plan, started: l.started, actual_so_far: actual, expected };
  });
  const expected = r2(lines.reduce((s, l) => s + l.expected, 0)), actual = r2(lines.reduce((s, l) => s + l.actual_so_far, 0));
  return { lines, expected, actual_so_far: actual, total: r2(expected + actual) };
}

// ---- The floor itself. Pure.
//   forecast: the output of compute() for the current month; subs: subscriptionsFrom(); tagged: the ledger's tagged sales; basis: 'bare' | 'target';
//   ads: what lib/ops/adsfloor.js read: { ok, reason, mtd: { revenue_cents, spend_cents, source, real_campaigns, meta_campaigns }, last7: { revenue_cents, spend_cents, days_with_spend, source, ... } }
export function floorFrom({ forecast: f, subs, tagged = [], basis = 'bare', ads }) {
  if (!f || f.phase !== 'current') return null;
  const use = basis === 'target' ? 'target' : 'bare', needed = { bare: r2(f.break_even.operating), target: r2(f.break_even.full) }, used = needed[use];
  const mrr = mrrOf(subs, f.month), launch = launchOf({ launches: f.revenue.launches, tagged, month: f.month, today: f.today, daysLeft: f.days_left });
  const days = f.days_left, caveats = [
    'MRR here is the subscription income of the last full month (from the Subscriptions tab, after refunds). Subscribers who leave or join this month move it.',
    'Ad revenue so far uses real sales (Kit and Circle) for a campaign whose sales can be matched to it by its campaign tag, and Meta’s own number for the rest. One campaign never uses both.',
    'Sales that are not subscriptions, launches or ads (for example a one-off course bought without a tag) are not counted anywhere here, so the floor asks a little more of the ads than the month may really need.',
    'The floor only says where the month stands. It never changes the 1.2× turn-off line or the 1.5× raise line, and nothing changes by itself because of it.'];
  const base = { month: f.month, basis: use, basis_word: BASIS_WORD[use], needed: { bare: needed.bare, target: needed.target, used },
    mrr: { amount: mrr.amount, from_month: mrr.from_month ?? null, so_far_this_month: mrr.so_far ?? null, recent: mrr.recent || [], note: mrr.note },
    launch: { expected: launch.expected, actual_so_far: launch.actual_so_far, total: launch.total, lines: launch.lines }, caveats };
  const unknown = (reason, extra = {}) => ({ ...base, status: 'not_enough_data', label: STATUS_LABEL.not_enough_data, ads_must_bring: mrr.ok ? r2(Math.max(0, used - mrr.amount - launch.total)) : null,
    brought_so_far: null, source: 'none', pace: null, spend_needed: null, return_used: null, return_source: '', headline: `Not enough to say whether the month is on pace: ${reason}`, reasons: [reason], ...extra });
  if (!mrr.ok) return unknown(mrr.note, { ads_must_bring: null });
  const must = r2(Math.max(0, used - mrr.amount - launch.total));
  const reasons = [`${usd(used)} is needed (${BASIS_WORD[use]}); subscriptions cover about ${usd(mrr.amount)} and launches about ${usd(launch.total)}, so about ${usd(must)} still has to come from ad performance.`];
  if (!ads?.ok) return unknown(ads?.reason || 'Ops couldn’t read the ads just now.', { ads_must_bring: must });
  const brought = r2((ads.mtd.revenue_cents || 0) / 100), remaining = r2(Math.max(0, must - brought));
  const rate = r2((ads.last7.revenue_cents || 0) / 100 / 7), spend7 = (ads.last7.spend_cents || 0) / 100, spendRate = spend7 / 7, retExact = spend7 > 0 ? (ads.last7.revenue_cents || 0) / 100 / spend7 : null, ret = retExact == null ? null : Math.round(retExact * 100) / 100;   // the maths use the exact return; the page shows it to two places
  const projected = r2(brought + ((ads.last7.revenue_cents || 0) / 100 / 7) * days), needPerDay = days > 0 ? r2(remaining / days) : null;
  const pace = { days_left: days, last7_revenue: r2((ads.last7.revenue_cents || 0) / 100), daily_rate: rate, daily_needed: needPerDay, projected_by_month_end: projected, gap: r2(Math.max(0, must - projected)), verdict: '' };
  const src = ads.mtd.source, srcWord = { real_sales: 'real sales', meta: 'Meta’s number', mixed: 'real sales where a campaign could be matched and Meta’s number for the rest', none: 'no ad sales yet' }[src] || 'Meta’s number';
  const rsrc = { real_sales: 'real sales', meta: 'Meta’s number', mixed: 'real sales where matched, Meta’s number for the rest', none: '' }[ads.last7.source] || '';
  const out = { ...base, ads_must_bring: must, brought_so_far: brought, source: src, source_word: srcWord, remaining_needed: remaining, pace, return_used: ret, return_source: rsrc };
  // what more spending would take, at the return of the last 7 days
  const sp = { return_used: ret, return_line: RETURN_LINE, run_rate_per_day: r2(spendRate), amount: null, per_day: null, extra: null, extra_per_day: null, closes: null, message: '' };
  if (remaining <= 0) { sp.amount = 0; sp.extra = 0; sp.closes = true; sp.message = 'The ads have already brought what the month needs, so no more spending is needed to reach the floor.'; }
  else if (ret == null) sp.message = 'There was no ad spending in the last 7 days, so there is no return to work out what more spending would bring.';
  else if (retExact < RETURN_LINE) { sp.closes = false; sp.message = `At the current return (${x2(ret)}, under the ${x2(RETURN_LINE)} line) spending more would not close the gap.`; }
  else {
    sp.closes = true; sp.amount = r2(remaining / retExact); sp.per_day = days > 0 ? r2(sp.amount / days) : null; sp.extra = r2(Math.max(0, sp.amount - spendRate * days)); sp.extra_per_day = days > 0 ? r2(sp.extra / days) : null;
    sp.message = `At ${x2(ret)} (${rsrc || 'the last 7 days'}), about ${usd(sp.amount)} of ad spend over the ${days} day${days === 1 ? '' : 's'} left would bring the remaining ${usd(remaining)}; ${sp.extra >= 0.5 ? `that is about ${usd(sp.extra)} more than today’s pace of ${usd(spendRate)} a day` : `today’s pace of ${usd(spendRate)} a day already covers that`}.`;
  }
  out.spend_needed = sp;
  let status;
  if (must <= 0) { status = 'ahead'; reasons.push('Subscriptions and launches already cover the month, so the ads are not needed to reach the floor.'); }
  else if (remaining <= 0) { status = 'ahead'; reasons.push(`The ads have already brought ${usd(brought)} this month, which is what the floor needs from them.`); }
  else if (spend7 <= 0) { status = 'behind'; reasons.push('The ads have not spent anything in the last 7 days, so nothing more is coming from them at the moment.'); }
  else if ((ads.last7.days_with_spend || 0) < MIN_SPEND_DAYS) { status = 'not_enough_data'; reasons.push(`The ads have spent on only ${ads.last7.days_with_spend} of the last 7 days, which is too few to read a pace from.`); }
  else { const ratio = projected / must; status = ratio >= PACE_AHEAD ? 'ahead' : ratio >= PACE_BEHIND ? 'on_pace' : 'behind'; }
  out.status = status; out.label = STATUS_LABEL[status];
  if (status === 'not_enough_data') { out.pace.verdict = 'Not enough ad days to read a pace from.'; out.headline = `Not enough to say whether the month is on pace: ${reasons.at(-1)}`; }
  else {
    const g = pace.gap;
    pace.verdict = status === 'behind' ? `At the last 7 days’ pace the ads would bring about ${usd(projected)} by month end against the ${usd(must)} needed: about ${usd(g)} behind.`
      : status === 'on_pace' ? `At the last 7 days’ pace the ads would bring about ${usd(projected)} by month end against the ${usd(must)} needed: on pace.`
        : must > 0 && remaining > 0 ? `At the last 7 days’ pace the ads would bring about ${usd(projected)} by month end against the ${usd(must)} needed: about ${usd(projected - must)} ahead.` : 'Nothing more is needed from the ads.';
    if (status === 'behind') {
      out.headline = sp.closes === true ? `Behind the floor by about ${usd(g)}: about ${usd(g / retExact)} more ad spend at today’s return would close it.`
        : sp.closes === false ? `Behind the floor by about ${usd(g)}. ${sp.message}` : `Behind the floor by about ${usd(g)}. ${sp.message}`;
    } else if (status === 'on_pace') out.headline = `On pace: the ads are expected to bring about ${usd(projected)} of the ${usd(must)} the month needs from them.`;
    else out.headline = must <= 0 ? 'Ahead of the floor: subscriptions and launches already cover the month. Nothing changes.' : `Ahead of the floor: the ads are on course for about ${usd(Math.max(projected, brought))} of the ${usd(must)} needed. Nothing changes.`;
    reasons.push(pace.verdict);
  }
  if (status === 'behind') reasons.push('The rules are unchanged: nothing is raised or turned off because of the floor. The strongest “Room to widen” offers are the place to look.');
  if (days === 0 && remaining > 0) reasons.push('It is the last day of the month, so there is no time left to close the gap.');
  out.reasons = reasons;
  return out;
}

// What the Ads role and the Autonomy page may see: the status, what the ads must bring, what they have brought and what more spending would take. No cost, payroll, MRR or needed figure.
export function adsViewOf(floor) {
  if (!floor) return null;
  const sp = floor.spend_needed;
  return { month: floor.month, status: floor.status, label: floor.label, headline: floor.headline, ads_must_bring: floor.ads_must_bring, brought_so_far: floor.brought_so_far, source: floor.source,
    pace: floor.pace && { projected_by_month_end: floor.pace.projected_by_month_end, daily_rate: floor.pace.daily_rate, daily_needed: floor.pace.daily_needed, gap: floor.pace.gap, verdict: floor.pace.verdict, days_left: floor.pace.days_left },
    spend_needed: sp && { amount: sp.amount, per_day: sp.per_day, extra: sp.extra, extra_per_day: sp.extra_per_day, run_rate_per_day: sp.run_rate_per_day, return_used: sp.return_used, closes: sp.closes, message: sp.message } };
}

// ---- Telling people. Only the ads view is used (nothing about costs, pay or what the subscriptions bring), so the words are safe for everyone on the ads list.
// widen: the strongest "Room to widen" offers ([{ offer, adjusted_return, purchases, strength }]), strongest first.
export const widenText = widen => (widen || []).map(o => `${o.offer} (${x2(o.adjusted_return)} on ${o.purchases} purchases, ${String(o.strength || '').toLowerCase()} evidence)`);
export function floorAlert(view, widen, day) {
  if (view?.status !== 'behind') return null;
  const list = widenText(widen), look = list.length ? `Strongest room to widen, to look at first: ${list.join('; ')}.` : 'No running offer has enough evidence to suggest widening yet.';
  return { key: `floor-behind-${day}`, level: 'important', once: true, title: 'The month is behind the revenue floor', measure: Math.round(view.pace?.gap || 0), link: '/ops/campaigns?panel=rules&part=autonomy',
    numbers: { gap: Math.round(view.pace?.gap || 0), ads_must_bring: Math.round(view.ads_must_bring || 0), brought_so_far: Math.round(view.brought_so_far || 0) },
    short: view.headline, body: `${view.headline} The ads must bring about ${usd(view.ads_must_bring)} this month and have brought ${usd(view.brought_so_far)} so far. ${view.spend_needed?.message || ''} ${look} Nothing changes by itself: the 1.2× and 1.5× rules are as they were.`.replace(/\s+/g, ' ').trim() };
}
