// Gusto: Payroll's "Push to Gusto". Ops talks to Gusto's own API (an OAuth app EP registers at dev.gusto.com).
//
//   connect   a director signs in to Gusto once (Payroll › Settings › Connect Gusto). The tokens are kept, encrypted
//             with OPS_SECRET, in the dashboard's Neon database (table ops_gusto). Gusto access tokens last two hours
//             and every refresh hands back a new refresh token, which replaces the old one.
//   push      a finalized month's lines to pay (Pay manually) are added up per person, each person is matched to their
//             Gusto contractor (email, then exact name, else picked by hand and remembered on the "Gusto Matches" tab),
//             and Gusto checks the payments (contractor_payment_groups/preview). NOTHING is paid by a preview.
//   pay       creates the contractor payment group in Gusto: that IS the payment (Gusto's API has no drafts). Only with
//             GUSTO_PAYMENTS=live, only from a fresh preview, and confirmed by the person pressing it. A payment Gusto
//             hasn't funded yet can be cancelled from Ops.
//
// Never logs tokens, bank details or addresses: only names, emails and amounts that Payroll already shows.
import crypto from 'crypto';
import { neon } from '@neondatabase/serverless';
import { readPlain, addPlain, updatePlain, createTab, ensureColumns } from './store';
import { nameKey, matchPerson, paymentFor, peopleToPay } from './gustomath';

const env = process.env;
const API = () => (env.GUSTO_API_BASE || (env.GUSTO_ENV === 'demo' ? 'https://api.gusto-demo.com' : 'https://api.gusto.com')).replace(/\/$/, '');
// Gusto refuses a version older than the app's minimum (set when the app was created): EP Ops Payroll's is 2026-12-01.
// GUSTO_API_VERSION overrides it if Gusto raises the minimum later.
const VERSION = env.GUSTO_API_VERSION || '2026-12-01';
export const configured = () => !!(env.GUSTO_CLIENT_ID && env.GUSTO_CLIENT_SECRET && env.OPS_SECRET);
export const paymentsLive = () => env.GUSTO_PAYMENTS === 'live';
const lower = s => String(s || '').trim().toLowerCase();
const money = n => Math.round(n * 100) / 100;

// ---------- token storage (Neon; memory when there's no database, i.e. local tests) ----------
const dbUrl = () => env.DATABASE_URL || env.POSTGRES_URL || '';
let sqlFn = null; const sql = () => (sqlFn ||= neon(dbUrl()));
const mem = (globalThis.__epGusto ||= new Map());
let ready = null;
const ensure = () => !dbUrl() ? Promise.resolve() : (ready ||= sql()`CREATE TABLE IF NOT EXISTS ops_gusto (key text PRIMARY KEY, data jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())`.catch(e => { ready = null; throw e; }));
async function getRec(key) { await ensure(); return dbUrl() ? (await sql()`SELECT data FROM ops_gusto WHERE key = ${key}`)[0]?.data || null : mem.get(key) || null; }
async function putRec(key, data) {
  await ensure();
  if (dbUrl()) await sql()`INSERT INTO ops_gusto (key, data) VALUES (${key}, ${JSON.stringify(data)}::jsonb) ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`;
  else mem.set(key, data);
}
const keyOf = () => crypto.createHash('sha256').update(`ep-ops gusto tokens|${env.OPS_SECRET}`).digest();
function seal(obj) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', keyOf(), iv);
  const body = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), body].map(b => b.toString('base64url')).join('.');
}
function unseal(s) {
  const [iv, tag, body] = String(s).split('.').map(x => Buffer.from(x, 'base64url'));
  const d = crypto.createDecipheriv('aes-256-gcm', keyOf(), iv); d.setAuthTag(tag);
  return JSON.parse(Buffer.concat([d.update(body), d.final()]).toString('utf8'));
}

// ---------- OAuth ----------
export const redirectUri = origin => env.GUSTO_REDIRECT_URI || `${origin}/api/ops/gusto/callback`;
export const authorizeUrl = (origin, state) => `${API()}/oauth/authorize?${new URLSearchParams({ client_id: env.GUSTO_CLIENT_ID, redirect_uri: redirectUri(origin), response_type: 'code', state })}`;

