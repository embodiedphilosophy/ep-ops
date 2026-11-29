// The month forecast, as plain arithmetic: no sheet, no database, no clock of its own (today is passed in), so every number can be checked by hand.
// lib/ops/forecast.js reads the books and hands the rows here; this file reads the tabs by header NAME, then works out what the month costs, what is coming in, and what is short.
//
// THE IDEA IN ONE PARAGRAPH. Revenue is counted from the Transactions ledger as gross minus refunds ("net"). Costs are the month's plan (Budget tab) corrected by what is really known:
// payroll from the dashboard's own payroll, faculty fees from the invitations and schedule, ad spend from the Ad Spend tab plus what is still planned, card fees from the share
// of sales they took in the last three full months, and the bank list (Expenses) only while it is fresh. "Needed" revenue is the revenue at which the month pays for itself.
// Nothing here is a promise: three projections are shown and every assumption is a named constant below.

export const LAUNCH_SHARE = 0.5;            // a planned launch counts at half its plan until its ads begin to spend (editable)
export const SEASON_CLAMP = [0.5, 2];       // a seasonal factor is never allowed outside this range
export const TRAILING_DAYS = 28;            // the pace is the average of the last 28 full days
export const STALE_EXPENSES_DAYS = 10;      // the bank list is "old" when its newest row is older than this
export const STALE_LIVE_DAYS = 3;           // the live lists (sales, ad spend) are "old" past this
export const PUSH_MARGIN = 0.15;            // "comfortably covered": the base projection is 15% over the full break-even
export const RETURN_LINE = 1.5;             // the return on ad spend EP aims for (what the ads need to beat)
export const CONTRACTOR_MONTHS = 6;          // actual contractor payments are averaged over up to this many earlier months (at least MIN_CONTRACTOR_MONTHS needed)
export const MIN_CONTRACTOR_MONTHS = 3;
export const STALE_PAYMENTS_DAYS = 45;       // the imported payments report is "old" past this
export const RECURRING_SPREAD = 1.25;       // a vendor's monthly amounts are "similar" when the largest is within 25% of the smallest

export const r2 = n => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const pad = n => String(n).padStart(2, '0');
export const daysIn = month => new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).getUTCDate();
export const addDays = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export const addMonths = (m, n) => { const t = +m.slice(0, 4) * 12 + (+m.slice(5, 7) - 1) + n; return `${Math.floor(t / 12)}-${pad((t % 12) + 1)}`; };
export const monthName = m => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' });
const clean = s => String(s ?? '').trim();
const norm = s => clean(s).toLowerCase().replace(/[^a-z0-9% ]+/g, ' ').replace(/\s+/g, ' ').trim();
const daysBetween = (a, b) => Math.round((new Date(`${b}T12:00:00Z`) - new Date(`${a}T12:00:00Z`)) / 864e5);

// "$1,234.50" -> 1234.5 · "($12.00)" or "-12" -> -12 · "-" or "" -> 0
export function money(v) {
  const s = clean(v);
  if (!s || /^[-—–]$/.test(s)) return 0;
  const n = Number(s.replace(/[^0-9.]/g, ''));
  if (!Number.isFinite(n)) return 0;
  return /^\(.*\)$/.test(s) || /^-|^\$-/.test(s) ? -n : n;
}

// 2026-11-03, 2026-11-03 21:30, 11/3/2026, Nov 3 2026 or a spreadsheet serial -> "2026-11-03" ("" when it isn't a date)
export function parseDay(v) {
  const t = clean(v);
  if (!t) return '';
  let y, m, d, x;
  if ((x = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) [y, m, d] = [+x[1], +x[2], +x[3]];
  else if ((x = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/))) [y, m, d] = [+x[3], +x[1], +x[2]];
  else if (/^\d{5}(\.\d+)?$/.test(t)) { const z = new Date(Date.UTC(1899, 11, 30) + Number(t) * 864e5); [y, m, d] = [z.getUTCFullYear(), z.getUTCMonth() + 1, z.getUTCDate()]; }
  else { const z = new Date(`${t} 12:00:00 UTC`); if (Number.isNaN(+z)) return ''; [y, m, d] = [z.getUTCFullYear(), z.getUTCMonth() + 1, z.getUTCDate()]; }
  const chk = new Date(Date.UTC(y, m - 1, d));
  if (y < 2000 || y > 2100 || chk.getUTCMonth() !== m - 1 || chk.getUTCDate() !== d) return '';
  return `${y}-${pad(m)}-${pad(d)}`;
}

// ---- Finding a tab's headings by name. spec: { key: [accepted headings, lower case] }; need: the keys without which the tab can't be used.
// → { row (0-based index of the heading row), at: { key: column }, lacking: [keys needed and missing] }. The row with the most matches in the first 10 rows wins.
export function findHeadings(values, spec, need) {
  let best = null;
  (values || []).slice(0, 10).forEach((r, i) => {
    const at = {};
    (r || []).forEach((c, j) => {
      const h = norm(c);
      if (!h) return;
      const k = Object.keys(spec).find(key => at[key] === undefined && spec[key].includes(h)) || Object.keys(spec).find(key => at[key] === undefined && spec[key].some(s => s.length >= 5 && h.includes(s)));
      if (k) at[k] = j;
    });
    const hits = Object.keys(at).length;
    if (hits >= 2 && (!best || hits > best.hits)) best = { hits, row: i, at };
  });
  if (!best) return { row: -1, at: {}, lacking: [...need] };
  return { row: best.row, at: best.at, lacking: need.filter(k => best.at[k] === undefined) };
}

