// The bank feed (Jake, 10 Dec 2026: "connect to a live financial feed to keep the cash and operating profits up to date").
// Relay → Plaid (lib/ops/plaid.js) → here → the EP Revenue & Metrics System sheet, the same sheet Finance already reads:
//  - Cash: the connected checking and savings balances, added up, go to Config "Relay cash balance ($)" and "Cash balance as of".
//  - Operating profit: money out of those accounts becomes rows on the Expenses tab, in the shape the monthly bank import uses
//    (Date, Payee, Category, Program, Amount, Account, Notes, Bank reference "plaid:<id>"), so the sheet's own P&L formulas count
//    them. Month (B) and P&L line (G) are the sheet's formulas and are never written. Money in is left alone: sales come in from
//    Stripe and PayPal already. Pending charges wait until they post.
//  - A category comes from how the same payee was filed before; a payee never seen gets "Other Expense" and is listed under
//    "To check" so a director can change it here. A move between two connected accounts is a "Transfer between accounts".
//  - Only rows dated after the last row the monthly import already brought in for that account are added, and a row already
//    on the tab (same reference, or same account, date and amount) is never added twice.
// Logins live in the dashboard's Neon database (table ops_bank), the Plaid access key encrypted (AES-256-GCM, key from
// BANK_TOKEN_KEY, else derived from PLAID_SECRET). Without DATABASE_URL (tests) they live in memory.
import crypto from 'crypto';
import { neon } from '@neondatabase/serverless';
import { plaid, plaidConfigured } from './plaid';
import { readRange, writeCells, appendRows } from '../google';
import { metricsSheetId } from './metrics';
import { CATEGORIES } from '../../app/ops/business/bankcategories';

const url = () => process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
let sqlFn = null;
const sql = () => (sqlFn ||= neon(url()));
const mem = (globalThis.__epBank ||= new Map());
let ready = null;
function ensure() {
  if (!url()) return Promise.resolve();
  return (ready ||= sql()`CREATE TABLE IF NOT EXISTS ops_bank (id text PRIMARY KEY, kind text NOT NULL, data jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())`
    .catch(e => { ready = null; throw e; }));
}
async function all(kind) { await ensure(); return url() ? (await sql()`SELECT data FROM ops_bank WHERE kind = ${kind} ORDER BY id`).map(r => r.data) : [...mem.values()].filter(d => d.kind === kind); }
async function put(rec) {
  await ensure();
  if (url()) await sql()`INSERT INTO ops_bank (id, kind, data, updated_at) VALUES (${rec.id}, ${rec.kind}, ${JSON.stringify(rec)}::jsonb, now())
    ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`;
  else mem.set(rec.id, rec);
  return rec;
}
async function drop(id) { await ensure(); if (url()) await sql()`DELETE FROM ops_bank WHERE id = ${id}`; else mem.delete(id); }

// The access key, sealed
const key = () => crypto.createHash('sha256').update(process.env.BANK_TOKEN_KEY || `ep-bank:${process.env.PLAID_SECRET || ''}`).digest();
const seal = t => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key(), iv); const out = Buffer.concat([c.update(t, 'utf8'), c.final()]); return [iv, c.getAuthTag(), out].map(b => b.toString('base64')).join('.'); };
const unseal = s => { const [iv, tag, out] = String(s).split('.').map(x => Buffer.from(x, 'base64')); const d = crypto.createDecipheriv('aes-256-gcm', key(), iv); d.setAuthTag(tag); return Buffer.concat([d.update(out), d.final()]).toString('utf8'); };

