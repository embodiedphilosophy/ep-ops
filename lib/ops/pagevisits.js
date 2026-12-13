// PAGE VISITS for the ads system (Dec 2026, Web Analytics Plus): what happened between the ad click and the sale or sign-up.
// Reads the website's Vercel Web Analytics, read only: page visitors per campaign tag (utm_campaign) and ad tag (utm_content), and the
// checkout clicks the site counts (checkout_click: any Enroll/checkout click; checkout_email: went on past the email step before a Kit checkout).
// Counts only: Vercel Analytics is cookieless and knows no person.
//
// THE RULE: visits never change what the rules spend. They explain (ad or page?), warn (paid clicks that never arrive) and point the next
// creative test (which ad brings people who click Enroll). Budgets still move only on real sales and real leads.
//
// A campaign is found by its campaign tag, or by its Meta campaign number: some Meta links carry {{campaign.id}} as utm_campaign.
// Settings: VERCEL_ANALYTICS_TOKEN (a Vercel access token that can read the team's projects), VERCEL_TEAM_ID, WEBSITE_PROJECT (default ep-website).
// Never throws: unreadable = { ok: false, note }.
const TEAM = () => (process.env.VERCEL_TEAM_ID || 'team_kiGU4k1JCBo2hdiq7PAAkB8S').trim();
const PROJECT = () => (process.env.WEBSITE_PROJECT || 'ep-website').trim();
const BASE = () => (process.env.VERCEL_API_BASE || 'https://api.vercel.com').replace(/\/$/, '');   // test only: the mock
const TOKEN = () => (process.env.VERCEL_ANALYTICS_TOKEN || '').trim();
export const pageVisitsConfigured = () => !!TOKEN();
const low = s => String(s || '').trim().toLowerCase();
const NOT = { ok: false, connected: false, note: 'Page visits aren’t connected yet (VERCEL_ANALYTICS_TOKEN).' };

async function query(dataset, by, since, until, filter, timeoutMs) {
  const u = new URL(`${BASE()}/v1/query/web-analytics/${dataset}/aggregate`);
  u.searchParams.set('projectId', PROJECT()); u.searchParams.set('teamId', TEAM());
  for (const b of by) u.searchParams.append('by', b);
  u.searchParams.set('since', since); u.searchParams.set('until', until); u.searchParams.set('limit', '100');
  if (filter) u.searchParams.set('filter', filter);
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(u, { headers: { Authorization: `Bearer ${TOKEN()}` }, cache: 'no-store', signal: ctl.signal });
    if (r.status === 401 || r.status === 403) throw Object.assign(new Error('auth'), { plain: 'Vercel didn’t accept the analytics key: check VERCEL_ANALYTICS_TOKEN (it needs access to the Embodied Philosophy team).' });
    if (r.status === 402) throw Object.assign(new Error('plan'), { plain: 'Vercel says campaign tags need Web Analytics Plus on the team.' });
    if (!r.ok) throw Object.assign(new Error(String(r.status)), { plain: 'Vercel couldn’t give the page visits just now.' });
    const j = await r.json();
    return Array.isArray(j?.data) ? j.data : [];
  } catch (e) {
    if (e?.name === 'AbortError') throw Object.assign(new Error('timeout'), { plain: 'Vercel took too long to give the page visits.' });
    throw e;
  } finally { clearTimeout(t); }
}

// → { ok, connected, note, from, to, tags: { [tag]: { visitors, pageviews, clicks, click_visitors, emails, ads: { [content]: { visitors, clicks } } } } }
// from/to: New York days (inclusive). One read per run: pass a Map as `cache`.
export async function readPageVisits({ from, to, cache, timeoutMs = 15000 } = {}) {
  const key = `visits|${from}|${to}`;
  if (cache?.has(key)) return cache.get(key);
  let out;
  if (!pageVisitsConfigured()) out = { ...NOT, from, to, tags: {} };
  else {
    try {
      // New York days → a UTC window that covers them (a few hours either side is fine for totals over days)
      const since = `${from}T05:00:00.000Z`, until = new Date(new Date(`${to}T05:00:00.000Z`).getTime() + 864e5 - 1).toISOString();
      const [visits, ads, clicks, adClicks] = await Promise.all([
        query('visits', ['utmCampaign'], since, until, "utmCampaign ne ''", timeoutMs),
        query('visits', ['utmCampaign', 'utmContent'], since, until, "utmCampaign ne '' and utmContent ne ''", timeoutMs),
        query('events', ['utmCampaign', 'eventName'], since, until, "eventName in ('checkout_click', 'checkout_email')", timeoutMs),
        query('events', ['utmCampaign', 'utmContent'], since, until, "eventName eq 'checkout_click' and utmContent ne ''", timeoutMs),
      ]);
      const tags = {}, T = t => (tags[low(t)] ||= { visitors: 0, pageviews: 0, clicks: 0, click_visitors: 0, emails: 0, ads: {} });
      const real = r => r.utmCampaign && r.utmCampaign !== 'Others';
      for (const r of visits.filter(real)) { const x = T(r.utmCampaign); x.visitors += r.visitors || 0; x.pageviews += r.pageviews || 0; }
      for (const r of ads.filter(r => real(r) && r.utmContent && r.utmContent !== 'Others')) { const a = (T(r.utmCampaign).ads[low(r.utmContent)] ||= { visitors: 0, clicks: 0 }); a.visitors += r.visitors || 0; }
      for (const r of clicks.filter(real)) { const x = T(r.utmCampaign); if (r.eventName === 'checkout_click') { x.clicks += r.count || 0; x.click_visitors += r.visitors || 0; } else if (r.eventName === 'checkout_email') x.emails += r.visitors || 0; }
      for (const r of adClicks.filter(r => real(r) && r.utmContent && r.utmContent !== 'Others')) { const a = (T(r.utmCampaign).ads[low(r.utmContent)] ||= { visitors: 0, clicks: 0 }); a.clicks += r.visitors || 0; }
      out = { ok: true, connected: true, note: '', from, to, tags };
    } catch (e) { out = { ok: false, connected: true, note: e?.plain || 'Vercel couldn’t give the page visits just now.', from, to, tags: {} }; }
  }
  cache?.set(key, out);
  return out;
}

