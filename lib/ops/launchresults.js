// Launch results: for one launch, what its emails and its ads brought in, set against what the ads cost. READ ONLY. Nothing here writes to Kit, Meta, Circle or any sheet.
//
// THE MONEY comes from the revenue sheet's Transactions tab (Make fills it from Stripe and PayPal), read through the same helpers as Ads › Customer value (lib/ops/adscustomers.js: headings found by NAME,
// the same date, money and tag reading) but straight from the sheet (a light cached read, five minutes), so a sale shows up here without waiting for the customer job. A sale is what the customer
// paid and kept (Gross minus Refunds). A row with neither a Stripe charge id nor a PayPal capture id is left out and counted; the same id twice counts once. Only these things are kept of a row: the
// day, the amount, and four tag-shaped words (Source, Campaign, and Medium and Content if the sheet ever gets such columns). No email, name, customer id or note is read into the result.
//
// ATTRIBUTION is the tag a purchase carries (last tag, not a cause). Every sale in the window goes to exactly ONE bucket, tried in this order:
//   1. one EMAIL: its content tag (utm_content) is the id of one of the launch's emails (the Email Plan id in lower case, em012, or the Kit broadcast number);
//   2. one AD campaign: the source says Meta (or the medium says paid social) and the campaign tag is the launch's (or an ad campaign's own) tag, and that tag belongs to ONE ad campaign (the rule in
//      lib/ops/adsrealsales.js: a tag two campaigns share can't say which one, so those sales go to "Ads for this launch (campaigns that share a tag)");
//   3. EMAIL, not tied to one: the source says Kit/email (or the medium says email) with this launch's campaign tag, but no email id;
//   4. OTHER: everything else in the window (no tag, another campaign's tag, a tag that doesn't say email or ads).
// Because each sale lands in one bucket, emails + ads + other = all launch revenue, and nothing is counted twice.
import { readRange } from '../google.js';
import { findHeadings, sheetDate, centsOfCell, tagOf, sheetProblem, within, METRICS_SHEET, LEDGER_TAB } from './adscustomers.js';
import { launchTag } from './utmtag.js';

