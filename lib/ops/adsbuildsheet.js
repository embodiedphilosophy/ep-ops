// Ad Campaigns › Build dashboard (Dec 17 2026): how a campaign is put together, on one page. The template is EP's standard build
// (Draft.js / buildCampaign in meta-ads.js): 5 targeting groups (ad sets) × 5 ads, each ad a picture in 4 placements, and the same words on
// every ad: 5 primary texts, 5 headlines, a description, the landing page link and the buttons (CTAs). sheetOf() lays a real campaign
// read from Meta (Meditation Resolution by default) into that template; empty slots show what a new one still needs. Read only.
import FILES from '../../data/ad-creative-files.json';
import { getCampaignForSheet, listCampaignAdSetsForSheet, listCampaignAdsForSheet, getAdForSheet, getAdImages, listAllCampaigns, managerUrl } from './meta-ads.js';

export const PLACEMENTS = [
  { ratio: '9:16', name: 'Stories and Reels', size: '1080 × 1920' },
  { ratio: '4:5', name: 'Feed', size: '1080 × 1350' },
  { ratio: '1:1', name: 'Square', size: '1080 × 1080' },
  { ratio: '1.91:1', name: 'Landscape', size: '1200 × 628' },
];
export const SLOTS = { groups: 5, ads: 5, bodies: 5, titles: 5, descriptions: 1, ctas: 5 };
export const CTA_WORDS = { LEARN_MORE: 'Learn more', SEE_DETAILS: 'See details', SIGN_UP: 'Sign up', SHOP_NOW: 'Shop now', GET_OFFER: 'Get offer', SUBSCRIBE: 'Subscribe', BOOK_TRAVEL: 'Book now', DOWNLOAD: 'Download', APPLY_NOW: 'Apply now', REGISTER_NOW: 'Register now', ORDER_NOW: 'Order now', CONTACT_US: 'Contact us', GET_QUOTE: 'Get quote', WATCH_MORE: 'Watch more', SEE_MORE: 'See more', BUY_NOW: 'Buy now', NO_BUTTON: 'No button' };
export const GOAL_WORDS = { OUTCOME_SALES: 'Sales', OUTCOME_LEADS: 'Leads (sign-ups)', OUTCOME_TRAFFIC: 'Visits', OUTCOME_ENGAGEMENT: 'Engagement', OUTCOME_AWARENESS: 'Awareness' };
export const DEFAULT_MATCH = /meditation resolution|medres|\bmr ?27\b/i;

const uniq = xs => [...new Set(xs.map(x => String(x || '').trim()).filter(Boolean))];
const ratioOf = (img, dims) => {
  const label = (img.adlabels || []).map(l => l.name).find(n => PLACEMENTS.some(p => p.ratio === n));
  if (label) return label;
  const d = dims?.[img.hash]; if (!d?.width || !d?.height) return '';
  const r = d.width / d.height;
  return r < 0.7 ? '9:16' : r < 0.9 ? '4:5' : r < 1.2 ? '1:1' : '1.91:1';
};

// Every picture hash anywhere in a creative (keys hash / image_hash, at any depth)
export function hashesIn(o, out = new Set()) {
  if (Array.isArray(o)) o.forEach(x => hashesIn(x, out));
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { if ((k === 'hash' || k === 'image_hash') && typeof v === 'string') out.add(v); else hashesIn(v, out); }
  return out;
}

// Targeting in plain words: { places, ages, audiences, excluded, interests, advantage }
export function targetingOf(t = {}) {
  const geo = t.geo_locations || {};
  const places = [...(geo.countries || []), ...(geo.regions || []).map(r => r.name), ...(geo.cities || []).map(c => c.name)];
  const interests = (t.flexible_spec || []).flatMap(f => [...(f.interests || []), ...(f.behaviors || [])]).map(x => x.name);
  return {
    places: places.join(', ') || '—',
    ages: t.age_min || t.age_max ? `${t.age_min || 18}–${t.age_max || '65+'}` : '—',
    audiences: (t.custom_audiences || []).map(a => a.name || a.id),
    excluded: (t.excluded_custom_audiences || []).map(a => a.name || a.id),
    interests,
    advantage: t.targeting_automation?.advantage_audience === 1,
  };
}