async function tokenCall(body) {
  const res = await fetch(`${API()}/oauth/token`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ client_id: env.GUSTO_CLIENT_ID, client_secret: env.GUSTO_CLIENT_SECRET, ...body }) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.access_token) throw new Error(`Gusto didn’t accept the sign-in (${res.status}). Connect Gusto again.`);
  return { access: j.access_token, refresh: j.refresh_token, expires: Date.now() + (Number(j.expires_in) || 7200) * 1000 - 120000 };
}
export async function finishConnect(origin, code, who) {
  const t = await tokenCall({ grant_type: 'authorization_code', code, redirect_uri: redirectUri(origin) });
  const info = await call('GET', '/v1/token_info', null, t.access);
  const company = info?.resource?.type === 'Company' ? info.resource.uuid : null;
  if (!company) throw new Error('That Gusto sign-in isn’t for a company. Sign in as an admin of Embodied Philosophy.');
  let name = '';
  try { name = (await call('GET', `/v1/companies/${company}`, null, t.access))?.name || ''; } catch { /* name is only for display */ }
  await putRec('tokens', { sealed: seal({ ...t, company, redirect: redirectUri(origin) }), company, company_name: name, connected_by: who, connected_at: new Date().toISOString() });
  return { company_name: name };
}
export async function status() {
  if (!configured()) return { configured: false, connected: false, live: paymentsLive() };
  const r = await getRec('tokens').catch(() => null);
  return { configured: true, connected: !!r?.sealed, company_name: r?.company_name || '', connected_by: r?.connected_by || '', connected_at: r?.connected_at || '', live: paymentsLive(), env: env.GUSTO_ENV === 'demo' ? 'demo' : 'production' };
}
export async function disconnect() { await putRec('tokens', {}); }

let refreshing = null;
async function session() {
  if (!configured()) throw new Error('Gusto isn’t set up on this dashboard yet (it needs EP’s Gusto app keys).');
  const r = await getRec('tokens');
  if (!r?.sealed) throw new Error('Gusto isn’t connected yet. A director can connect it under Payroll › Settings.');
  let t = unseal(r.sealed);
  if (Date.now() < t.expires) return t;
  // One refresh at a time: the old refresh token stops working the moment it's used
  refreshing ||= (async () => {
    const fresh = await tokenCall({ grant_type: 'refresh_token', refresh_token: t.refresh, redirect_uri: t.redirect });
    const next = { ...fresh, refresh: fresh.refresh || t.refresh, company: t.company, redirect: t.redirect };
    await putRec('tokens', { ...r, sealed: seal(next) });
    return next;
  })().finally(() => { refreshing = null; });
  return refreshing;
}