export { CATEGORIES };
const GUESS = 'Other Expense';
// A first guess for a payee the feed hasn't seen filed before (Jake, 10 Dec 2026: "I don't want an infinite scroll of transactions"):
// the payee's name, then Plaid's own category. A guess is still listed under To check, but already picked, once per payee.
const RULES = [
  [/jacob parkinson|kyle parkinson|owner draw/i, 'Owner Draw / Personal'],
  [/\b(irs|eftps|tax(es)?|franchise tax|dept of revenue|department of taxation)\b/i, 'Taxes'],
  [/gusto|adp\b|payroll/i, 'Payroll & Staff'],
  [/shopify capital|sba\b|loan|american express|amex|capital one|credit card|card payment/i, 'Loan & Credit Card Payments'],
  [/facebook|meta platforms|fb ads?\b/i, 'Meta ads (paid from bank)'],
  [/vercel|google|zoom|circle|kit\b|convertkit|kajabi|uscreen|samcart|make\b|integromat|zapier|motion|notion|slack|adobe|canva|descript|dropbox|github|digitalocean|openai|anthropic|claude|quickbooks|intuit|xero|squarespace|godaddy|namecheap|cloudflare|resend|twilio|zendesk|calendly|vimeo|apple\.com|microsoft|speechify|klaviyo|airtable|figma|loom|1password|lastpass/i, 'Software & Subscriptions'],
  [/verizon|xfinity|comcast|at&t|t-mobile|con ed|coned|national grid|wework|regus|rent\b/i, 'Office & Utilities'],
  [/lulu|usps|ups\b|fedex|dhl|shipstation|printful/i, 'Fulfillment & Shipping'],
  [/attorney|law\b|legal|cpa|accounting|bookkeep|pro 31/i, 'Professional Services'],
  [/insurance|hiscox|next insurance|geico|state farm/i, 'Insurance'],
  [/airline|airways|delta|united|american air|british airways|easyjet|ryanair|hotel|airbnb|marriott|hilton|uber|lyft|amtrak|trainline/i, 'Travel'],
  [/relay.*fee|banking fee|wire fee|bank fee/i, 'Other Expense'],
];
const PFC = { LOAN_PAYMENTS: 'Loan & Credit Card Payments', RENT_AND_UTILITIES: 'Office & Utilities', TRAVEL: 'Travel', BANK_FEES: 'Other Expense', GOVERNMENT_AND_NON_PROFIT: 'Taxes' };
export const suggest = (payee, pfc = '') => (RULES.find(([re]) => re.test(payee)) || [])[1] || PFC[pfc] || GUESS;
const FEED_NOTE = 'From the bank feed';
const CHECK_NOTE = 'From the bank feed: check the category';
const EXP = 'Expenses';
const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const first = s => norm(s).split(' ')[0] || '';
const money = v => Math.round(Number(String(v ?? '').replace(/[^0-9.-]/g, '')) * 100) / 100 || 0;
const label = (inst, a) => `${inst || 'Bank'} ${a.mask || a.name || ''}`.trim();

// What the dashboard shows: the connections, their accounts and balances, the last sync, and the rows still to check
export async function bankStatus() {
  const items = (await all('item')).map(({ token, ...rest }) => rest);
  const last = (await all('sync')).at(-1) || null;
  const cash = items.flatMap(i => i.accounts || []).filter(a => a.type === 'depository').reduce((s, a) => s + (a.balance || 0), 0);
  return { configured: plaidConfigured(), items, last, cash, asOf: items.map(i => i.balances_at).filter(Boolean).sort().at(-1) || '' };
}

export async function linkToken(user) {
  const j = await plaid('/link/token/create', {
    client_name: 'Embodied Philosophy Ops', language: 'en', country_codes: ['US'], user: { client_user_id: crypto.createHash('sha256').update(user.email).digest('hex').slice(0, 32) },
    products: ['transactions'], transactions: { days_requested: 180 },
    ...(process.env.PLAID_REDIRECT_URI ? { redirect_uri: process.env.PLAID_REDIRECT_URI } : {}),
  });
  return j.link_token;
}

export async function connect({ publicToken, institution }, user) {
  const j = await plaid('/item/public_token/exchange', { public_token: publicToken });
  const rec = await put({ id: `item:${j.item_id}`, kind: 'item', item_id: j.item_id, token: seal(j.access_token), institution: String(institution || 'Bank').replace(/ Financial$/, ''),
    connected_by: user.name || user.email, connected_at: new Date().toISOString(), cursor: '', accounts: [] });
  return rec.id;
}

export async function disconnect(id, user) {
  const it = (await all('item')).find(x => x.id === id);
  if (!it) throw new Error('That bank connection is already gone.');
  await plaid('/item/remove', { access_token: unseal(it.token) }).catch(e => { if (e.status !== 400) throw e; });
  await drop(id);
  await put({ id: `sync:${Date.now()}`, kind: 'sync', at: new Date().toISOString(), note: `${it.institution} disconnected by ${user.name || user.email}` });
}