// One creative → { images: { ratio: url }, bodies, titles, descriptions, links, ctas }
export function creativeOf(cr = {}, imageUrls = {}, dims = {}) {
  const f = cr.asset_feed_spec, ld = cr.object_story_spec?.link_data || {}, vd = cr.object_story_spec?.video_data || {};
  const images = {};
  if (f?.images?.length) for (const img of f.images) { const r = ratioOf(img, dims); if (r && !images[r]) images[r] = imageUrls[img.hash] || img.url || ''; }
  // Pictures Ads Manager attaches per placement can sit elsewhere in the creative (placement customisations, the story spec): any picture
  // found anywhere goes in by its shape
  for (const h of hashesIn(cr)) { const r = ratioOf({ hash: h }, dims); if (r && !images[r] && imageUrls[h]) images[r] = imageUrls[h]; }
  if (!Object.keys(images).length && (ld.picture || cr.image_url || cr.thumbnail_url)) images['1:1'] = ld.picture || cr.image_url || cr.thumbnail_url;
  // A flexible ad keeps its words in asset_feed_spec but often its link and button in object_story_spec (or on the creative): read both
  const cta = [ld.call_to_action?.type, vd.call_to_action?.type, cr.call_to_action_type];
  return {
    images,
    video: !!(f?.videos?.length || vd.video_id),
    bodies: uniq([...(f?.bodies || []).map(b => b.text), ld.message, vd.message, cr.body]),
    titles: uniq([...(f?.titles || []).map(b => b.text), ld.name, vd.title, cr.title]),
    descriptions: uniq([...(f?.descriptions || []).map(b => b.text), ld.description, vd.link_description]),
    links: uniq([...(f?.link_urls || []).map(l => l.website_url || l.display_url), ld.link, ld.call_to_action?.value?.link, vd.call_to_action?.value?.link].map(u => String(u || '').replace(/[?&]utm_[^&]*/g, '').replace(/\?$/, ''))),
    ctas: uniq([...(f?.call_to_action_types || []), ...(f?.call_to_actions || []).map(c => c.type), ...cta]),
  };
}

// Placement versions kept in Ops (data/ad-creative-files.json) fill a placement Ops couldn't read from Meta, marked notInMeta (shown as "Ops copy"). An ad named
// "MR27-01-begin" is MR27 / 01.
export function withFiles(ad, files = FILES) {
  const m = String(ad.name || '').match(/^([A-Za-z]+\d*)[-_ ]?(\d{2})\b/), mine = m && files?.[m[1].toUpperCase()]?.[m[2]];
  if (!mine) return ad;
  const images = { ...ad.images }, notInMeta = {};
  for (const [ratio, url] of Object.entries(mine)) if (!images[ratio] && url) { images[ratio] = url; notInMeta[ratio] = true; }
  return { ...ad, images, notInMeta };
}

