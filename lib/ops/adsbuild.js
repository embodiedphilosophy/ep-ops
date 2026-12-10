// Ads › Build (step four of the simpler Ads area): make something new in Meta by hand, outside the launch drafts.
//   New campaign: a name, a goal (sales, leads or visits), where the budget sits (one daily budget the campaign shares, or one on each ad set) and an optional end date.
//     Made PAUSED and empty; its ad sets come next (Add an ad set, lib/ops/adsnewset.js), then its ads.
//   New ad: one picture (uploaded, or from the Image Library), cut to Meta's four sizes; a headline, the main text and an optional description; the link with the tracking tags added;
//     a button; and which of a campaign's ad sets it goes into. One creative, one ad per ad set, switched on so it runs whenever its ad set does.
// Campaigns made in Ops from a launch keep their own pages (their drafts are the source of truth), so Build offers only campaigns made outside Ops, and the new ones it makes
// are ordinary Meta campaigns (no draft row), with Live's buttons.
// Every write goes through the one write gate in meta-ads.js: without META_ADS_LIVE=live a press is only recorded. History: ads_actions kinds meta_campaign_new and meta_ad_new;
// Reverse on a new ad pauses it again in every ad set it went into.
import sharp from 'sharp';
import { hasToken, isLive, GOALS, createCampaign, createAdCreative, createAd, setStatus, uploadAdImage, listCampaignAdSets } from './meta-ads.js';
import { lookNow } from './adsmanual.js';
import { createRow } from './adsstore.js';
import { parseDollars, dollars, SET_CEILING_CENTS, MIN_DAILY_CENTS, CAMPAIGN_CEILING_CENTS } from './adsaccountmath.js';
import { noteChange } from './adsaccount.js';
import { SIZES, CROP_FOCUS, artChoices } from './adsimages.js';
import { readImage } from './socialimages.js';
import { slug } from './utmtag.js';

const fail = (status, error) => ({ ok: false, status, error });
const HOLD = 'Nothing was made.';
const ID = /^[A-Za-z0-9_]{3,40}$/;
const GONE = ['ARCHIVED', 'DELETED'];
const plain = s => String(s || '').replace(/\s+/g, ' ').trim();
const text = s => String(s || '').replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();   // the main text keeps its line breaks
export { CAMPAIGN_CEILING_CENTS };   // a campaign that shares one budget: five ad sets' worth at most (adsaccountmath.js)
export const GOAL_CHOICES = { sales: ['Purchase', 'Sales: people buy'], leads: ['Lead', 'Leads: people sign up'], visits: ['Traffic', 'Visits: people open the page'] };
export const CTAS = { LEARN_MORE: 'Learn more', SIGN_UP: 'Sign up', SHOP_NOW: 'Shop now', BOOK_NOW: 'Book now', SUBSCRIBE: 'Subscribe', DOWNLOAD: 'Download' };
export const LIMITS = { headline: 40, text: 125, description: 30, headline_max: 255, text_max: 2000, description_max: 255 };   // what shows before Meta cuts it; what Meta takes at all
export const MIN_SIDE = 600;   // a picture narrower or shorter than this looks blurred once cut to 1080 wide