const LEDGER_SPEC = { date: ['date', 'day', 'transaction date', 'created'], gross: ['gross', 'gross amount', 'gross revenue'], fees: ['fees', 'fee', 'processor fees', 'processor fee'], refunds: ['refunds', 'refund', 'refunded'] };
export const LEDGER_NEED = ['date', 'gross'];
// The Transactions tab -> { ok, byDay: { day: { gross, fees, refunds } }, asOf, rows, lacking, noFees, noRefunds }. Only dates, amounts and nothing about who paid is looked at.
export function ledgerFrom(values) {
  const h = findHeadings(values, LEDGER_SPEC, LEDGER_NEED);
  if (h.lacking.length) return { ok: false, lacking: h.lacking, byDay: {}, asOf: '', rows: 0 };
  const byDay = {}; let rows = 0, asOf = '';
  for (const r of (values || []).slice(h.row + 1)) {
    const day = parseDay(r?.[h.at.date]);
    if (!day) continue;
    const gross = Math.abs(money(r[h.at.gross])), fees = h.at.fees === undefined ? 0 : Math.abs(money(r[h.at.fees])), refunds = h.at.refunds === undefined ? 0 : Math.abs(money(r[h.at.refunds]));
    if (!gross && !fees && !refunds) continue;
    const d = (byDay[day] ||= { gross: 0, fees: 0, refunds: 0 });
    d.gross += gross; d.fees += fees; d.refunds += refunds; rows++;
    if (gross > 0 && day > asOf) asOf = day;
  }
  return { ok: true, byDay, asOf, rows, lacking: [], noFees: h.at.fees === undefined, noRefunds: h.at.refunds === undefined };
}

const SPEND_SPEC = { date: ['date', 'day'], spend: ['spend', 'amount spent', 'ad spend', 'cost', 'spend usd', 'amount spent usd'], campaign: ['campaign', 'campaign name'] };
// The Ad Spend tab (Meta spend by campaign per day) -> { ok, byDay, rows: [{ day, campaign, spend }], asOf }
export function spendFrom(values) {
  const h = findHeadings(values, SPEND_SPEC, ['date', 'spend']);
  if (h.lacking.length) return { ok: false, lacking: h.lacking, byDay: {}, rows: [], asOf: '' };
  const byDay = {}, rows = []; let asOf = '';
  for (const r of (values || []).slice(h.row + 1)) {
    const day = parseDay(r?.[h.at.date]), spend = Math.abs(money(r?.[h.at.spend]));
    if (!day || !spend) continue;
    byDay[day] = (byDay[day] || 0) + spend; rows.push({ day, campaign: h.at.campaign === undefined ? '' : clean(r[h.at.campaign]), spend });
    if (day > asOf) asOf = day;
  }
  return { ok: true, byDay, rows, asOf };
}

const EXP_SPEC = { date: ['date', 'posted', 'posting date', 'transaction date'], vendor: ['vendor', 'payee', 'description', 'merchant', 'name'], category: ['category', 'budget line', 'line'], amount: ['amount', 'debit', 'expense', 'total', 'amount usd'] };
// The Expenses tab (the bank list, imported by hand) -> { ok, rows: [{ day, vendor, category, amount }], asOf }. A list with minus signs counts its negative rows as the spending; a list without them counts every row.
export function expensesFrom(values) {
  const h = findHeadings(values, EXP_SPEC, ['date', 'amount', 'category']);
  if (h.lacking.length) return { ok: false, lacking: h.lacking, rows: [], asOf: '' };
  const raw = [];
  for (const r of (values || []).slice(h.row + 1)) {
    const day = parseDay(r?.[h.at.date]);
    if (!day) continue;
    raw.push({ day, vendor: h.at.vendor === undefined ? '' : clean(r[h.at.vendor]).slice(0, 80), category: clean(r[h.at.category]), amount: money(r[h.at.amount]) });
  }
  const signed = raw.some(x => x.amount < 0);
  const rows = raw.filter(x => (signed ? x.amount < 0 : x.amount > 0) && !/^(revenue|income|transfer|deposit)/i.test(x.category)).map(x => ({ ...x, amount: Math.abs(x.amount) }));
  return { ok: true, rows, asOf: raw.reduce((a, x) => (x.day > a ? x.day : a), '') };
}

// ---- The Budget tab: Line | Maps to | Type | 2026-01 | 2026-02 ...
export function budgetFrom(values) {
  const hi = (values || []).slice(0, 10).findIndex(r => norm(r?.[0]) === 'line');
  if (hi < 0) return { ok: false, lines: [], months: [] };
  const head = values[hi].map(clean), months = head.map((c, i) => [c, i]).filter(([c]) => /^\d{4}-\d{2}$/.test(c));
  const col = name => head.findIndex(c => norm(c) === name);
  const mapsAt = col('maps to'), typeAt = col('type');
  const lines = values.slice(hi + 1).filter(r => clean(r?.[0])).map(r => ({
    line: clean(r[0]), mapsTo: mapsAt < 0 ? '' : clean(r[mapsAt]), type: typeAt < 0 ? '' : clean(r[typeAt]),
    byMonth: Object.fromEntries(months.map(([m, i]) => [m, money(r[i])])),
  }));
  return { ok: true, lines, months: months.map(([m]) => m) };
}

// Which cost a name belongs to (a Budget line or a bank category). The order matters: the first match wins.
const KEYS = [['refunds', /refund/], ['fees', /merchant|processor|processing|stripe fee|paypal fee|card fee/], ['ads', /\bmeta\b|advert|ad spend|facebook|instagram ad/],
  ['payroll', /payroll|staff|salar|wages/], ['faculty', /faculty|contractor|teacher/], ['software', /software|subscription|saas|technology|tech\b/], ['facility', /facility|rent|office/],
  ['professional', /professional|legal|accounting|bookkeep/], ['loan', /loan|credit card|\bcc\b/], ['taxes', /\btax/], ['owner', /owner|draw|personal/]];