// Free-lesson sign-ups on the website (event lesson_signup: someone gave an email to keep watching a course's free lesson), as anonymous
// totals per day and campaign tag, in the same shape as the quiz's leads ({ day, utm_campaign, count }), for lib/ops/adsrealleads.js.
// since/until: ISO times. Days are UTC days. Never throws.
export async function readLessonSignups({ since, until, timeoutMs = 15000 } = {}) {
  if (!pageVisitsConfigured()) return { ok: false, connected: false, rows: [] };
  try {
    const data = await query('events', ['day', 'utmCampaign'], since, until, "eventName eq 'lesson_signup'", timeoutMs);
    const rows = data.filter(r => (r.count || 0) > 0 && r.utmCampaign !== 'Others')
      .map(r => ({ day: String(r.timestamp || '').slice(0, 10), utm_campaign: low(r.utmCampaign), count: r.count || 0 }))
      .filter(r => r.day);
    return { ok: true, connected: true, rows };
  } catch (e) { return { ok: false, connected: true, note: e?.plain || 'Vercel couldn’t give the free-lesson sign-ups just now.', rows: [] }; }
}

const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : null);
// One campaign's visits, found by its campaign tag or its Meta campaign number. meta: { clicks } (Meta's clicks over the same days). Pure.
export function visitsFor(pv, { tag, metaId, meta = {} }) {
  if (!pv?.ok) return { readable: false, note: pv?.note || '' };
  const k = [low(tag), low(metaId)].find(x => x && pv.tags[x]);
  if (!k) return { readable: true, found: false, why: tag || metaId ? 'no page visits arrived with this campaign’s tag in that time' : 'this campaign has no campaign tag' };
  const x = pv.tags[k];
  const ads = Object.entries(x.ads).map(([content, a]) => ({ content, visitors: a.visitors, clicks: a.clicks, rate: pct(a.clicks, a.visitors) })).sort((a, b) => b.visitors - a.visitors);
  return { readable: true, found: true, tag: k, visitors: x.visitors, enroll: x.click_visitors, enroll_rate: pct(x.click_visitors, x.visitors), emails: x.emails, meta_clicks: meta.clicks || 0, arrive_rate: pct(x.visitors, meta.clicks || 0), ads };
}

// Plain lines for the campaign page and the digest (no advice to spend: visits never move a budget)
export function visitLines(v, when = 'the last 7 full days') {
  if (!v) return null;
  if (!v.readable) return [v.note || 'Page visits couldn’t be read just now.'];
  if (!v.found) return [`No page visits to show: ${v.why}.`];
  const out = [`${v.visitors} people reached the page from this campaign in ${when}${v.meta_clicks ? ` (Meta counted ${v.meta_clicks} clicks of every kind, so ${v.arrive_rate}% of them arrived)` : ''}. ${v.enroll} clicked Enroll (${v.enroll_rate ?? 0}%)${v.emails ? `, and ${v.emails} went on past the email step to Kit` : ''}.`];
  if (v.meta_clicks >= 50 && v.arrive_rate != null && v.arrive_rate < 40) out.push('Fewer than 4 in 10 of Meta’s clicks became a visit. Meta’s clicks include likes and profile taps, but a gap this big can also mean slow loading or placements that send accidental clicks; worth a look before trusting its click numbers.');
  const judged = v.ads.filter(a => a.visitors >= 30);
  if (judged.length >= 2) {
    const best = judged.reduce((a, b) => ((b.rate ?? 0) > (a.rate ?? 0) ? b : a)), worst = judged.reduce((a, b) => ((b.rate ?? 0) < (a.rate ?? 0) ? b : a));
    if (best.content !== worst.content && (best.rate ?? 0) >= 2 * Math.max(1, worst.rate ?? 0)) out.push(`By ad: “${best.content}” brings visitors who click Enroll most (${best.rate}% of ${best.visitors}); “${worst.content}” least (${worst.rate ?? 0}% of ${worst.visitors}). A lead for the next creative test, not a reason to spend more.`);
  }
  if (v.visitors >= 100 && (v.enroll_rate ?? 0) < 3) out.push('Few visitors click Enroll: the ad may be bringing people, but the page isn’t moving them. The page is the next thing to test.');
  return out;
}
