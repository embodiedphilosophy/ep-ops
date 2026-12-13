// REAL LEADS for the ads system (Dec 2026). The twin of real sales (lib/ops/adsrealsales.js) for campaigns judged on cost per lead.
// Meta reports the leads it thinks an ad caused. The quiz (the Practice Report) keeps its own record: every finished quiz is a lead (the quiz sends Meta its Lead when the report is
// saved), and each one keeps the campaign tag (utm_campaign) of the link the person arrived on. This reads those as anonymous totals (lib/ops/reportdata.js `leadTotals`: day, tag,
// count) and matches them to a campaign by its campaign tag, exactly as real sales are matched.
//
// THE RULE (the same as real sales): real leads may only make the system MORE cautious about spending, never less.
//   - A campaign is matched only when it has its own campaign tag, no other campaign shares it, and the quiz shows tagging works at all (some finished quiz in the last 30 days arrived with
//     a tag). Otherwise "Meta's number only": a turn-off may still go by Meta's number, a raise is held.
//   - When real leads are fewer than Meta's, the cost per lead is judged on the real (higher) number. Real leads above Meta's never lower it.
//   - Free-lesson sign-ups on course pages count too (Dec 2026): the website's lesson_signup event, read from Vercel Analytics as day, tag and count
//     (lib/ops/pagevisits.js readLessonSignups). Each sign-up sends Meta a Lead in the browser, so they are the same leads Meta counts.
//   - Leads from Kit landing pages (the lead magnets) are not here yet. So a campaign is only matched once its own tag has arrived on at least one quiz lead in the
//     last 30 days: a campaign that sends people to a Kit page (none of its leads reach the quiz) stays "Meta's number only" instead of being judged on zero real leads.
//   - One read per run, never throws: an unreadable quiz comes back { ok: false, note } and the callers hold (never raise) because of it.
//   - No name, email or id is read or kept anywhere: only day, tag and count.
import { leadTotals, reportConfigured } from './reportdata.js';
import { peekRows } from './adsstore.js';
import { readLessonSignups } from './pagevisits.js';

const LOOKBACK_DAYS = 30;
export const LEADS_STATE_KEY = 'real_leads_state';
const usd = c => `$${((c || 0) / 100).toFixed(2)}`;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

// → { ok, connected, note, rows, readable, tagged, at }. Never throws. `cache` (a Map the caller makes once per run) keeps it to one read per run.
export async function readRealLeads({ now = new Date(), cache } = {}) {
  if (cache?.has('leads')) return cache.get('leads');
  const until = new Date(new Date(now).getTime() + 60e3).toISOString(), since = new Date(new Date(now).getTime() - LOOKBACK_DAYS * 864e5).toISOString();
  let out;
  const testUrl = process.env.REPORT_TEST_LEADS_URL;   // test only (scripts/ops-test/env.sh points it at the mock's /__leads/rows); never set in production
  if (testUrl) {
    try { const r = await fetch(testUrl, { cache: 'no-store' }); out = r.ok ? { ok: true, connected: true, note: '', rows: ((await r.json()).rows || []).filter(x => x.day >= since.slice(0, 10)) } : { ok: false, connected: true, note: 'The quiz’s leads couldn’t be read just now.', rows: [] }; }
    catch { out = { ok: false, connected: true, note: 'The quiz’s leads couldn’t be read just now.', rows: [] }; }
  } else if (!reportConfigured()) out = { ok: false, connected: false, note: 'The quiz’s database isn’t connected to Ops (REPORT_DATABASE_URL), so its leads can’t be read.', rows: [] };
  else {
    try {
      const r = await leadTotals({ since, until });
      out = r.ok ? { ok: true, connected: true, note: '', rows: r.rows } : { ok: false, connected: r.connected !== false, note: r.error || r.reason || 'The quiz’s leads couldn’t be read just now.', rows: [] };
    } catch { out = { ok: false, connected: true, note: 'The quiz’s leads couldn’t be read just now.', rows: [] }; }
  }
  // Free-lesson sign-ups (website) are added to the quiz's rows. Only when the quiz was read: an unreadable quiz still holds every raise, as before.
  // A campaign is only matched once its own tag has arrived on at least one lead, so one whose leads go nowhere we can see stays "Meta's number only".
  // If Vercel can't be read, the quiz's rows stand alone (a free-lesson campaign then shows "Meta's number only" and is never raised).
  if (out.ok) {
    const lessons = await readLessonSignups({ since, until });
    if (lessons.ok) out = { ...out, rows: [...out.rows, ...lessons.rows] };
  }
  out.readable = out.ok;
  out.tagged = out.ok && out.rows.some(r => r.utm_campaign && r.count > 0);
  out.at = new Date(now).toISOString();
  cache?.set('leads', out);
  return out;
}

const slugOf = c => String(c?.utm?.utm_campaign || '').trim().toLowerCase();
const within = (rows, from, to) => rows.filter(r => r.day >= from && r.day <= to);
const count = rows => rows.reduce((n, r) => n + r.count, 0);

