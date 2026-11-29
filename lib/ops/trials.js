// Business › Finance › Free trials: who started a free trial, and how many went on to pay. READ ONLY.
// Circle's paywalls charge through EP's own Stripe account, and Circle's Admin API has no subscriptions list (checked Nov 2026: /paywalls, /paywall_subscriptions
// and /paywall_charges all answer 404), so the numbers come from Stripe: every subscription that started with a trial, grouped by the product it is for.
// Anonymous: Stripe's subscription carries the customer's id, and nothing of it is kept; what leaves this file is counts per product.
// Key: STRIPE_TRIALS_KEY, a restricted Stripe key with read access to Subscriptions and Products only (Vercel, ep-ops project). STRIPE_API_BASE only in tests.

const DAY = 86400, WINDOW_DAYS = 120, MAX_PAGES = 10, CACHE_MS = 10 * 60 * 1000;
const base = () => (process.env.STRIPE_API_BASE || 'https://api.stripe.com').replace(/\/$/, '');
export const trialsConfigured = () => Boolean(process.env.STRIPE_TRIALS_KEY);

async function stripe(path) {
  const r = await fetch(`${base()}${path}`, { headers: { Authorization: `Bearer ${process.env.STRIPE_TRIALS_KEY}` }, cache: 'no-store', signal: AbortSignal.timeout(20000) });
  if (!r.ok) { const e = new Error(`Stripe answered ${r.status}`); e.status = r.status; throw e; }
  return r.json();
}

// A plain reason for a read that failed; never the error's own text (it could carry an id).
const problem = e => e?.status === 401 ? 'Stripe didn’t accept the key (error 401). Check STRIPE_TRIALS_KEY on Vercel is the restricted key, copied whole.'
  : e?.status === 403 ? 'The Stripe key isn’t allowed to read subscriptions or products (error 403). Give the restricted key Read on Subscriptions and Products.'
  : e?.status === 429 ? 'Stripe says too many requests just now. Try again in a minute.'
  : e?.name === 'TimeoutError' || e?.name === 'AbortError' ? 'Stripe took too long to answer. Try again in a moment.'
  : `Stripe answered with error ${e?.status || 'unknown'}.`;

// One subscription that began with a trial → where it stands. `now` in seconds. Exported for the tests.
export function stageOf(s, now) {
  const end = s.trial_end || 0, stopped = s.ended_at || s.canceled_at || 0;
  if (s.status === 'trialing') return s.cancel_at_period_end || s.cancel_at ? 'leaving' : 'trial';
  if (['canceled', 'incomplete_expired'].includes(s.status) && stopped && stopped <= end + 3600) return 'dropped';   // ended at or before the trial's end: never paid
  if (end > now) return 'trial';
  return ['active', 'past_due', 'unpaid'].includes(s.status) ? 'paying' : 'paid_then_left';
}

let memo = null;
// → { configured, ok, note, as_of, products: [{ name, started_this_month, started, in_trial, leaving, finished, paid, dropped, paying_now, rate }] }
export async function trialsView({ fresh = false } = {}) {
  if (!trialsConfigured()) return { configured: false, ok: false, note: 'Stripe isn’t connected to Ops yet, so free trials can’t be counted. Add a restricted Stripe key as STRIPE_TRIALS_KEY on Vercel (read access to Subscriptions and Products).', products: [] };
  if (!fresh && memo && Date.now() - memo.at < CACHE_MS) return memo.view;
  const now = Math.floor(Date.now() / 1000), since = now - WINDOW_DAYS * DAY;
  const monthStart = Math.floor(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1) / 1000);
  try {
    const subs = [];
    let after = '', pages = 0, more = true;
    while (more && pages < MAX_PAGES) {
      const j = await stripe(`/v1/subscriptions?status=all&limit=100&created[gte]=${since}${after ? `&starting_after=${encodeURIComponent(after)}` : ''}`);
      for (const s of j.data || []) if (s.trial_start) subs.push({ status: s.status, created: s.created, trial_end: s.trial_end, ended_at: s.ended_at, canceled_at: s.canceled_at, cancel_at_period_end: s.cancel_at_period_end, cancel_at: s.cancel_at, product: s.items?.data?.[0]?.price?.product || s.plan?.product || '' });
      more = Boolean(j.has_more); after = j.data?.length ? j.data[j.data.length - 1].id : ''; pages += 1;
      if (!after) more = false;
    }
    const ids = [...new Set(subs.map(s => (typeof s.product === 'object' ? s.product?.id : s.product)).filter(Boolean))];
    const names = new Map();
    for (let i = 0; i < ids.length; i += 100) {
      const j = await stripe(`/v1/products?limit=100&${ids.slice(i, i + 100).map(id => `ids[]=${encodeURIComponent(id)}`).join('&')}`);
      for (const p of j.data || []) names.set(p.id, String(p.name || '').trim());
    }
    const by = new Map();
    for (const s of subs) {
      const id = typeof s.product === 'object' ? s.product?.id : s.product, name = names.get(id) || 'A product Stripe didn’t name';
      const row = by.get(name) || { name, started_this_month: 0, started: 0, in_trial: 0, leaving: 0, finished: 0, paid: 0, dropped: 0, paying_now: 0 };
      const st = stageOf(s, now);
      row.started += 1; if (s.created >= monthStart) row.started_this_month += 1;
      if (st === 'trial') row.in_trial += 1;
      else if (st === 'leaving') row.leaving += 1;
      else { row.finished += 1; if (st === 'dropped') row.dropped += 1; else row.paid += 1; if (st === 'paying') row.paying_now += 1; }
      by.set(name, row);
    }
    const products = [...by.values()].map(r => ({ ...r, rate: r.finished ? Math.round((r.paid / r.finished) * 100) : null }))
      .sort((a, b) => (/meditation pass/i.test(b.name) - /meditation pass/i.test(a.name)) || b.started - a.started || a.name.localeCompare(b.name));
    const view = { configured: true, ok: true, note: pages >= MAX_PAGES && more ? `Only the newest ${MAX_PAGES * 100} subscriptions were read.` : '', as_of: new Date().toISOString(), window_days: WINDOW_DAYS, products };
    memo = { at: Date.now(), view };
    return view;
  } catch (e) { return { configured: true, ok: false, note: problem(e), products: [] }; }
}