// The campaign laid into the template. ads: the ads of one targeting group (they are the same in every group), each once.
export function sheetOf({ campaign, adsets, ads, imageUrls = {}, dims = {}, files = FILES }) {
  const groups = (adsets || []).map(a => ({ id: a.id, name: a.name, status: a.effective_status || a.status, budget_cents: Number(a.daily_budget || a.lifetime_budget || 0) || null, lifetime: !a.daily_budget && !!a.lifetime_budget, ...targetingOf(a.targeting) }));
  // The same ads run in every targeting group, so the pictures come from ONE group: the one carrying the most ads (each ad once, by name)
  const nameOf = ad => String(ad.name || '').replace(/^.*·\s*/, '').trim();
  const perSet = new Map();
  for (const ad of ads || []) { const k = ad.adset_id || ''; if (!perSet.has(k)) perSet.set(k, new Map()); const m = perSet.get(k); if (!m.has(nameOf(ad))) m.set(nameOf(ad), ad); }
  const [shownSet, chosen] = [...perSet].sort((a, b) => b[1].size - a[1].size)[0] || ['', new Map()];
  const adRows = [...chosen.values()].sort((a, b) => nameOf(a).localeCompare(nameOf(b))).map(ad => withFiles({ name: nameOf(ad), status: ad.effective_status || ad.status, ...creativeOf(ad.creative || {}, imageUrls, dims) }, files));
  const allWords = (ads || []).map(ad => creativeOf(ad.creative || {}, imageUrls, dims));
  const all = k => uniq(allWords.flatMap(a => a[k]));
  const words = { bodies: all('bodies'), titles: all('titles'), descriptions: all('descriptions'), links: all('links'), ctas: all('ctas') };
  const filled = {
    groups: groups.length, ads: adRows.length, images: adRows.reduce((n, a) => n + PLACEMENTS.filter(p => a.images[p.ratio]).length, 0), notInMeta: adRows.reduce((n, a) => n + Object.keys(a.notInMeta || {}).length, 0),
    bodies: words.bodies.length, titles: words.titles.length, descriptions: words.descriptions.length, links: words.links.length, ctas: words.ctas.length,
  };
  return {
    campaign: campaign && { id: campaign.id, name: campaign.name, goal: GOAL_WORDS[campaign.objective] || campaign.objective || '—', status: campaign.effective_status || campaign.status, daily_cents: Number(campaign.daily_budget || 0) || null, lifetime_cents: Number(campaign.lifetime_budget || 0) || null, starts: String(campaign.start_time || '').slice(0, 10), ends: String(campaign.stop_time || '').slice(0, 10), url: managerUrl(campaign.id) },
    groups, ads: adRows, words, filled, firstAdId: [...chosen.values()][0]?.id || '', shownGroup: groups.find(g => g.id === shownSet)?.name || '',
    sharedWords: adRows.length < 2 || adRows.every(a => JSON.stringify(a.bodies) === JSON.stringify(adRows[0].bodies)),
  };
}

// Read one campaign from Meta and lay it into the template. id: a Meta campaign ID, or '' for the default (Meditation Resolution).
// → { ok, choices: [{ id, name }], sheet? , error? }
export async function buildSheet(id = '') {
  const list = await listAllCampaigns();
  if (!list.ok) return { ok: false, error: list.error || 'Meta didn’t answer.', choices: [] };
  const camps = (list.data || []).slice().sort((a, b) => String(b.created_time || b.start_time || '').localeCompare(String(a.created_time || a.start_time || '')));
  const choices = camps.map(c => ({ id: c.id, name: c.name, status: c.effective_status || c.status }));
  const pick = id || (camps.find(c => DEFAULT_MATCH.test(c.name || '')) || {}).id || '';
  if (!pick || pick === 'template') return { ok: true, choices, pick: 'template', sheet: null };
  const [c, sets, ads] = await Promise.all([getCampaignForSheet(pick), listCampaignAdSetsForSheet(pick), listCampaignAdsForSheet(pick)]);
  if (!c.ok) return { ok: false, error: c.error || 'Meta didn’t answer.', choices, pick };
  const hashes = uniq((ads.data || []).flatMap(a => [...hashesIn(a.creative || {})]));
  const imgs = hashes.length ? await getAdImages(hashes) : { ok: true, data: [] };
  const imageUrls = {}, dims = {};
  for (const i of imgs.data || []) { imageUrls[i.hash] = i.url || i.permalink_url || ''; dims[i.hash] = { width: i.width, height: i.height }; }
  return { ok: true, choices, pick, sheet: sheetOf({ campaign: { id: pick, ...c }, adsets: sets.data || [], ads: ads.data || [], imageUrls, dims }),
    partial: !sets.ok || !ads.ok || !imgs.ok };
}

// For directors: exactly what Meta sends for one ad's creative, with the size of every picture in it (Build dashboard › "What Meta sends")
export async function rawAd(adId) {
  const ad = await getAdForSheet(adId);
  if (!ad.ok) return { ok: false, error: ad.error || 'Meta didn’t answer.' };
  const hs = [...hashesIn(ad.creative || {})], imgs = hs.length ? await getAdImages(hs) : { ok: true, data: [] };
  const { ok, ...rest } = ad;
  return { ok: true, ad: rest, images: (imgs.data || []).map(i => ({ hash: i.hash, width: i.width, height: i.height, url: i.url })), imagesOk: imgs.ok, hashesFound: hs.length };
}