export const TARGET_RETURN = 1.5;   // the line the Ads page uses ("$1.50 back for every $1"): alerts.js target_roas
const AD_SOURCES = new Set(['meta', 'facebook', 'fb', 'instagram', 'ig']), AD_MEDIUMS = new Set(['paid_social', 'paid-social', 'paidsocial', 'cpc', 'paid']);
const EMAIL_SOURCES = new Set(['kit', 'convertkit', 'email', 'newsletter']), EMAIL_MEDIUMS = new Set(['email', 'e-mail']);
const HEAD_ROWS = 10, CHUNK = () => Number(process.env.LAUNCH_LEDGER_CHUNK) || 5000, MAX_ROWS = 60000;
const heading = h => String(h ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
const addDay = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const daysBetween = (a, b) => { const out = []; for (let d = a; d <= b && out.length < 120; d = addDay(d, 1)) out.push(d); return out; };

// ---- Reading the sales from the sheet (never throws)
// → { ok, reason, sales: [{ day, cents, gross, refunds, gateway, source, medium, campaign, content }], read_at, rows, skipped: { no_id, no_date, duplicate, outside }, columns: { source, campaign, medium, content } }
export async function readLaunchSales({ from, to, now = new Date(), fresh = false } = {}) {
  const out = { ok: false, reason: '', sales: [], read_at: new Date(now).toISOString(), rows: 0, skipped: { no_id: 0, no_date: 0, duplicate: 0, outside: 0 }, columns: { source: false, campaign: false, medium: false, content: false } };
  const sheet = METRICS_SHEET(), opt = { fresh }, stop = Date.now() + 25000;
  let head, titles;
  try { titles = await within(readRange(sheet, `'${LEDGER_TAB}'!A1:AZ${HEAD_ROWS}`, opt), 12000); head = findHeadings(titles); }
  catch (e) { return { ...out, reason: `Couldn’t read your revenue sheet just now: ${sheetProblem(e)}.` }; }
  if (head.lacking.length) return { ...out, reason: head.row ? `Your revenue sheet’s ${LEDGER_TAB} tab has no ${head.lacking.length === 1 ? 'column headed' : 'columns headed'} ${head.lacking.map(h => `“${h}”`).join(', ')}, so its sales can’t be read.` : `Couldn’t find the column headings in the first rows of your revenue sheet’s ${LEDGER_TAB} tab, so its sales can’t be read.` };
  const cells = titles[head.row - 1] || [], extra = k => { const i = cells.findIndex(c => heading(c) === k); return i < 0 ? undefined : i; };
  const at = { ...head.at, medium: extra('medium'), content: extra('content') };
  out.columns = { source: at.source !== undefined, campaign: at.campaign !== undefined, medium: at.medium !== undefined, content: at.content !== undefined };
  const width = Math.max(head.width, ...Object.values(at).filter(v => v !== undefined).map(v => v + 1)), last = (i => { let s = ''; for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; })(width - 1);
  const seen = new Set(), cell = (r, k) => (at[k] === undefined ? '' : r[at[k]]);
  let row = head.row + 1;
  while (out.rows < MAX_ROWS) {
    if (Date.now() > stop) return { ...out, reason: 'Reading the revenue sheet took too long. The totals below are partial. Try again in a minute.', partial: true };
    let values;
    try { values = await within(readRange(sheet, `'${LEDGER_TAB}'!A${row}:${last}${row + CHUNK() - 1}`, opt), Math.min(25000, stop - Date.now())); }
    catch (e) { return { ...out, reason: `Couldn’t read the rest of your revenue sheet just now: ${sheetProblem(e)}.` }; }
    for (const r of values) {
      const stripe = String(cell(r, 'stripe') ?? '').trim(), paypal = String(cell(r, 'paypal') ?? '').trim(), id = /^[-—–]?$/.test(stripe) ? (/^[-—–]?$/.test(paypal) ? '' : paypal) : stripe;
      if (!id && !String(cell(r, 'gross') ?? '').trim() && !String(cell(r, 'date') ?? '').trim()) continue;
      out.rows++;
      if (!id) { out.skipped.no_id++; continue; }
      const when = sheetDate(cell(r, 'date'));
      if (!when) { out.skipped.no_date++; continue; }
      if (seen.has(id)) { out.skipped.duplicate++; continue; }
      seen.add(id);
      if (when.day < from || when.day > to) { out.skipped.outside++; continue; }
      const gross = centsOfCell(cell(r, 'gross')), refunds = centsOfCell(cell(r, 'refunds'), { size: true }), net = Math.max(0, gross - refunds);
      out.sales.push({ day: when.day, cents: net, gross, refunds: Math.min(refunds, gross), gateway: /paypal/i.test(String(cell(r, 'gateway'))) || (!stripe && paypal) ? 'paypal' : 'stripe',
        source: tagOf(cell(r, 'source')), medium: tagOf(cell(r, 'medium')), campaign: tagOf(cell(r, 'campaign')), content: tagOf(cell(r, 'content')) });
    }
    if (values.length < CHUNK()) break;
    row += CHUNK();
  }
  return { ...out, ok: true };
}

// ---- Which bucket a sale goes to (pure). ctx: { emailBy: Map(content tag → email id), launchTags: Set, adOwner: Map(tag → [campaign key]) }
// → { kind: 'email' | 'email_any' | 'ad' | 'ad_any' | 'other', key, why } where why (for 'other') says what the tags were, in words.
export function bucketOf(s, ctx) {
  const e = s.content && ctx.emailBy.get(s.content);
  if (e) return { kind: 'email', key: e };
  const adSays = AD_SOURCES.has(s.source) || AD_MEDIUMS.has(s.medium), emailSays = EMAIL_SOURCES.has(s.source) || EMAIL_MEDIUMS.has(s.medium), mine = !!s.campaign && ctx.launchTags.has(s.campaign);
  if (adSays && mine) { const own = ctx.adOwner.get(s.campaign) || []; return own.length === 1 ? { kind: 'ad', key: own[0] } : { kind: 'ad_any', key: '' }; }
  if (emailSays && mine) return { kind: 'email_any', key: '' };
  if (adSays) return { kind: 'other', key: '', why: 'ad_other' };
  if (emailSays) return { kind: 'other', key: '', why: 'email_other' };
  if (mine) return { kind: 'other', key: '', why: 'mine_unknown' };
  return { kind: 'other', key: '', why: s.source || s.campaign || s.content || s.medium ? 'tag_other' : 'no_tag' };
}
const sum = () => ({ purchases: 0, cents: 0 });
const bump = (t, s) => { t.purchases++; t.cents += s.cents; };
const per = (a, b) => (b > 0 ? Math.round((a / b) * 100) / 100 : null);

// ---- Everything the page shows (pure). See the header for the rules; the comments below say which figure is which.
export function buildResults({ launch, window, today, emails = [], ads, ledger, kit = { ok: true, failed: 0 }, tags = [] }) {
  const inWindow = (ledger?.ok ? ledger.sales : []).filter(s => s.day >= window.from && s.day <= window.to), sales = inWindow.filter(s => s.cents > 0);
  const emailBy = new Map();
  for (const m of emails) { if (m.id) emailBy.set(String(m.id).toLowerCase(), m.id); if (m.kit_id) emailBy.set(String(m.kit_id), m.id); }
  const camps = ads?.campaigns || [], adOwner = new Map();
  for (const c of camps) for (const t of new Set(c.tags || [])) adOwner.set(t, [...(adOwner.get(t) || []), c.key]);
  const launchTags = new Set([launchTag(launch), ...tags, ...camps.flatMap(c => c.tags || [])].filter(Boolean));
  const ctx = { emailBy, launchTags, adOwner }, perEmail = new Map(), perAd = new Map(), any = { email: sum(), ad: sum() }, other = { ...sum(), parts: {} }, dayOf = new Map();
  const day = d => { if (!dayOf.has(d)) dayOf.set(d, { day: d, email_cents: 0, ads_cents: 0, other_cents: 0, spend_cents: 0 }); return dayOf.get(d); };
  let followed = 0, tagged = 0;
  for (const s of sales) {
    const b = bucketOf(s, ctx), d = day(s.day);
    if (s.source || s.medium || s.campaign || s.content) tagged++;
    if (b.kind === 'email') { if (!perEmail.has(b.key)) perEmail.set(b.key, sum()); bump(perEmail.get(b.key), s); d.email_cents += s.cents; followed++; }
    else if (b.kind === 'email_any') { bump(any.email, s); d.email_cents += s.cents; followed++; }
    else if (b.kind === 'ad') { if (!perAd.has(b.key)) perAd.set(b.key, sum()); bump(perAd.get(b.key), s); d.ads_cents += s.cents; followed++; }
    else if (b.kind === 'ad_any') { bump(any.ad, s); d.ads_cents += s.cents; followed++; }
    else { bump(other, s); other.parts[b.why] = (other.parts[b.why] || sum()); bump(other.parts[b.why], s); d.other_cents += s.cents; }
  }
  const emailRows = emails.map(m => { const r = perEmail.get(m.id) || sum(), st = m.stats || null;
    return { id: m.id, name: m.name, day: m.day, state: m.state, recipients: st ? st.recipients : null, opens: st ? st.opens : null, clicks: st ? st.clicks : null, purchases: r.purchases, cents: r.cents, per_1000_cents: st && st.recipients > 0 ? Math.round(r.cents / st.recipients * 1000) : null }; })
    .sort((a, b) => (a.day || '9').localeCompare(b.day || '9') || a.name.localeCompare(b.name));
  const emailTotal = emailRows.reduce((t, r) => ({ purchases: t.purchases + r.purchases, cents: t.cents + r.cents, recipients: t.recipients + (r.recipients || 0), opens: t.opens + (r.opens || 0), clicks: t.clicks + (r.clicks || 0), known: t.known + (r.recipients == null ? 0 : 1) }), { ...sum(), recipients: 0, opens: 0, clicks: 0, known: 0 });
  emailTotal.purchases += any.email.purchases; emailTotal.cents += any.email.cents;
  const adRows = camps.map(c => { const real = perAd.get(c.key) || sum(), own = (c.tags || []).filter(t => (adOwner.get(t) || []).length === 1), shared = !own.length && (c.tags || []).length > 0;
    return { key: c.key, name: c.name, made_in_ops: !!c.made_in_ops, status: c.status || '', meta: { spend_cents: c.spend_cents || 0, impressions: c.impressions ?? null, clicks: c.clicks ?? null, purchases: c.purchases ?? null, revenue_cents: c.revenue_cents ?? null },
      real: own.length ? { purchases: real.purchases, cents: real.cents } : null, real_why: own.length ? '' : shared ? 'shares its campaign tag with another campaign, so its sales are in the pooled line below' : 'has no campaign tag we know of, so its sales can’t be matched to it',
      return_real: own.length ? per(real.cents, c.spend_cents) : null, return_meta: per(c.revenue_cents, c.spend_cents),
      adsets: (c.adsets || []).map(a => ({ name: a.name, spend_cents: a.spend_cents || 0, impressions: a.impressions ?? null, clicks: a.clicks ?? null, purchases: a.purchases ?? null, revenue_cents: a.revenue_cents ?? null, return_meta: per(a.revenue_cents, a.spend_cents) })) }; });
  const spend = camps.reduce((t, c) => t + (c.spend_cents || 0), 0), metaSum = k => camps.reduce((t, c) => t + (c[k] || 0), 0);
  const adReal = adRows.reduce((t, r) => ({ purchases: t.purchases + (r.real?.purchases || 0), cents: t.cents + (r.real?.cents || 0) }), { ...any.ad });
  const adsTotal = { spend_cents: spend, impressions: metaSum('impressions'), clicks: metaSum('clicks'), purchases: metaSum('purchases'), revenue_cents: metaSum('revenue_cents'), real: adReal };
  for (const c of camps) for (const dd of c.daily || []) if (dd.day >= window.from && dd.day <= window.to) day(dd.day).spend_cents += dd.spend_cents || 0;
  const grand = { purchases: emailTotal.purchases + adReal.purchases + other.purchases, cents: emailTotal.cents + adReal.cents + other.cents };
  const gross = inWindow.reduce((t, s) => t + s.gross, 0), refunded = inWindow.reduce((t, s) => t + s.refunds, 0);   // refunds count even when a sale was refunded in full
  const lastDay = today && today < window.to ? today : window.to;
  const chart = daysBetween(window.from, lastDay).map(d => dayOf.get(d) || { day: d, email_cents: 0, ads_cents: 0, other_cents: 0, spend_cents: 0 });
  return {
    window, so_far: !!today && today <= window.to, today,
    emails: { rows: emailRows, general: { ...any.email }, total: emailTotal },
    ads: { rows: adRows, general: { ...any.ad }, total: adsTotal },
    other: { purchases: other.purchases, cents: other.cents, parts: other.parts },
    grand, spend_cents: spend, after_cost_cents: grand.cents - spend,
    return_all: per(grand.cents, spend), return_ads_only: per(adReal.cents, spend), target_return: TARGET_RETURN,
    coverage: { sales: sales.length, followed, tagged, untagged: sales.length - tagged, other_tag: tagged - followed },
    refunds: { gross_cents: gross, refunded_cents: refunded },
    chart, stats_unknown: emails.filter(m => !m.stats).length, kit,
  };
}
