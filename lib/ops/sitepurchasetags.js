// Kit purchases matched to the ad that brought them, read from the website (Dec 2026). Kit's checkout can't carry a campaign tag, so the
// website asks for an email before a Kit checkout and matches the purchase afterwards (ep-website lib/attribution/store.js); it serves the
// result as ANONYMOUS totals at /api/ads/purchase-tags: day, product, campaign tag, count, cents. Nothing about a buyer comes back.
// Settings: ADS_TAGS_KEY (the same value as on ep-website) and SITE_URL (default the live site). Without the key: not connected, and Kit's
// purchases stay untagged as before. Read only; never throws.
const site = () => (process.env.SITE_URL || 'https://www.embodiedphilosophy.com').replace(/\/$/, '');
const key = () => (process.env.ADS_TAGS_KEY || '').trim();
const nyDay = iso => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
export const siteTagsConfigured = () => !!key();

// → { connected, ok, note, rows: [{ day, product, utm_campaign, count, cents }] }
export async function sitePurchaseTotals(sinceIso, untilIso, { timeoutMs = 15000 } = {}) {
  if (!key()) return { connected: false, ok: false, note: 'The website’s matched Kit sales aren’t connected (ADS_TAGS_KEY).', rows: [] };
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(`${site()}/api/ads/purchase-tags?from=${nyDay(sinceIso)}&to=${nyDay(untilIso)}`, { headers: { 'x-ep-key': key() }, cache: 'no-store', signal: ctl.signal });
    if (r.status === 404) return { connected: true, ok: false, note: 'The website didn’t accept the key for its matched Kit sales: check that ADS_TAGS_KEY is the same in Ops and on the website.', rows: [] };
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !Array.isArray(j.rows)) return { connected: true, ok: false, note: 'The website couldn’t give its matched Kit sales just now.', rows: [] };
    const rows = j.rows.map(x => ({ day: String(x.day), product: String(x.product || 'Other'), utm_campaign: String(x.utm_campaign || '').trim().toLowerCase(), count: Number(x.count) || 0, cents: Number(x.cents) || 0 }));
    return { connected: true, ok: true, note: '', rows };
  } catch (e) {
    return { connected: true, ok: false, note: e?.name === 'AbortError' ? 'The website took too long to give its matched Kit sales.' : 'The website couldn’t be reached for its matched Kit sales.', rows: [] };
  } finally { clearTimeout(t); }
}

// Kit's own totals (untagged: Kit keeps no campaign tag) with the website's matched ones laid over them: each matched sale moves from
// "untagged" to its campaign tag, so nothing is counted twice. Pure.
export function overlayTags(kitRows, siteRows) {
  const left = new Map();
  for (const r of kitRows) { const k = `${r.day}|${r.product}|${r.utm_campaign || ''}`; const x = left.get(k) || { ...r, utm_campaign: r.utm_campaign || '', count: 0, cents: 0 }; x.count += r.count; x.cents += r.cents; left.set(k, x); }
  for (const s of siteRows) {
    const k = `${s.day}|${s.product}|`, u = left.get(k);
    if (u) { u.count = Math.max(0, u.count - s.count); u.cents = Math.max(0, u.cents - s.cents); }
  }
  return [...[...left.values()].filter(r => r.count > 0), ...siteRows.filter(s => s.count > 0)];
}

// Pay-what-you-can courses paid through the website's own Stripe checkout (Jan 2027 test; ep-website lib/purchases/stripecourse.js), for
// Ads › Customer value › Course funnels: one ANONYMOUS row per paid checkout from /api/ads/course-checkouts (day, course, course cents,
// whether the offer was ticked in, its cents, campaign tag). Same key and site as above. Read only; never throws.
// → { connected, ok, note, rows: [{ day, course, course_cents, bump, bump_cents, utm_campaign }] }
export async function siteCourseCheckouts(fromDay, toDay, { timeoutMs = 15000 } = {}) {
  if (!key()) return { connected: false, ok: false, note: '', rows: [] };
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(`${site()}/api/ads/course-checkouts?from=${fromDay}&to=${toDay}`, { headers: { 'x-ep-key': key() }, cache: 'no-store', signal: ctl.signal });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !Array.isArray(j.rows)) return { connected: true, ok: false, note: 'The website couldn’t give its own course checkouts just now, so Stripe course sales are missing below.', rows: [] };
    return { connected: true, ok: true, note: '', rows: j.rows.map(x => ({ day: String(x.day), course: String(x.course), course_cents: Number(x.course_cents) || 0, bump: !!x.bump, bump_cents: Number(x.bump_cents) || 0, utm_campaign: String(x.utm_campaign || '').trim().toLowerCase() })) };
  } catch (e) {
    return { connected: true, ok: false, note: 'The website couldn’t be reached for its own course checkouts, so Stripe course sales are missing below.', rows: [] };
  } finally { clearTimeout(t); }
}