// ---- New campaign (the checks are pure, so tests run them by hand)
// b: { name, goal: sales|leads|visits, budget_on: campaign|adsets, dollars, end_date: YYYY-MM-DD or '' }; today: YYYY-MM-DD in New York
export function campaignPlan(b, today) {
  const name = plain(b?.name).slice(0, 120);
  if (name.length < 3) return { error: 'Give the campaign a name (at least 3 letters).' };
  const g = GOAL_CHOICES[b?.goal]; if (!g) return { error: 'Pick what the campaign is for: sales, leads or visits.' };
  let cents = 0;
  if (b.budget_on === 'campaign') {
    cents = parseDollars(b.dollars);
    if (cents == null) return { error: 'Enter the daily budget in dollars, like 50 or 49.50.' };
    if (cents < MIN_DAILY_CENTS) return { error: `The smallest daily budget is ${dollars(MIN_DAILY_CENTS)}.` };
    if (cents > CAMPAIGN_CEILING_CENTS) return { error: `${dollars(cents)} a day is above the ${dollars(CAMPAIGN_CEILING_CENTS)} a day Ops allows for one campaign. Start lower; the budget can be raised once it works.` };
  } else if (b?.budget_on !== 'adsets') return { error: 'Pick where the budget sits: on the campaign, or on each ad set.' };
  let stop = '';
  if (b.end_date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.end_date) || isNaN(Date.parse(b.end_date + 'T12:00:00Z'))) return { error: 'The end date doesn’t look right.' };
    if (b.end_date <= today) return { error: 'The end date has to be after today.' };
    stop = `${b.end_date}T23:59:00-0500`;   // the end of that day in New York (Meta keeps the account's own time zone for showing it)
  }
  return { name, goal: g[0], goal_word: b.goal, cents, stop, end_date: b.end_date || '' };
}
const ny = d => d.toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
const dayWord = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export async function newCampaign(b, who, now = new Date()) {
  if (!hasToken()) return fail(503, `Meta isn’t connected yet (no access key in Vercel). ${HOLD}`);
  const p = campaignPlan(b, ny(now)); if (p.error) return fail(400, p.error);
  const sentence = `a new campaign “${p.name}” for ${p.goal_word}, ${p.cents ? `sharing ${dollars(p.cents)} a day across its ad sets` : 'with its budget on each ad set'}, ${p.end_date ? `ending ${dayWord(p.end_date)}` : 'with no end date'}, paused and empty until its ad sets and ads are added`;
  const r = await createCampaign({ name: p.name, goal: p.goal, dailyBudgetCents: p.cents || undefined, stopTime: p.stop || undefined });
  if (!r.ok) {
    await createRow('actions', { campaign_id: '', kind: 'meta_campaign_new', by: who, dry_run: true, detail: `Tried to make ${sentence}, but Meta said no (${r.error}). ${HOLD}`, before: {}, after: { failed: true, name: p.name } }).catch(() => {});
    return fail(502, `Meta said no (${r.error}). ${HOLD}`);
  }
  if (r.dryRun) {
    try { await createRow('actions', { campaign_id: '', kind: 'meta_campaign_new', by: who, dry_run: true, detail: `Recorded only (live changes are off): ${sentence}.`, before: {}, after: { name: p.name, goal: p.goal, daily_cents: p.cents, end_date: p.end_date } }); }
    catch { return fail(502, `Ops couldn’t write this down, so it did nothing. Try again in a moment. ${HOLD}`); }
    return { ok: true, dryRun: true, message: `Recorded only: nothing was made in Meta because live changes are off. With them on, there would be ${sentence}.` };
  }
  const objective = GOALS[p.goal].objective;
  await createRow('actions', { campaign_id: r.id, kind: 'meta_campaign_new', by: who, dry_run: false, detail: `Made ${sentence}.`, before: {}, after: { name: p.name, goal: p.goal, daily_cents: p.cents, end_date: p.end_date } }).catch(e => console.error('Ads: could not record a new campaign', String(e.message || e).slice(0, 120)));
  await noteChange(r.id, { campaign: { id: r.id, name: p.name, objective, status: 'PAUSED', effective_status: 'PAUSED', created_time: now.toISOString(), ...(p.cents ? { daily_budget: String(p.cents) } : {}), ...(p.stop ? { stop_time: p.stop } : {}) } }).catch(() => {});
  return { ok: true, dryRun: false, campaign_id: r.id, message: `Made: “${p.name}”, paused. Next, add its first ad set.` };
}