class GustoError extends Error { constructor(message, status, body) { super(message); this.status = status; this.body = body; } }
// Gusto's errors come as { errors: [{ error_key, category, message, metadata }] } (or older shapes): turn them into one sentence
const errText = j => {
  const list = Array.isArray(j?.errors) ? j.errors : j?.errors ? Object.entries(j.errors).map(([k, v]) => ({ message: `${k}: ${[].concat(v).join(', ')}` })) : [];
  const flat = list.flatMap(e => e.errors?.length ? e.errors : [e]).map(e => e.message || e.error_key).filter(Boolean);
  return flat.length ? flat.slice(0, 4).join(' ') : j?.message || j?.error || '';
};
async function call(method, path, body, token) {
  const access = token || (await session()).access;
  const res = await fetch(`${API()}${path}`, { method, headers: { Authorization: `Bearer ${access}`, Accept: 'application/json', 'X-Gusto-API-Version': VERSION, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = res.status === 204 ? {} : await res.json().catch(() => ({}));
  if (res.status === 401) throw new GustoError('Gusto signed Ops out. A director needs to connect Gusto again (Payroll › Settings).', 401, j);
  if (res.status === 403) throw new GustoError('Gusto says Ops isn’t allowed to do that. The Gusto app may need the payroll permissions (payrolls:read, payrolls:run, contractors:read).', 403, j);
  if (!res.ok) throw new GustoError(errText(j) || `Gusto answered ${res.status}`, res.status, j);
  return j;
}
const company = async () => (await session()).company;

// ---------- contractors and matching ----------
let roster = null;
export async function contractors({ fresh = false } = {}) {
  if (!fresh && roster && Date.now() - roster.at < 5 * 60e3) return roster.list;
  const id = await company(), list = [];
  for (let page = 1; page < 30; page++) {
    const batch = await call('GET', `/v1/companies/${id}/contractors?page=${page}&per=100`);
    list.push(...batch);
    if (batch.length < 100) break;
  }
  const out = list.map(c => ({ uuid: c.uuid, name: c.business_name && c.type === 'Business' ? c.business_name : [c.first_name, c.last_name].filter(Boolean).join(' '),
    email: lower(c.email), work_email: lower(c.work_email), wage_type: c.wage_type, hourly_rate: Number(c.hourly_rate) || 0,
    active: c.is_active !== false, onboarded: c.onboarded !== false, payment_method: c.payment_method === 'Check' ? 'Check' : 'Direct Deposit' }));
  roster = { at: Date.now(), list: out };
  return out;
}

export const MATCHES = 'Gusto Matches';
const MATCH_COLS = ['email', 'name', 'contractor_uuid', 'gusto_name', 'set_by', 'set_at'];
const matchRows = async (fresh = false) => (await readPlain(MATCHES, fresh ? {} : { light: true }).catch(() => ({ rows: [] }))).rows.map(r => ({ row: r.row, ...r.values })).filter(r => r.email || r.name);
export async function saveMatch({ email, name, contractor_uuid }, who) {
  const list = await contractors();
  const c = contractor_uuid ? list.find(x => x.uuid === contractor_uuid) : null;
  if (contractor_uuid && !c) throw new Error('That contractor isn’t in Gusto any more. Reload.');
  try { await readPlain(MATCHES, {}); await ensureColumns(MATCHES, MATCH_COLS); } catch { await createTab(MATCHES, MATCH_COLS); }
  const k = lower(email) || nameKey(name);
  const cur = (await matchRows(true)).find(r => (lower(r.email) || nameKey(r.name)) === k);
  const values = { email: lower(email), name: String(name || '').slice(0, 120), contractor_uuid: c?.uuid || '', gusto_name: c?.name || '', set_by: who, set_at: new Date().toISOString() };
  if (cur) await updatePlain(MATCHES, cur.row, values, { who }); else await addPlain(MATCHES, values, { who });
}

const label = m => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const memoFor = (month, p) => `Embodied Philosophy, ${label(month)}: ${p.lines.map(l => l.what).filter(Boolean).filter((w, i, a) => a.indexOf(w) === i).join('; ')}`.slice(0, 255);

// ---------- the push ----------
const pushKey = month => `push:${month}`;
export const getPush = month => getRec(pushKey(month));

// Who would be paid, matched to Gusto, with what's still missing. Reads Gusto; changes nothing anywhere.
export async function plan(month, lines) {
  const [list, saved] = await Promise.all([contractors(), matchRows()]);
  return peopleToPay(lines).map(p => {
    const { contractor: c, by } = matchPerson(p, list, saved);
    const problem = !c ? 'Not matched to anyone in Gusto: pick them below.' : !c.active ? `${c.name} is no longer active in Gusto.` : !c.onboarded ? `${c.name} hasn’t finished setting up in Gusto yet.` : '';
    return { ...p, contractor_uuid: c?.uuid || '', gusto_name: c?.name || '', matched_by: by, problem, ...(c ? paymentFor(c, p.amount, p.hours) : {}), payment_method: c?.payment_method || '', memo: memoFor(month, p) };
  });
}
// The creation token makes a double press create one payment, not two; a new check (Push again) gets a new one
const body = (month, check_date, people, at) => ({
  check_date,
  creation_token: `ep-${month}-${crypto.createHash('sha256').update(JSON.stringify([at, check_date, people.map(p => [p.contractor_uuid, p.wage, p.hours, p.bonus])])).digest('hex').slice(0, 24)}`,
  contractor_payments: people.map(p => ({ contractor_uuid: p.contractor_uuid, payment_method: p.payment_method || 'Direct Deposit', ...(p.wage ? { wage: p.wage } : { hours: p.hours, ...(p.bonus ? { bonus: p.bonus } : {}) }), memo: p.memo })),
});

// "Push to Gusto": Gusto checks the payments and says when it would take the money. Nothing is paid.
export async function preview(month, lines, check_date, who) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(check_date || ''))) throw new Error('Pick the pay date (when the money should reach them).');
  const people = await plan(month, lines);
  if (!people.length) throw new Error('Nothing in this month is set to “Pay manually”, so there’s nothing to send to Gusto.');
  const stuck = people.filter(p => p.problem);
  if (stuck.length) throw new Error(stuck.map(p => `${p.name}: ${p.problem}`).join(' '));
  const prev = await getPush(month);
  if (prev?.state === 'sent') throw new Error('This month has already been sent to Gusto. Cancel that payment first if it needs changing.');
  const at = new Date().toISOString(), b = body(month, check_date, people, at);
  let g;
  try { g = await call('POST', `/v1/companies/${await company()}/contractor_payment_groups/preview`, b); }
  catch (e) { throw new Error(`Gusto didn’t accept these payments: ${e.message}`); }
  const rec = { month, state: 'previewed', check_date, debit_date: g.debit_date || '', totals: g.totals || {}, blockers: (g.submission_blockers || []).map(x => x.blocker_type || x.blocker_reason || 'blocker'),
    creation_token: b.creation_token, people: people.map(({ lines: ls, ...p }) => ({ ...p, lines: ls.length })), total: money(people.reduce((s, p) => s + p.amount, 0)),
    previewed_by: who, previewed_at: at };
  await putRec(pushKey(month), rec);
  return rec;
}

