// Plaid (plaid.com): the bridge to the bank. Relay has no public API, but it links through Plaid, and Plaid's free Trial plan
// (up to 10 connected logins, real data) includes balances and transactions. Vercel: PLAID_CLIENT_ID, PLAID_SECRET, and
// PLAID_ENV (production, the default, or sandbox). PLAID_BASE points elsewhere for tests. Never logs a key or a token.
const BASES = { production: 'https://production.plaid.com', sandbox: 'https://sandbox.plaid.com' };
export const plaidConfigured = () => !!(process.env.PLAID_CLIENT_ID && process.env.PLAID_SECRET);
const base = () => process.env.PLAID_BASE || BASES[process.env.PLAID_ENV || 'production'] || BASES.production;

export async function plaid(path, body = {}) {
  if (!plaidConfigured()) throw new Error('Plaid isn’t set up yet (PLAID_CLIENT_ID and PLAID_SECRET in Vercel).');
  const res = await fetch(`${base()}${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, cache: 'no-store', signal: AbortSignal.timeout(30000),
    body: JSON.stringify({ client_id: process.env.PLAID_CLIENT_ID, secret: process.env.PLAID_SECRET, ...body }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(j.error_message || `Plaid answered ${res.status}`); e.code = j.error_code || ''; e.status = res.status; throw e; }
  return j;
}