// ---- New ad
// The copy (pure): headline, main text, description, link, button
export function copyPlan(b) {
  const headline = plain(b?.headline), body = text(b?.text), description = plain(b?.description), cta = String(b?.cta || 'LEARN_MORE');
  if (!headline) return { error: 'Write a headline.' };
  if (headline.length > LIMITS.headline_max) return { error: `The headline is ${headline.length} letters; Meta takes at most ${LIMITS.headline_max}.` };
  if (!body) return { error: 'Write the main text.' };
  if (body.length > LIMITS.text_max) return { error: `The main text is ${body.length} letters; Meta takes at most ${LIMITS.text_max}.` };
  if (description.length > LIMITS.description_max) return { error: `The description is ${description.length} letters; Meta takes at most ${LIMITS.description_max}.` };
  if (!CTAS[cta]) return { error: 'Pick the button’s words from the list.' };
  let u; try { u = new URL(String(b?.link || '').trim()); } catch { return { error: 'The link has to be a full web address, starting https://' }; }
  if (u.protocol !== 'https:') return { error: 'The link has to start with https://' };
  const warn = [];
  if (headline.length > LIMITS.headline) warn.push(`the headline is ${headline.length} letters, so Meta may cut it after about ${LIMITS.headline}`);
  if (body.length > LIMITS.text) warn.push(`the main text is ${body.length} letters, so people see about the first ${LIMITS.text} and a “more”`);
  return { headline, text: body, description, cta, link: u, warn };
}
// The link with the tracking tags (pure): source meta, medium paid_social, campaign = the campaign's name, content = the ad's name; tags already on the link are kept as they are
export function taggedLink(u, campaignName, adName) {
  const x = new URL(u.toString());
  const tags = { utm_source: 'meta', utm_medium: 'paid_social', utm_campaign: slug(campaignName) || 'campaign', utm_content: slug(adName).slice(0, 40) || 'ad' };
  for (const [k, v] of Object.entries(tags)) if (!x.searchParams.has(k)) x.searchParams.set(k, v);
  return x.toString();
}
// One picture → the four sizes as JPEG bytes (in memory: nothing is kept outside Meta)
export async function cutFour(buf, focus = 'attention') {
  const position = CROP_FOCUS.some(f => f[0] === focus) ? focus : 'attention';
  const meta = await sharp(buf).rotate().metadata().catch(() => null);
  if (!meta?.width || !meta?.height) return { error: 'That file isn’t a picture Ops can read. Use a JPEG or PNG.' };
  const w = meta.orientation >= 5 ? meta.height : meta.width, h = meta.orientation >= 5 ? meta.width : meta.height;
  if (Math.min(w, h) < MIN_SIDE) return { error: `That picture is ${w} × ${h}; it needs to be at least ${MIN_SIDE} on its shorter side, or it looks blurred in the feed.` };
  const out = {};
  for (const [ratio, [W, H]] of Object.entries(SIZES)) out[ratio] = await sharp(buf).rotate().resize(W, H, { fit: 'cover', position }).jpeg({ quality: 85 }).toBuffer();
  return { sizes: out, width: w, height: h };
}

// What the New ad and New ad set forms offer: campaigns made outside Ops that can take something new (not archived, not past their end), with their ad sets
export async function buildChoices({ now = new Date() } = {}) {
  const { liveView } = await import('./adslive.js');
  const v = await liveView({ all: true, now });
  const campaigns = (v.campaigns || []).filter(c => !c.made_in_ops && !GONE.includes(c.status) && c.status_word !== 'Ended' && !(c.end && v.today && c.end < v.today))
    .map(c => ({ id: c.id, name: c.name, kind: c.kind, status: c.status, status_word: c.status_word, running: c.running,
      adsets: c.adsets.filter(s => !GONE.includes(s.status)).map(s => ({ id: s.id, name: s.name, status: s.status, status_word: s.status_word })) }));
  return { ok: true, campaigns, live: isLive(), ctas: CTAS, limits: LIMITS, focus: CROP_FOCUS, goals: Object.fromEntries(Object.entries(GOAL_CHOICES).map(([k, v]) => [k, v[1]])), campaign_ceiling_cents: CAMPAIGN_CEILING_CENTS, connected: hasToken() };
}
// Pictures from the Image Library (no words on them, reuse allowed), for the New ad form
export async function libraryPictures() {
  const list = await artChoices({ limit: 40 }).catch(() => []);
  return { ok: true, pictures: list.filter(a => a.drive_id).map(a => ({ id: a.id, name: a.name, drive_id: a.drive_id })) };
}