// "Pay in Gusto": creates the payment group in Gusto, which pays these people on the pay date. Only from a preview
// made in the last hour whose amounts still match the month (so what was checked is exactly what's paid).
export async function pay(month, lines, who, confirmTotal) {
  if (!paymentsLive()) throw new Error('Paying from Ops isn’t switched on yet (GUSTO_PAYMENTS). Use the checked list to pay in Gusto.');
  const rec = await getPush(month);
  if (!rec || rec.state !== 'previewed') throw new Error('Push to Gusto first, so Gusto can check the payments.');
  if (Date.now() - Date.parse(rec.previewed_at) > 3600e3) throw new Error('That check is over an hour old. Push to Gusto again.');
  const now = await plan(month, lines);
  const same = now.length === rec.people.length && now.every(p => rec.people.some(q => q.contractor_uuid === p.contractor_uuid && q.amount === p.amount));
  if (!same) throw new Error('The month changed since Gusto checked it. Push to Gusto again.');
  if (Number(confirmTotal) !== rec.total) throw new Error('The total you confirmed doesn’t match. Reload and try again.');
  let g;
  try { g = await call('POST', `/v1/companies/${await company()}/contractor_payment_groups`, body(month, rec.check_date, now, rec.previewed_at)); }
  catch (e) {
    if (/duplicate/i.test(e.message)) throw new Error(`Gusto thinks these payments already exist: ${e.message} Check Gusto’s contractor payments before trying again.`);
    throw new Error(`Gusto didn’t make the payments: ${e.message}`);
  }
  const done = { ...rec, state: 'sent', group_uuid: g.uuid, status: g.status || 'Unfunded', debit_date: g.debit_date || rec.debit_date, totals: g.totals || rec.totals, sent_by: who, sent_at: new Date().toISOString() };
  await putRec(pushKey(month), done);
  return done;
}

// Refresh what Gusto says about a sent payment (Unfunded → Funded)
export async function refresh(month) {
  const rec = await getPush(month);
  if (!rec?.group_uuid || rec.state !== 'sent') return rec;
  const g = await call('GET', `/v1/contractor_payment_groups/${rec.group_uuid}`);
  const next = { ...rec, status: g.status || rec.status, may_cancel: (g.contractor_payments || []).every(p => p.may_cancel !== false), checked_at: new Date().toISOString() };
  await putRec(pushKey(month), next);
  return next;
}
export async function cancel(month, who) {
  const rec = await getPush(month);
  if (!rec?.group_uuid || rec.state !== 'sent') throw new Error('There’s no payment in Gusto for this month to cancel.');
  try { await call('DELETE', `/v1/contractor_payment_groups/${rec.group_uuid}`); }
  catch (e) { throw new Error(`Gusto couldn’t cancel it (once Gusto has taken the money it can’t be cancelled): ${e.message}`); }
  const next = { ...rec, state: 'cancelled', status: 'Cancelled', cancelled_by: who, cancelled_at: new Date().toISOString() };
  await putRec(pushKey(month), next);
  return next;
}
// Forget an unsent check (e.g. to push again with a different pay date)
export async function clearPreview(month) { const rec = await getPush(month); if (rec?.state === 'previewed') await putRec(pushKey(month), { month, state: 'none' }); }