// The Expenses tab as the feed needs it: rows with their sheet row number, what's already there, and how payees were filed
async function readExpenses() {
  const values = await readRange(metricsSheetId(), `'${EXP}'!A1:J6000`, { fresh: true, render: 'UNFORMATTED_VALUE' });
  const h = values.findIndex(r => String(r[0]).trim() === 'Date');
  if (h < 0) throw new Error('The Expenses tab has no header row (Date, Month, Payee…).');
  const toDate = v => typeof v === 'number' ? new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10) : String(v || '').slice(0, 10);
  const rows = values.slice(h + 1).map((r, i) => ({ row: h + 2 + i, date: toDate(r[0]), payee: String(r[2] || ''), category: String(r[3] || ''), program: String(r[4] || ''),
    amount: money(r[5]), account: String(r[7] || ''), notes: String(r[8] || ''), ref: String(r[9] || '') })).filter(r => r.date);
  return { rows, header: h + 1 };
}
function history(rows) {
  const by = new Map();
  for (const r of rows) if (r.category && !r.notes.startsWith(CHECK_NOTE)) for (const k of [norm(r.payee), first(r.payee)]) if (k) {
    const m = by.get(k) || new Map(); m.set(r.category, { n: (m.get(r.category)?.n || 0) + 1, program: r.program, notes: r.notes.startsWith(FEED_NOTE) ? '' : r.notes }); by.set(k, m);
  }
  return payee => {
    const m = by.get(norm(payee)) || by.get(first(payee));
    if (!m) return null;
    const [[category, v], ...rest] = [...m.entries()].sort((a, b) => b[1].n - a[1].n);
    return { category, program: v.program, notes: v.notes, sure: !rest.length || v.n >= 3 * rest[0][1].n };
  };
}

// One run: balances, then new money out. dry: work it all out, write nothing.
export async function syncBank({ dry = false } = {}) {
  const items = await all('item');
  if (!items.length) return { skipped: true, reason: 'No bank is connected yet.' };
  const exp = await readExpenses();
  const filedAs = history(exp.rows);
  const seenRef = new Set(exp.rows.map(r => r.ref).filter(x => x.startsWith('plaid:')));
  const seenKey = new Set(exp.rows.map(r => `${r.account.split(' (')[0]}|${r.date}|${r.amount.toFixed(2)}`));
  // The monthly import's last row per account: the feed starts after it
  const lastImported = {};
  for (const r of exp.rows) if (!r.ref.startsWith('plaid:')) { const a = r.account.split(' (')[0]; if (!lastImported[a] || r.date > lastImported[a]) lastImported[a] = r.date; }
  const out = [], moves = [], errors = [];
  let cash = 0, asOf = '';
  for (const it of items) {
    try {
      const token = unseal(it.token);
      const bal = await plaid('/accounts/balance/get', { access_token: token });
      const accounts = bal.accounts.map(a => ({ id: a.account_id, name: a.official_name || a.name, mask: a.mask || '', type: a.type, subtype: a.subtype, balance: a.balances.current ?? 0, available: a.balances.available ?? null }));
      it.accounts = accounts; it.balances_at = new Date().toISOString();
      cash += accounts.filter(a => a.type === 'depository').reduce((s, a) => s + (a.balance || 0), 0);
      asOf = it.balances_at;
      let cursor = it.cursor || '', more = true, added = [], guard = 0;
      while (more && guard++ < 50) {
        const j = await plaid('/transactions/sync', { access_token: token, cursor: cursor || undefined, count: 500 });
        added = added.concat(j.added || [], j.modified || []); cursor = j.next_cursor; more = j.has_more;
      }
      for (const t of added) {
        const a = accounts.find(x => x.id === t.account_id);
        if (!a || a.type !== 'depository' || t.pending) continue;
        moves.push({ t, a, inst: it.institution });
      }
      it.next_cursor = cursor;
      delete it.error;
    } catch (e) { it.error = e.code === 'ITEM_LOGIN_REQUIRED' ? 'The bank wants you to sign in again: disconnect and connect it again.' : String(e.message).slice(0, 160); errors.push(`${it.institution}: ${it.error}`); }
  }
  // Money moving between two connected accounts (same amount, out of one and into another, within three days)
  const ins = moves.filter(m => m.t.amount < 0);
  for (const m of moves.filter(x => x.t.amount > 0)) {
    const acct = label(m.inst, m.a), date = m.t.authorized_date || m.t.date, amt = money(m.t.amount);
    if (lastImported[acct] && date <= lastImported[acct]) continue;
    if (seenRef.has(`plaid:${m.t.transaction_id}`) || seenKey.has(`${acct}|${date}|${amt.toFixed(2)}`)) continue;
    const pair = ins.find(x => x.a.id !== m.a.id && money(-x.t.amount) === amt && Math.abs(Date.parse(x.t.date) - Date.parse(m.t.date)) <= 3 * 864e5);
    const payee = m.t.merchant_name || m.t.counterparties?.[0]?.name || m.t.name || 'Unknown';
    const pfc = m.t.personal_finance_category?.primary || '';
    const known = pair ? { category: 'Transfer between accounts', program: 'General / Overhead', notes: `To ${label(pair.inst, pair.a)}`, sure: true }
      : filedAs(payee) || { category: suggest(payee, pfc), program: 'General / Overhead', notes: '', sure: false };
    const category = known?.category || GUESS, sure = !!known?.sure;
    out.push({ date, payee, category, program: known?.program || 'General / Overhead', amount: amt, account: acct,
      notes: sure ? (known.notes ? `${known.notes} · ${FEED_NOTE}` : FEED_NOTE) : CHECK_NOTE, ref: `plaid:${m.t.transaction_id}` });
    seenRef.add(`plaid:${m.t.transaction_id}`);
  }
  out.sort((x, y) => x.date.localeCompare(y.date));
  if (!dry) {
    if (out.length) await appendRows(metricsSheetId(), `'${EXP}'!A:J`, out.map(r => [r.date, null, r.payee, r.category, r.program, r.amount, null, r.account, r.notes, r.ref]), { typed: true });
    if (items.some(i => i.accounts?.length && !i.error)) await writeCash(cash, asOf);
    for (const it of items) { if (it.next_cursor) it.cursor = it.next_cursor; delete it.next_cursor; await put(it); }
  }
  const rec = { id: `sync:${Date.now()}`, kind: 'sync', at: new Date().toISOString(), dry, added: out.length, toCheck: out.filter(r => r.notes === CHECK_NOTE).length, cash, errors };
  if (!dry) { await put(rec); for (const old of (await all('sync')).slice(0, -20)) await drop(old.id); }
  return { ...rec, rows: dry ? out : undefined };
}