// One campaign's real leads over the full days from..to, set beside Meta's. Pure.
// meta: { spend_cents, leads }. tags: tagCounts() from adsrealsales.js (the same tag rules as sales).
export function realLeadsFor({ leads, campaign, tags, from, to, meta }) {
  const slug = slugOf(campaign), n = leads?.ok ? count(within(leads.rows.filter(r => slug && r.utm_campaign === slug), from, to)) : 0;
  const r = { readable: !!leads?.readable, attributable: false, why: '', slug, count: n, spend_cents: meta.spend_cents, meta_leads: meta.leads };
  if (!r.readable) r.why = 'Ops couldn’t read the quiz’s leads';
  else if (!slug) r.why = 'this campaign has no campaign tag on its link, so its leads can’t be matched to it';
  else if ((tags.get(slug) || 0) > 1) r.why = 'another campaign uses the same campaign tag, so its leads can’t be told apart';
  else if (!leads.tagged) r.why = 'none of the recent quiz leads arrived with a campaign tag, so leads can’t be matched to ads yet';
  else if (!leads.rows.some(x => x.utm_campaign === slug && x.count > 0)) r.why = 'no quiz or free-lesson lead has arrived with this campaign’s tag in the last 30 days: its sign-ups may go somewhere we can’t see (a Kit page), or the tag isn’t reaching the site';
  else r.attributable = true;
  r.cpl = r.attributable && n > 0 ? Math.round(meta.spend_cents / n) / 100 : r.attributable && meta.spend_cents > 0 ? Infinity : null;
  // the share of Meta's leads that real leads back up, never more than 1: real leads can only raise the cost an ad set is judged on
  r.factor = r.attributable ? (meta.leads > 0 ? Math.min(1, n / meta.leads) : 1) : 1;
  return r;
}

const money = v => (v === Infinity ? 'no leads yet' : `$${v.toFixed(2)}`);
// How an ad set's Meta cost per lead is judged once real leads are known. → { value, canRaise, line, why } (the same shape as real sales' judge()).
// Without real leads the rules may still turn something off on Meta's number, but they never raise.
export function judgeLeads(real, metaCpl) {
  if (!real) return { value: metaCpl, canRaise: false, line: 'Meta’s number only', why: 'the quiz’s leads weren’t checked' };
  if (!real.readable) return { value: metaCpl, canRaise: false, line: 'Real leads couldn’t be read', why: 'Ops couldn’t read the quiz’s leads' };
  if (!real.attributable) return { value: metaCpl, canRaise: false, line: 'Meta’s number only', why: real.why };
  if (metaCpl == null || metaCpl === Infinity) return { value: metaCpl, canRaise: true, line: '', why: '' };
  const value = real.factor > 0 ? Math.round((metaCpl / real.factor) * 100) / 100 : Infinity;
  const whole = real.cpl == null ? 'nothing yet' : money(real.cpl);
  const line = real.factor < 1 ? `Meta says ${money(metaCpl)} a lead for this ad set, the quiz shows ${whole} a lead for the whole campaign (${plural(real.count, 'real lead')} against Meta’s ${real.meta_leads}), so it is judged at ${money(value)}`
    : `Real leads agree with Meta (${whole} a lead for the whole campaign)`;
  return { value, canRaise: true, line, why: '' };
}

// ---- Showing it (pages, digest)
export const leadsSummary = r => ({ readable: r.readable, attributable: r.attributable, why: r.why, count: r.count, meta_leads: r.meta_leads, spend_cents: r.spend_cents,
  meta_cpl: r.meta_leads > 0 ? Math.round(r.spend_cents / r.meta_leads) / 100 : null, real_cpl: r.cpl === Infinity ? null : r.cpl });
export function leadsSentence(c, when) {
  if (c.readable === false) return 'The quiz’s leads couldn’t be read, so only Meta’s number is shown.';
  if (!c.attributable) return `Meta’s number only: ${c.why}.`;
  const meta = c.meta_cpl == null ? 'no leads yet' : `$${c.meta_cpl.toFixed(2)} a lead (${c.meta_leads})`, real = c.count ? `$${(c.real_cpl ?? 0).toFixed(2)} a lead (${c.count})` : 'no leads yet';
  return `Meta says ${meta}; the quiz shows ${real}, ${when}, ${usd(c.spend_cents)} spent.`;
}
export async function readLeadsState() { try { return (await peekRows('settings', { key: LEADS_STATE_KEY }, { limit: 1 }))[0]?.value || null; } catch { return null; } }
export function leadsLines(state, campaignId, now = Date.now()) {
  if (!state || now - new Date(state.at).getTime() > 6 * 3600e3) return null;
  const when = state.window ? `${state.window.from} to ${state.window.to}` : 'the last 3 full days';
  if (!state.readable) return [`The quiz’s leads couldn’t be read at the last check, so the rules will not raise this budget. ${state.note || ''}`.trim()];
  const c = state.campaigns?.[campaignId];
  if (!c) return null;
  const out = [`${leadsSentence(c, when)} ${c.attributable ? 'Only finished quizzes and free-lesson sign-ups count as real leads.' : 'Until it can be matched, the rules will not raise this campaign’s budget.'}`];
  if (state.untagged) out.push(`${plural(state.untagged, 'quiz lead')} in that time came with no campaign tag (email, organic or an untagged link), so ${state.untagged === 1 ? 'it is' : 'they are'} not counted for any campaign.`);
  return out;
}
// The anonymous note the hourly safety net keeps for the campaign pages: per campaign the counts, plus untagged leads
export function leadsStateOf({ leads, campaigns, tags, from, to, metaOf, now }) {
  const out = { at: new Date(now).toISOString(), window: { from, to }, readable: !!leads?.readable, note: leads?.ok ? '' : leads?.note || '', tagged: !!leads?.tagged, campaigns: {}, untagged: 0 };
  if (!leads?.ok) return out;
  for (const c of campaigns) out.campaigns[c.id] = leadsSummary(realLeadsFor({ leads, campaign: c, tags, from, to, meta: metaOf(c) }));
  out.untagged = count(within(leads.rows.filter(r => !r.utm_campaign), from, to));
  return out;
}