export const keyOf = text => { const t = norm(text); return (KEYS.find(([, re]) => re.test(t)) || ['other'])[0]; };
export const LABELS = { payroll: 'Payroll & Staff', faculty: 'Faculty & teacher payments', software: 'Software & subscriptions', facility: 'Facility & rent', professional: 'Professional services', other: 'Other costs',
  ads: 'Meta ads', fees: 'Card and processor fees', refunds: 'Refunds', loan: 'Loan & credit card payments', taxes: 'Taxes', owner: 'Owner draw & personal' };
const BELOW = new Set(['loan', 'taxes', 'owner']);

// The plan for a month by cost key, plus the revenue lines. A total, a goal or a helper row (no Type) is skipped.
export function planFrom(budget, month) {
  const out = { ok: !!budget?.ok, hasMonth: !!budget?.months?.includes(month), cost: {}, revenue: [], revenueTotal: 0 };
  if (!out.ok) return out;
  for (const l of budget.lines) {
    const label = norm(l.line), type = norm(l.type), v = l.byMonth[month] || 0;
    if (!type || label.startsWith('total') || label.includes('goal') || label.includes('net ')) continue;
    if (type.includes('revenue')) { out.revenue.push({ line: l.line, plan: v }); out.revenueTotal += v; continue; }
    const key = type.includes('ad spend') ? 'ads' : keyOf(`${l.line} ${l.mapsTo}`.trim() === '' ? l.line : l.line);
    out.cost[key] = (out.cost[key] || 0) + Math.abs(v);
  }
  return out;
}

// ---- Seasonal factor from the "Prior Years 2022-2025" tab. Reads a table of monthly revenue in any of three layouts (months across with a revenue row; years across with months down;
// years down with months across) and returns how much busier (daily) the target month was than the month before it, averaged over the years that have both. null when unreadable.
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const monthNo = c => { const t = norm(c); const i = MONTHS.findIndex(m => t.startsWith(m)); return i >= 0 && /^[a-z]+$/.test(t.replace(/ /g, '')) ? i + 1 : /^(0?[1-9]|1[0-2])$/.test(t) ? +t : 0; };
const yearNo = c => { const t = clean(c).match(/^(20\d\d)$/); return t ? +t[1] : 0; };
export function priorRevenue(values) {
  const rev = {};   // rev[year][month] = revenue
  const put = (y, m, v) => { if (y && m && v > 0) (rev[y] ||= {})[m] = v; };
  const rows = (values || []).map(r => r || []);
  // layout 1: headings like 2022-01 (any row among the first 10), a row labelled "gross revenue" or containing "revenue"
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const ym = rows[i].map((c, j) => [clean(c).match(/^(20\d\d)-(\d\d)$/), j]).filter(([m]) => m);
    if (ym.length < 2) continue;
    const label = rows.slice(i + 1).find(r => /gross revenue/.test(norm(r[0]))) || rows.slice(i + 1).find(r => /revenue/.test(norm(r[0])) && !/net|budget|after/.test(norm(r[0])));
    if (label) for (const [m, j] of ym) put(+m[1], +m[2], money(label[j]));
    if (Object.keys(rev).length) return rev;
  }
  // layout 2: years across the heading row, months down the first column
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const ys = rows[i].map((c, j) => [yearNo(c), j]).filter(([y]) => y);
    if (ys.length < 1) continue;
    for (const r of rows.slice(i + 1)) { const mo = monthNo(r[0]); if (mo) for (const [y, j] of ys) put(y, mo, money(r[j])); }
    if (Object.keys(rev).length) return rev;
  }
  // layout 3: months across the heading row, a year down the first column
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const ms = rows[i].map((c, j) => [monthNo(c), j]).filter(([m]) => m);
    if (ms.length < 6) continue;
    for (const r of rows.slice(i + 1)) { const y = yearNo(String(r[0]).match(/20\d\d/)?.[0] || ''); if (y) for (const [m, j] of ms) put(y, m, money(r[j])); }
    if (Object.keys(rev).length) return rev;
  }
  return rev;
}
export function seasonFrom(values, month) {
  const rev = priorRevenue(values), M = +month.slice(5, 7), Y = +month.slice(0, 4), ratios = [];
  const prev = addMonths(month, -1);
  for (const y of Object.keys(rev).map(Number).filter(y => y < Y).sort()) {
    const a = rev[y]?.[M], py = M === 1 ? y - 1 : y, pm = M === 1 ? 12 : M - 1, b = rev[py]?.[pm];
    if (a > 0 && b > 0) ratios.push({ year: y, ratio: (a / daysIn(`${y}-${pad(M)}`)) / (b / daysIn(`${py}-${pad(pm)}`)) });
  }
  if (!ratios.length) return { ok: Object.keys(rev).length > 0, factor: null, years: [], raw: null, note: Object.keys(rev).length ? `No earlier year has both ${monthName(prev)} and ${monthName(month)}.` : 'The earlier years’ tab couldn’t be read.' };
  const raw = ratios.reduce((s, x) => s + x.ratio, 0) / ratios.length, factor = Math.min(SEASON_CLAMP[1], Math.max(SEASON_CLAMP[0], raw));
  return { ok: true, factor: r2(factor * 1000) / 1000 === factor ? factor : Math.round(factor * 1000) / 1000, raw: Math.round(raw * 1000) / 1000, years: ratios.map(x => x.year),
    note: `In ${ratios.map(x => x.year).join(', ')}, a day in ${monthName(month)} brought in ${Math.round(raw * 100) / 100} times a day in ${monthName(prev)}${factor !== raw ? ` (held to ${factor} so one odd year can’t swing the projection)` : ''}.` };
}