// Config "Relay cash balance ($)" and "Cash balance as of", found by their labels
async function writeCash(cash, at) {
  const cfg = await readRange(metricsSheetId(), "'Config'!A1:A40", { fresh: true });
  const rowOf = re => cfg.findIndex(r => re.test(String(r[0] || ''))) + 1;
  const b = rowOf(/cash balance \(\$\)/i), d = rowOf(/cash balance as of/i);
  const when = new Date(at).toLocaleString('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: 'numeric', minute: '2-digit' });
  const [md, time] = when.split(', '), [mm, dd, yy] = md.split('/');
  const cells = [];
  if (b) cells.push({ range: `'Config'!B${b}`, value: Math.round(cash * 100) / 100 });
  if (d) cells.push({ range: `'Config'!B${d}`, value: `${yy}-${mm}-${dd} ${time} ET` });
  if (cells.length) await writeCells(metricsSheetId(), cells, { typed: true });
}

// The feed's rows still to check, one line per payee (with how many, the total, and a suggested category), and filing them
export async function toCheck() {
  const { rows } = await readExpenses();
  const by = new Map();
  for (const r of rows.filter(x => x.notes === CHECK_NOTE)) {
    const k = norm(r.payee) || r.payee, g = by.get(k) || { payee: r.payee, count: 0, total: 0, rows: [], first: r.date, last: r.date, category: r.category };
    g.count++; g.total = Math.round((g.total + r.amount) * 100) / 100; g.rows.push(r.row); if (r.date < g.first) g.first = r.date; if (r.date > g.last) g.last = r.date;
    by.set(k, g);
  }
  return [...by.values()].map(g => ({ ...g, suggested: g.category && g.category !== GUESS ? g.category : suggest(g.payee) })).sort((a, b) => b.total - a.total);
}
// rows: the sheet rows to file (every payment of one payee, or every payee at once with their own categories)
export async function setCategory({ rows: list }) {
  const { rows } = await readExpenses();
  const cells = [];
  for (const { row, category } of list || []) {
    if (!CATEGORIES.includes(category)) throw new Error('Pick one of the categories.');
    const r = rows.find(x => x.row === Number(row));
    if (!r || !r.ref.startsWith('plaid:')) throw new Error('That row has moved. Reload and try again.');
    cells.push({ range: `'${EXP}'!D${r.row}`, value: category }, { range: `'${EXP}'!I${r.row}`, value: FEED_NOTE });
  }
  for (let i = 0; i < cells.length; i += 400) await writeCells(metricsSheetId(), cells.slice(i, i + 400));
  return list.length;
}
