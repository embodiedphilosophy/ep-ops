// Ledger → Kit: purchase source + customer profile (replaces the Make scenario of that name, which ran every 15
// minutes). For each new sale in the EP Revenue & Metrics System's Transactions tab that has a buyer email and no
// Source yet: look the buyer up in Kit, write Source and Campaign back to the row (columns P and Q), and, when
// they're in Kit, tag them "Stage: Customer" and update their customer fields (last_purchase_date, first_product,
// first_source, lifetime_value).
// The Source cell is what marks a row as done, so it is written first: a row is never counted twice in
// lifetime_value, even if a run stops halfway.
// Dry run unless LEDGER_KIT=live and the back-office jobs run here (OPS_LIVE=1). Switch the Make scenario off at
// the same moment as LEDGER_KIT=live, or every sale is counted twice in lifetime_value.
import { readRange, writeCells } from '../google';
import { findSubscriber, addTag, updateSubscriberFields } from '../kit';
import { jobsHere } from '../crongate';

export const REVENUE_SHEET = () => process.env.REVENUE_SHEET_ID || '1gK_02Szjd76AYEUCNcUHAXZtJZh5PYIwSpzrek4OSYs';
const TAB = 'Transactions';
const FIRST_ROW = 757;            // the Make scenario only enriched rows after 756
const STAGE_CUSTOMER = 24312402;  // Kit tag "Stage: Customer"
// Columns (as the Make scenario read them): A date, G amount, H product, J customer (sometimes the email), O email, P source, Q campaign
const C = { date: 0, amount: 6, product: 7, customer: 9, email: 14, source: 15, campaign: 16 };

export const isLive = () => process.env.LEDGER_KIT === 'live' && jobsHere();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const cell = (row, i) => String(row[i] ?? '').trim();

export function emailOf(row) {
  const e = cell(row, C.email) || (cell(row, C.customer).includes('@') ? cell(row, C.customer) : '');
  return e.toLowerCase();
}

// "$1,234.50" → 1234.5, "($20.00)" → -20, "" → 0
export function money(v) {
  const n = parseFloat(String(v ?? '').replace(/\$/g, '').replace(/,/g, '').replace(/\(/g, '-').replace(/\)/g, '').trim());
  return Number.isFinite(n) ? n : 0;
}

// What to write for one row, given the Kit subscriber (or null) — the Make scenario's formulas
export function planRow(row, sub) {
  const f = sub?.fields || {};
  const source = f.utm_source || f.first_source || f.heard_from || (sub ? 'Kit (no source)' : 'Not in Kit');
  const campaign = f.utm_campaign || f.first_campaign || '';
  if (!sub) return { source, campaign, kit: null };
  const fields = {
    last_purchase_date: cell(row, C.date),
    first_product: f.first_product || cell(row, C.product),
    first_source: f.first_source || f.utm_source || f.heard_from || '',
    lifetime_value: String(Math.round(((parseFloat(f.lifetime_value) || 0) + money(row[C.amount])) * 100) / 100),
  };
  for (const k of Object.keys(fields)) if (fields[k] === '') delete fields[k];   // never blank out a field
  return { source, campaign, kit: { id: sub.id, fields } };
}

export async function run({ dry = !isLive(), limit = 30, budgetMs = 50_000 } = {}) {
  const start = Date.now();
  const rows = await readRange(REVENUE_SHEET(), `'${TAB}'!A${FIRST_ROW}:Q`, { fresh: true });
  const todo = [];
  rows.forEach((row, i) => { if (emailOf(row) && !cell(row, C.source)) todo.push({ n: FIRST_ROW + i, row }); });
  const out = { dry, waiting: todo.length, done: 0, failed: 0, left: 0, results: [] };
  for (const { n, row } of todo.slice(0, limit)) {
    if (Date.now() - start > budgetMs) break;
    const email = emailOf(row);
    try {
      const sub = await findSubscriber(email);
      const p = planRow(row, sub);
      if (dry) { out.results.push({ row: n, in_kit: !!sub, source: p.source, campaign: p.campaign, fields: p.kit?.fields || null }); out.done++; continue; }
      // Source first: it marks the row as done, so lifetime_value is never added twice
      await writeCells(REVENUE_SHEET(), [{ range: `'${TAB}'!P${n}`, value: p.source }, { range: `'${TAB}'!Q${n}`, value: p.campaign }], { typed: true });
      if (p.kit) {
        await addTag(STAGE_CUSTOMER, email);
        await updateSubscriberFields(p.kit.id, p.kit.fields);
      }
      out.done++;
      await sleep(400);   // Kit allows 120 requests a minute
    } catch (e) {
      out.failed++;
      out.results.push({ row: n, error: String(e.message).slice(0, 200) });
    }
  }
  out.left = todo.length - out.done - out.failed;
  out.results = out.results.slice(0, 30);
  return out;
}