// b: { campaign, adsets: [ids], picture: { kind: 'upload', base64 } | { kind: 'library', drive_id }, focus, name, headline, text, description, link, cta, seen: { adsets } }
export async function newAd(b, who, nowDate = new Date()) {
  const campaignId = String(b?.campaign || '');
  const now = await lookNow(campaignId); if (!now.ok) return now;
  const cname = `“${now.name}”`;
  if (GONE.includes(now.status)) return fail(409, `${cname} is ${now.status.toLowerCase()} in Meta, so nothing can be added to it. ${HOLD}`);
  if (now.c.stop_time && Date.parse(now.c.stop_time) < nowDate.getTime()) return fail(409, `${cname} has ended (its end date has passed), so a new ad would never run. ${HOLD}`);
  const setsR = await listCampaignAdSets(campaignId);
  if (!setsR.ok) return fail(502, `Ops couldn’t check Meta first (${setsR.error}). ${HOLD}`);
  const open = (setsR.data || []).filter(s => !GONE.includes(s.status));
  const want = [...new Set((Array.isArray(b.adsets) ? b.adsets : []).map(String))];
  if (!want.length) return fail(400, 'Pick at least one ad set for the ad to go into.');
  if (want.some(id => !ID.test(id) || !open.some(s => s.id === id))) return fail(409, `One of those ad sets isn’t in ${cname} any more (or was archived). Close the form and open it again. ${HOLD}`);
  const copy = copyPlan(b); if (copy.error) return fail(400, copy.error);
  const adName = plain(b.name).slice(0, 90) || `${copy.headline.slice(0, 60)} · ${nowDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'America/New_York' })}`;

  // The picture: its bytes, then the four sizes
  let buf;
  if (b.picture?.kind === 'upload') {
    const s = String(b.picture.base64 || '').replace(/^data:image\/[a-z]+;base64,/, '');
    if (!s || s.length > 12e6 || !/^[A-Za-z0-9+/=]+$/.test(s)) return fail(400, 'The picture didn’t arrive whole. Pick it again (a JPEG or PNG under 8 MB).');
    buf = Buffer.from(s, 'base64');
  } else if (b.picture?.kind === 'library') {
    const id = String(b.picture.drive_id || '');
    if (!/^[A-Za-z0-9_-]{10,80}$/.test(id)) return fail(400, 'Pick a picture from the list.');
    try { buf = Buffer.from((await readImage(id)).buf); } catch { return fail(502, `Ops couldn’t open that picture in Drive just now. Try again, or upload it instead. ${HOLD}`); }
  } else return fail(400, 'Add a picture: upload one, or pick one from the Image Library.');
  const cut = await cutFour(buf, b.focus); if (cut.error) return fail(400, cut.error);

  const link = taggedLink(copy.link, now.name, adName);
  const names = want.map(id => open.find(s => s.id === id).name);
  const sentence = `a new ad “${adName}” in ${cname}, going into ${want.length === 1 ? `the ad set “${names[0]}”` : `${want.length} ad sets (${names.map(n => `“${n}”`).join(', ')})`}, headline “${copy.headline}”, linking to ${copy.link.host}${copy.link.pathname}`;
  const after = { level: 'ads', name: adName, adsets: want, headline: copy.headline, link, cta: copy.cta, picture: { kind: b.picture.kind, width: cut.width, height: cut.height } };

  // 1) the four pictures, 2) one creative, 3) one ad per ad set (PAUSED, then on)
  const images = {};
  for (const [ratio, jpeg] of Object.entries(cut.sizes)) {
    const nm = `${slug(adName).slice(0, 40) || 'ad'}-${ratio.replace(':', 'x')}-${nowDate.getTime()}`;
    const r = await uploadAdImage({ name: nm, bytesBase64: jpeg.toString('base64') });
    if (!r.ok) return fail(502, `Meta wouldn’t take the picture (${r.error}). ${HOLD}`);
    if (r.dryRun) { images[ratio] = 'dry'; continue; }
    images[ratio] = r.images?.[nm]?.hash || r.id;
  }
  const copySets = [{ headline: copy.headline, text: copy.text, ...(copy.description ? { description: copy.description } : {}) }];
  const cr = await createAdCreative({ name: `${now.name} · ${adName}`.slice(0, 200), link, cta: copy.cta, copySets, images });
  if (!cr.ok) return fail(502, `Meta said no to the ad (${cr.error}). ${HOLD}`);
  if (cr.dryRun) {
    try { await createRow('actions', { campaign_id: campaignId, kind: 'meta_ad_new', by: who, dry_run: true, detail: `Recorded only (live changes are off): ${sentence}.`, before: {}, after }); }
    catch { return fail(502, `Ops couldn’t write this down, so it did nothing. Try again in a moment. ${HOLD}`); }
    return { ok: true, dryRun: true, warn: copy.warn, message: `Recorded only: nothing was made in Meta because live changes are off. With them on, there would be ${sentence}.` };
  }
  const made = []; let problem = '';
  for (const [i, sid] of want.entries()) {
    const a = await createAd({ adsetId: sid, creativeId: cr.id, name: adName });
    if (!a.ok) { problem = `making it in “${names[i]}”: ${a.error}`; break; }
    made.push(a.id);
    const on = await setStatus(a.id, 'ACTIVE');
    if (!on.ok) { problem = `switching it on in “${names[i]}”: ${on.error}`; break; }
  }
  if (problem) {
    const msg = `The ad “${adName}” went into ${made.length} of ${want.length} ad sets in ${cname}, then Meta said no while ${problem}. What was made is listed in Recent changes; finish it in Ads Manager.`;
    await createRow('actions', { campaign_id: campaignId, kind: 'meta_ad_new', by: who, dry_run: false, detail: msg, before: {}, after: { ...after, failed: true, ad_ids: made, creative_id: cr.id } }).catch(() => {});
    return fail(502, msg);
  }
  let row = null;
  try { row = await createRow('actions', { campaign_id: campaignId, kind: 'meta_ad_new', by: who, dry_run: false, detail: `${sentence[0].toUpperCase()}${sentence.slice(1)}.`, before: {}, after: { ...after, status: 'ACTIVE', ad_ids: made, creative_id: cr.id }, reverse_to: { level: 'ads', status: 'PAUSED' } }); }
  catch (e) { console.error('Ads: could not record a new ad', String(e.message || e).slice(0, 120)); }
  const paused = names.filter((n, i) => open.find(s => s.id === want[i]).status !== 'ACTIVE');
  const done = `Added: “${adName}” in ${want.length} ad set${want.length === 1 ? '' : 's'} of ${cname}. Meta reviews new ads first, which can take a few hours.${paused.length ? ` It runs once ${paused.length === 1 ? 'its ad set is' : 'those ad sets are'} resumed (${paused.map(n => `“${n}”`).join(', ')} ${paused.length === 1 ? 'is' : 'are'} paused).` : ''}`;
  return { ok: true, dryRun: false, ad_ids: made, warn: copy.warn, message: row ? done : `${done} (It could not be written to the list of changes. Tell Jacob.)` };
}