// ---- Vendors that come back every month (only from the Software & subscriptions category: businesses, never people)
const BUSINESS = new Set(['workspace', 'cloud', 'software', 'suite', 'pro', 'plus', 'app', 'apps', 'studio', 'hosting', 'mail', 'email', 'zoom', 'kit', 'circle', 'canva', 'notion', 'slack', 'adobe', 'google', 'microsoft',
  'github', 'vercel', 'make', 'neon', 'stripe', 'paypal', 'anthropic', 'openai', 'twilio', 'zapier', 'airtable', 'dropbox', 'squarespace', 'wordpress', 'amazon', 'aws', 'samcart', 'gusto', 'quickbooks', 'intuit',
  'meta', 'facebook', 'apple', 'icloud', 'vimeo', 'youtube', 'mailchimp', 'calendly', 'typeform', 'resend', 'sentry', 'figma', 'linear', 'asana', 'trello', 'monday', 'hubspot', 'zendesk', 'intercom', 'shopify', 'wix', 'web', 'services', 'inc', 'llc', 'ltd', 'co', 'corp', 'com', 'net', 'io', 'tools', 'systems', 'digital', 'online', 'media', 'labs', 'platform']);
export const looksLikePerson = name => { const w = clean(name).split(/\s+/); return w.length >= 2 && w.length <= 3 && w.every(x => /^[A-Z][a-z'’-]+$/.test(x)) && !w.some(x => BUSINESS.has(x.toLowerCase())); };
const vendorKey = v => norm(v).replace(/[0-9]+/g, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 2).join(' ');
const median = a => { const s = [...a].sort((x, y) => x - y), m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
export function recurringVendors(rows, month, today) {
  const software = rows.filter(r => keyOf(r.category) === 'software' && vendorKey(r.vendor) && !looksLikePerson(r.vendor));
  const before = [-1, -2, -3].map(k => addMonths(month, k)), by = {};
  for (const r of software) { const k = vendorKey(r.vendor), m = r.day.slice(0, 7); (by[k] ||= { name: r.vendor.replace(/\s*[0-9][0-9 -]*$/, '').trim() || r.vendor, months: {}, thisMonth: [] });
    if (before.includes(m)) by[k].months[m] = (by[k].months[m] || 0) + r.amount;
    else if (m === month && r.day <= today) by[k].thisMonth.push(r); }
  const out = [];
  for (const [, v] of Object.entries(by)) {
    const totals = Object.values(v.months);
    if (totals.length < 2 || Math.max(...totals) > Math.min(...totals) * RECURRING_SPREAD) continue;
    out.push({ vendor: v.name, usual_amount: r2(median(totals)), charged_this_month: v.thisMonth.length > 0, charged_on: v.thisMonth.map(r => r.day).sort()[0] || null, months_seen: totals.length });
  }
  return out.sort((a, b) => b.usual_amount - a.usual_amount || a.vendor.localeCompare(b.vendor));
}

const sumDays = (byDay, from, to, f) => { let t = 0; for (const [d, x] of Object.entries(byDay)) if (d >= from && d <= to) t += f(x); return t; };
const usd = n => `${n < 0 ? '−' : ''}$${Math.round(Math.abs(n)).toLocaleString('en-US')}`;
const when = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

// ---- The forecast. Pure. Every input is plain data; see lib/ops/forecast.js for where each comes from.
//   month, today (New York)     ledger (ledgerFrom)   spend (spendFrom)   expenses (expensesFrom)   budget (budgetFrom)   prior (seasonFrom)
//   payroll: { ok, note, staff: { accrued, scheduled, lines, missing }, faculty: { accrued, scheduled, sessions_scheduled, missing_sessions, lines } } | { ok: false, note }
//   ceiling: the monthly ad ceiling in dollars (0 = none set), ceilingKnown: whether Ops could read that setting
export function compute({ month, today, ledger, spend, expenses, budget, prior, payroll, contractors = null, ceiling = 0, ceilingKnown = true, generatedAt = new Date().toISOString() }) {
  const dim = daysIn(month), cur = today.slice(0, 7), phase = month > cur ? 'future' : month < cur ? 'past' : 'current';
  const start = `${month}-01`, end = `${month}-${pad(dim)}`, upto = phase === 'current' ? today : phase === 'past' ? end : addDays(start, -1);
  const dom = phase === 'current' ? +today.slice(8) : phase === 'past' ? dim : 0, daysLeft = phase === 'current' ? dim - dom : phase === 'future' ? dim : 0;
  const warnings = [];
  const plan = planFrom(budget, month);
  if (!plan.ok) warnings.push('The Budget tab couldn’t be read, so there is no plan to compare with. Costs use only what Ops can see for itself.');
  else if (!plan.hasMonth) warnings.push(`The Budget tab has no column for ${monthName(month)}, so there is no plan for it.`);

  // ---- Revenue so far and the pace
  const L = ledger?.ok ? ledger : { ok: false, byDay: {}, asOf: '' };
  if (!L.ok) warnings.push(ledger?.lacking?.length ? `The Transactions tab has no column headed ${ledger.lacking.map(x => `“${x}”`).join(' or ')}, so sales can’t be read.` : 'The Transactions tab (sales) couldn’t be read, so there is no revenue to go on.');
  else { if (ledger.noFees) warnings.push('The Transactions tab has no “Fees” column, so card fees are estimated as nothing.'); if (ledger.noRefunds) warnings.push('The Transactions tab has no “Refunds” column, so refunds are estimated as nothing.'); }
  const gross = sumDays(L.byDay, start, upto, x => x.gross), refunds = sumDays(L.byDay, start, upto, x => x.refunds), feesSoFar = sumDays(L.byDay, start, upto, x => x.fees), net = gross - refunds;
  const anchor = L.asOf && L.asOf < addDays(today, -1) ? L.asOf : addDays(today, -1), winFrom = addDays(anchor, -(TRAILING_DAYS - 1));
  const pace = sumDays(L.byDay, winFrom, anchor, x => x.gross - x.refunds) / TRAILING_DAYS;
  const paceHasData = L.ok && Object.keys(L.byDay).some(d => d >= winFrom && d <= anchor);
  if (L.ok && L.asOf && daysBetween(L.asOf, today) > STALE_LIVE_DAYS) warnings.push(`The sales list ends on ${when(L.asOf)}, so sales since then are not counted yet.`);

  // ---- Shares: fees and refunds as a part of gross, from the last 3 full months
  const anchorMonth = phase === 'past' ? month : cur, three = [-1, -2, -3].map(k => addMonths(anchorMonth, k));
  const g3 = three.reduce((s, m) => s + sumDays(L.byDay, `${m}-01`, `${m}-31`, x => x.gross), 0), f3 = three.reduce((s, m) => s + sumDays(L.byDay, `${m}-01`, `${m}-31`, x => x.fees), 0), r3 = three.reduce((s, m) => s + sumDays(L.byDay, `${m}-01`, `${m}-31`, x => x.refunds), 0);
  let feeShare = 0, refundShare = 0, shareFrom = 'the last three full months';
  if (g3 > 0) { feeShare = f3 / g3; refundShare = r3 / g3; }
  else if (gross > 0) { feeShare = feesSoFar / gross; refundShare = refunds / gross; shareFrom = 'this month so far'; }
  else if (plan.revenueTotal > 0 && (plan.cost.fees || plan.cost.refunds)) { feeShare = (plan.cost.fees || 0) / plan.revenueTotal; refundShare = (plan.cost.refunds || 0) / plan.revenueTotal; shareFrom = 'the plan'; }
  else { shareFrom = ''; if (L.ok) warnings.push('There is no sales history to work out card fees and refunds from, so they are counted as nothing.'); }
  refundShare = Math.min(0.9, refundShare);
  const phi = feeShare / (1 - refundShare);   // card fees per dollar of net revenue

  // ---- The three projections of net revenue (gross minus refunds) for the whole month
  const low = net + pace * daysLeft;
  const season = phase === 'past' ? null : prior?.factor ? prior : null;
  const factor = season ? season.factor : 1;
  const spendRows = spend?.ok ? spend.rows.filter(r => r.day >= start && r.day <= upto) : [];
  const launches = plan.revenue.filter(r => r.plan > 0 && /cyber monday|black friday|campaign|launch|enrol/i.test(r.line)).map(r => {
    const word = norm(r.line).replace(/\b(campaign|launch|revenue|sales|enrol\w*|ad|spend)\b/g, ' ').trim().split(' ').filter(w => w.length > 3)[0] || '';
    const started = !!word && spendRows.some(s => norm(s.campaign).includes(word));
    return { line: r.line, plan: r2(r.plan), started, counted: phase === 'past' || started ? 0 : r2(r.plan * LAUNCH_SHARE) };
  });
  const launchBonus = daysLeft > 0 ? launches.reduce((s, l) => s + l.counted, 0) : 0;
  const base = net + pace * daysLeft * factor + launchBonus;
  const high = plan.hasMonth && plan.revenueTotal > 0 ? plan.revenueTotal * (1 - refundShare) : null;
  if (high != null && L.ok && base > high * 1.05 && daysLeft > 0) warnings.push('The month is running ahead of its plan, so the plan figure sits below the other projections.');

  // ---- Costs
  const E = expenses?.ok ? expenses : null, expAge = E?.asOf ? daysBetween(E.asOf, today) : null;
  const expStale = !E || !E.asOf || expAge > STALE_EXPENSES_DAYS;
  const exp = {};
  if (E && !expStale) for (const r of E.rows) if (r.day >= start && r.day <= upto) { const k = keyOf(r.category); exp[k] = (exp[k] || 0) + r.amount; }
  const recurring = E ? recurringVendors(E.rows, month, today) : [];
  const softwareToCome = phase === 'past' ? 0 : recurring.filter(v => !v.charged_this_month).reduce((s, v) => s + v.usual_amount, 0);
  const planOf = k => r2(plan.cost[k] || 0);
  const lines = [];
  const add = (key, o) => lines.push({ key, label: LABELS[key], group: BELOW.has(key) ? 'below' : key === 'ads' ? 'ads' : key === 'fees' || key === 'refunds' ? 'variable' : 'operating', plan: planOf(key), actual: null, forecast: 0, source: 'plan', freshness: 'plan', note: '', counted: true, ...o });

  // payroll and faculty
  const P = payroll?.ok ? payroll : null;
  if (!P) warnings.push(payroll?.note || 'The payroll couldn’t be worked out, so payroll and faculty costs use the plan.');
  if (P) {
    const st = P.staff.accrued + P.staff.scheduled;
    add('payroll', st > 0 ? { actual: r2(P.staff.accrued), forecast: r2(st), source: 'payroll', freshness: 'live', note: `${P.staff.lines} pay line${P.staff.lines === 1 ? '' : 's'} from Business › Payroll${P.staff.missing ? `; ${P.staff.missing} still need an amount` : ''}` }
      : { forecast: planOf('payroll'), note: 'Payroll has no staff pay for this month yet, so the plan is used.' });
    const fa = P.faculty.accrued + P.faculty.scheduled, without = P.faculty.missing_sessions || 0;
    add('faculty', fa > 0 ? { actual: r2(P.faculty.accrued), forecast: r2(without > 0 ? Math.max(fa, planOf('faculty')) : fa), source: without > 0 && planOf('faculty') > fa ? 'payroll + plan' : 'payroll', freshness: 'live',
      note: `${P.faculty.sessions_scheduled} session${P.faculty.sessions_scheduled === 1 ? '' : 's'} still to teach this month${without ? `; ${without} session${without === 1 ? ' has' : 's have'} no fee on file, so the plan figure is the floor` : ''}` }
      : { forecast: planOf('faculty'), note: without ? `${without} session${without === 1 ? ' has' : 's have'} no fee on file, so the plan is used.` : 'No teacher fees are on file for this month, so the plan is used.' });
  } else { add('payroll', { forecast: planOf('payroll'), note: 'Payroll couldn’t be read, so the plan is used.' }); add('faculty', { forecast: planOf('faculty'), note: 'Payroll couldn’t be read, so the plan is used.' }); }

  // actual contractor payments (Gusto, imported as monthly totals): the plan line is often far below what is really paid, so the average of what was paid is the floor for teacher fees.
  // Only the per-session (fixed) part is the floor: the hourly part belongs to Payroll & Staff and is only compared with it, so nothing is counted twice.
  const CM = contractors?.ok ? Array.from({ length: CONTRACTOR_MONTHS }, (_, i) => addMonths(month, -(i + 1))).filter(m => contractors.byMonth[m]) : [];
  const avg = k => (CM.length ? CM.reduce((s, m) => s + contractors.byMonth[m][k], 0) / CM.length : 0);
  const cx = CM.length >= MIN_CONTRACTOR_MONTHS ? { total: avg('total'), fixed: avg('fixed'), hourly: avg('hourly') } : null;
  if (contractors?.ok && !cx) warnings.push(`Only ${CM.length} earlier month${CM.length === 1 ? '' : 's'} of contractor payments ${CM.length === 1 ? 'is' : 'are'} imported (at least ${MIN_CONTRACTOR_MONTHS} are needed), so they are not used yet.`);
  if (cx) {
    const fl = lines.find(l => l.key === 'faculty');
    if (fl.forecast < cx.fixed) { fl.note = `${fl.note ? fl.note + '; ' : ''}raised to the average of what was really paid in teaching fees over the last ${CM.length} months (${usd(cx.fixed)})`; fl.forecast = r2(cx.fixed); fl.source = fl.source.includes('payroll') ? 'payroll + payments average' : 'payments average'; fl.freshness = 'manual'; }
    const hp = P ? P.staff.hourly || 0 : null;
    if (hp != null && cx.hourly > 0 && hp < cx.hourly * 0.5) warnings.push(`Gusto shows about ${usd(cx.hourly)} a month of hourly contractor pay, but Payroll has only ${usd(hp)} for hourly staff this month, so Payroll & Staff may be low.`);
  }
  const cxOut = contractors?.ok ? { used: !!cx, months_used: CM.length, plan: planOf('faculty'), average_total: r2(avg('total')), average_fixed: r2(avg('fixed')), average_hourly: r2(avg('hourly')), as_of: contractors.asOf || null,
    message: CM.length ? `Budget says ${usd(planOf('faculty'))} a month for faculty and contractors; the last ${CM.length} month${CM.length === 1 ? '' : 's'} of actual contractor payments averaged ${usd(avg('total'))} (${usd(avg('fixed'))} in per-session fees, ${usd(avg('hourly'))} hourly).` : 'No earlier months of contractor payments are imported yet.',
    split: CM.slice().reverse().map(m => ({ month: m, total: r2(contractors.byMonth[m].total), fixed: r2(contractors.byMonth[m].fixed), hourly: r2(contractors.byMonth[m].hourly), payments: contractors.byMonth[m].payments, pending: r2(contractors.byMonth[m].pending || 0) })) } : null;

  // bank-list lines
  const fromBank = (key, extra = 0) => {
    const p = planOf(key);
    if (expStale) return add(key, { forecast: p, note: E ? `From the plan: the bank list was last imported on ${when(E.asOf)}.` : 'From the plan: the bank list couldn’t be read.', freshness: 'plan' });
    const a = r2(exp[key] || 0), f = r2(Math.max(p, a + extra));
    add(key, { actual: a, forecast: f, source: a > p || (extra && a + extra > p) ? 'bank list' : p ? 'bank list + plan' : 'bank list', freshness: 'manual', note: extra ? `Includes ${usd(extra)} of regular charges not yet seen this month.` : '' });
  };
  fromBank('software', softwareToCome); fromBank('facility'); fromBank('professional'); fromBank('other');

  // ads
  const planAds = planOf('ads'), spentAds = spend?.ok ? r2(sumDays(spend.byDay, start, upto, x => x)) : null;
  let remainingAds = 0;
  if (daysLeft > 0) { remainingAds = Math.max(0, planAds - (spentAds || 0)); if (ceiling > 0) remainingAds = Math.min(remainingAds, Math.max(0, ceiling - (spentAds || 0))); }
  if (!ceilingKnown) warnings.push('Ops couldn’t read the ad-spending ceiling just now, so the planned ad spend is not capped by it.');
  add('ads', spend?.ok ? { actual: spentAds, forecast: r2((spentAds || 0) + remainingAds), source: 'ad spend + plan', freshness: 'daily', note: ceiling > 0 && planAds - (spentAds || 0) > remainingAds ? `Held to the ${usd(ceiling)} monthly ceiling.` : '' }
    : { forecast: planAds, note: 'The Ad Spend tab couldn’t be read, so the plan is used.' });

  // card fees and refunds (variable: they follow sales)
  add('fees', { actual: L.ok ? r2(feesSoFar) : null, forecast: r2(phi * base), source: 'sales ledger', freshness: 'live', note: shareFrom ? `${Math.round(feeShare * 1000) / 10}% of sales, from ${shareFrom}` : '' });
  add('refunds', { actual: L.ok ? r2(refunds) : null, forecast: r2(refundShare * (base / (1 - refundShare))), source: 'sales ledger', freshness: 'live', counted: false, note: 'Already taken off revenue above, so it is not counted twice.' });

  // below the line
  for (const k of ['loan', 'taxes', 'owner']) fromBank(k);

  const sum = f => r2(lines.filter(f).reduce((s, l) => s + l.forecast, 0));
  const fixedOperating = sum(l => l.counted && l.group !== 'below' && l.group !== 'variable'), below = sum(l => l.group === 'below');
  const neededOp = fixedOperating / (1 - phi), neededFull = (fixedOperating + below) / (1 - phi);
  const feesBase = r2(phi * base), costsOpBase = r2(fixedOperating + feesBase), costsFullBase = r2(fixedOperating + below + feesBase);

  const gap = x => ({ operating: r2(neededOp - x), full: r2(neededFull - x) });
  const proj = { low, base, high };
  const gaps = { low: gap(low), base: gap(base), high: high == null ? null : gap(high) };

  // ---- Status and posture
  const dataOk = L.ok && (paceHasData || gross > 0 || phase === 'past');
  let band = 'unknown', reason = '';
  if (!dataOk) reason = 'There are no recent sales on the Transactions tab to project from, so Ops can’t say whether the month covers its costs.';
  else if (base >= neededFull) { band = 'on_track'; reason = `The expected ${usd(base)} covers all the costs (${usd(neededFull)} needed).`; }
  else if (base >= neededOp) { band = 'watch'; reason = `The expected ${usd(base)} covers the running costs (${usd(neededOp)}) but not the loan, tax and owner payments as well (${usd(neededFull)} in all).`; }
  else { band = 'short'; reason = `The expected ${usd(base)} does not cover the running costs of ${usd(neededOp)}; it is ${usd(neededOp - base)} short.`; }
  const LABEL = { on_track: 'On track', watch: 'Watch', short: 'Short', unknown: 'Not enough to say' };
  let posture = null;
  if (phase === 'current') {
    const reasons = [];
    let state = 'normal';
    if (band === 'short') { state = 'protect'; reasons.push(`The month is expected to end ${usd(neededOp - base)} short of its running costs, so the ads should not stretch for more.`); }
    else if (band === 'on_track' && base >= neededFull * (1 + PUSH_MARGIN) && dom / dim >= 0.5) { state = 'push'; reasons.push(`The month is more than half over and the expected ${usd(base)} is at least ${Math.round(PUSH_MARGIN * 100)}% over the ${usd(neededFull)} it needs, so there is room to widen what works.`); }
    else if (band === 'unknown') reasons.push('Not enough sales information to judge the month, so nothing is changed.');
    else reasons.push(band === 'watch' ? 'The month covers its running costs but is thin on the rest, so the ads carry on as normal.' : 'The month is on track without a big margin, or is not yet half over, so the ads carry on as normal.');
    posture = { state, reasons };
  }

  // ---- Required per day, and what the ads would need to return
  const perDay = x => (daysLeft > 0 ? r2(Math.max(0, x - net) / daysLeft) : null);
  const gapForAds = Math.max(0, neededFull - base);
  const returnNeeded = remainingAds > 0 ? Math.round((gapForAds / remainingAds) * 100) / 100 : null;

  // ---- What is still to come this month
  const to = [];
  if (P && daysLeft > 0) { const money_ = P.staff.scheduled + P.faculty.scheduled; if (money_ > 0 || P.faculty.sessions_scheduled) to.push({ kind: 'pay', text: `Staff and teacher pay still to come: ${P.faculty.sessions_scheduled} session${P.faculty.sessions_scheduled === 1 ? '' : 's'} to teach and the month’s staff pay`, amount: r2(money_) }); }
  if (remainingAds > 0) to.push({ kind: 'ads', text: 'Ad spending still planned for the month', amount: r2(remainingAds) });
  if (daysLeft > 0) for (const v of recurring.filter(v => !v.charged_this_month)) to.push({ kind: 'vendor', text: `${v.vendor}: usually charged each month, not seen yet`, amount: v.usual_amount });
  for (const l of launches.filter(l => l.counted > 0)) to.push({ kind: 'launch', text: `${l.line} (planned ${usd(l.plan)}, counted at ${Math.round(LAUNCH_SHARE * 100)}% until its ads start)`, amount: l.counted });

  // ---- Where each source stands
  const thisMonthPaid = contractors?.ok ? contractors.byMonth[month] : null, prev = P?.prev || null;
  const cash = { contractors: { paid_so_far_this_month: thisMonthPaid ? r2(thisMonthPaid.total) : null, pending_this_month: thisMonthPaid ? r2(thisMonthPaid.pending || 0) : null,
    expected_from_last_months_work: prev ? r2(prev.faculty + prev.hourly) : cx ? r2(cx.fixed + cx.hourly) : null, accrual_this_months_work: lines.find(l => l.key === 'faculty').forecast,
    note: 'Teachers and hourly contractors are paid in the first two weeks of the NEXT month, so the cash that leaves the bank this month is mostly last month’s work; the cost lines above count the month the work is done in.' } };
  const asOfNote = (name, kind, ok, asOf, limit, note = '') => ({ name, kind, ok: !!ok, as_of: asOf || null, stale: !ok || (limit != null && !!asOf && daysBetween(asOf, today) > limit) || (limit != null && !asOf), note });
  const freshness = [
    asOfNote('Sales (Transactions tab)', 'live', L.ok, L.asOf, STALE_LIVE_DAYS, L.ok ? 'Filled automatically from Stripe, PayPal and the rest.' : 'Couldn’t be read.'),
    asOfNote('Ad spend (Ad Spend tab)', 'daily', spend?.ok, spend?.asOf, STALE_LIVE_DAYS, spend?.ok ? 'Meta spend, filled every day.' : 'Couldn’t be read.'),
    asOfNote('Bank list (Expenses tab)', 'manual', E, E?.asOf, STALE_EXPENSES_DAYS, E ? (expStale ? `Last imported on ${when(E.asOf)}: too old to trust for this month, so the plan is used.` : 'Imported by hand from the bank, about once a month.') : 'Couldn’t be read, so the plan is used.'),
    { name: 'Plan (Budget tab)', kind: 'plan', ok: plan.ok && plan.hasMonth, as_of: null, stale: false, note: 'A plan, edited by hand; when it was last changed is not recorded.' },
    { name: 'Earlier years (Prior Years tab)', kind: 'history', ok: !!prior?.ok, as_of: null, stale: false, note: prior?.factor ? prior.note : (prior?.note || 'Not used.') },
    { name: 'Payroll and teacher fees', kind: 'live', ok: !!P, as_of: today, stale: !P, note: P ? 'Worked out now by the dashboard (Business › Payroll).' : (payroll?.note || 'Couldn’t be worked out.') },
    ...(contractors ? [{ name: 'Contractor payments (Gusto import)', kind: 'manual', ok: !!contractors.ok, as_of: contractors.asOf || null, stale: !contractors.ok || !contractors.asOf || daysBetween(contractors.asOf, today) > STALE_PAYMENTS_DAYS, note: contractors.ok ? 'Monthly totals imported by a director from Gusto’s report; nothing about any person is kept.' : 'No payments report has been imported yet.' }] : []),
  ];
  if (expStale && phase !== 'past') warnings.push(E ? `Costs so far are from the plan, because the bank list was last imported on ${when(E.asOf)}.` : 'Costs so far are from the plan, because the bank list couldn’t be read.');

  const monthWord = monthName(month);
  let headline;
  if (band === 'unknown') headline = `${monthWord}: ${reason}`;
  else {
    const g = r2(neededFull - base), cover = g > 0 ? `${usd(g)} short of covering all of them` : `${usd(-g)} ahead of covering all of them`;
    headline = phase === 'future' ? `${monthWord} hasn’t started: sales are expected to reach about ${usd(base)}; costs are about ${usd(costsFullBase)}; that is ${cover}.`
      : `${monthWord} so far: ${usd(net)} in, expected to end around ${usd(base)}; costs are about ${usd(costsFullBase)}; that is ${cover}.`;
  }

  return {
    version: 1, generated_at: generatedAt, month, today, phase, days_in_month: dim, days_elapsed: dom, days_left: daysLeft,
    status: { band, label: LABEL[band], reason }, headline, posture,
    revenue: {
      gross_so_far: r2(gross), refunds_so_far: r2(refunds), net_so_far: r2(net), fees_so_far: r2(feesSoFar), trailing_daily_net: r2(pace), trailing_window: { from: winFrom, to: anchor },
      projections: {
        low: { net: r2(low), how: `The last ${TRAILING_DAYS} days’ average day (${usd(pace)}) carried on for the ${daysLeft} days left.` },
        base: { net: r2(base), how: `${factor !== 1 ? `Low, with the days left scaled by the season (×${factor}) ` : 'Low '}${launchBonus ? `plus ${usd(launchBonus)} for planned launches (${Math.round(LAUNCH_SHARE * 100)}% of plan until their ads start).` : '(no planned launches to add).'}`.trim(), season_factor: factor, launches_counted: r2(launchBonus) },
        high: { net: high == null ? null : r2(high), how: high == null ? 'There is no revenue plan for this month.' : `The Budget plan for the month (${usd(plan.revenueTotal)}) less the usual refunds.` },
      },
      seasonal: season ? { factor: season.factor, raw: season.raw, years: season.years, note: season.note } : null, launches, fees_share: Math.round(feeShare * 10000) / 10000, refunds_share: Math.round(refundShare * 10000) / 10000, shares_from: shareFrom,
      disclaimer: 'Projections, not promises.',
    },
    costs: { lines: lines.map(l => ({ ...l })), operating_forecast: costsOpBase, full_forecast: costsFullBase, below_the_line: r2(below), assumes: 'Card fees are shown at the base projection.' },
    break_even: { operating: r2(neededOp), full: r2(neededFull), per_day_operating: perDay(neededOp), per_day_full: perDay(neededFull), basis: 'Net revenue (sales minus refunds) the month needs to pay for itself.' },
    gap: gaps,
    ads: { spent_so_far: spentAds, planned: r2(planAds), remaining_planned: r2(remainingAds), monthly_ceiling: ceiling > 0 ? r2(ceiling) : null, forecast: lines.find(l => l.key === 'ads').forecast, return_needed: returnNeeded, return_line: RETURN_LINE,
      return_note: returnNeeded == null ? 'There is no ad budget left this month, so there is nothing to measure the gap against.' : `If the whole ${usd(gapForAds)} gap had to come from the ${usd(remainingAds)} of ad spending still planned, each $1 would need to bring back about $${returnNeeded.toFixed(2)} (the usual line is $${RETURN_LINE.toFixed(2)}). This is only a rough measure: it does not follow which sale came from which ad.` },
    contractors: cxOut, cash_view: cash, recurring_tech: recurring, still_to_come: to, freshness, warnings, caveats: CAVEATS,
  };
}

export const CAVEATS = [
  'These are projections, not promises. They carry today’s pace forward; a launch, a holiday or a slow week can change the month.',
  'Revenue is counted as sales minus refunds, so refunds are not subtracted again as a cost.',
  'Payroll and teacher fees come from Business › Payroll as it stands now; anything not entered there yet is not here.',
  'Rent, software, tax and other bank costs come from the bank list only while it is fresh; otherwise the plan is used.',
];
