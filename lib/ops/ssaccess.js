// Sādhana School access, off Make (replaces five Make scenarios):
//   "SamCart notifications → SS Circle access (engine)" + "SS access engine: grant / revoke Circle spaces + Kit tags"
//        → samcart(): a SamCart order, refund, cancellation, failed or recovered payment for a Sādhana School product
//          gives or takes away its Circle spaces and Kit tags, starts its email sequence, and logs a line on the
//          revenue sheet's Members tab.
//   "Kit SS tags → Circle access groups (year / season / Sahṛdaya Upāya)"
//        → tagGroups(): a Kit tag added or removed (Kit webhooks, ?tag=&action=) adds or removes the Circle access groups.
//   "Kit tag “Navarātri 2026” added → Circle invite + welcome sequence" → navaratri()
//   "Circle SS access → Kit tag" → circleTag(), from the Circle workflows (lib/ops/circlehooks.js)
// Staff (Jacob, Floss, hello@) are never removed from anything. A dry run (says what it would do) until SS_ACCESS=live.
import { circleCall, memberById } from '../circle';
import { addTag, removeTag, findSubscriber, addToSequence } from '../kit';
import { appendRows } from '../google';
import { REVENUE_SHEET } from './ledgerkit';

export const isLive = () => process.env.SS_ACCESS === 'live';
const STAFF = new Set(['jacob@embodiedphilosophy.com', 'yogawithfloss@gmail.com', 'hello@embodiedphilosophy.com']);
const clean = v => String(v ?? '').trim();
const list = v => clean(v).split(',').map(s => s.trim()).filter(Boolean);

// ---- what each Sādhana School product means (as the Make scenario had it) ----
const PRODUCTS = {
  year: [1117439, 1117467, 1117948, 1122728, 1122730, 1132501, 1133001, 1133002, 1133003, 1133005],
  fall: [1117471], winter: [1117473], spring: [1117474], summer: [1117476], su: [1132505, 1132509, 1132512],
};
export const tierOf = pid => Object.keys(PRODUCTS).find(k => PRODUCTS[k].includes(Number(pid))) || '';
const SHARED = '2896658,2896659,2896660,2896661,2897912';
const SEASON = { fall: '2896662,2896663', winter: '2896664,2896665', spring: '2896666,2896667', summer: '2896668,2896669' };
const SU = '2896670,2896671,2900305';
const GRANT_SPACES = { year: `${SHARED},${Object.values(SEASON).join(',')}`, su: `${SU},2897912`, ...Object.fromEntries(Object.entries(SEASON).map(([k, v]) => [k, `${SHARED},${v}`])) };
const REVOKE_SPACES = { year: `${SHARED},${Object.values(SEASON).join(',')},${SU}`, su: SU, ...SEASON };
const MEMBER_TAGS = { year: '24360185,24360186', fall: '24360185,24360187', winter: '24360185,24360188', spring: '24360185,24360189', summer: '24360185,24360190', su: '24360191' };
const LEFT_TAGS = { year: '24364852,24312404', fall: '24364853', winter: '24364853', spring: '24364853', summer: '24364853', su: '24364854' };
const OFF_TAGS = { year: '24360185,24360186', fall: '24360187', winter: '24360188', spring: '24360189', summer: '24360190', su: '24360191' };
const WELCOME_SEQ = '2925287', WIN_BACK_SEQ = '2920192';

// A SamCart notification → the engine request (or null when it isn't a Sādhana School product or has no email)
export function samcartRequest(b) {
  const pid = clean(b.product?.id || b.products?.[0]?.id || b.product_id || b.order?.products?.[0]?.id);
  const event = clean(b.type || b.event || b.event_type || b.notification_type).toLowerCase();
  const email = clean(b.customer?.email || b.email || b.customer_email).toLowerCase();
  const name = `${clean(b.customer?.first_name || b.first_name)} ${clean(b.customer?.last_name || b.last_name)}`.trim().replace(/"/g, '');
  const tier = tierOf(pid);
  if (!tier || !email) return null;
  const base = { email, name, tier };
  if (event === 'order' || event === 'upsellpurchased')
    return { ...base, action: 'grant', spaces: GRANT_SPACES[tier], tags_add: MEMBER_TAGS[tier], tags_remove: '', sequence_id: tier === 'su' ? '' : WELCOME_SEQ, note: `New order: ${event} product ${pid}` };
  if (event === 'refund' || event === 'cancel')
    return { ...base, action: 'revoke', spaces: REVOKE_SPACES[tier], tags_add: LEFT_TAGS[tier], tags_remove: OFF_TAGS[tier], sequence_id: tier === 'su' ? '' : WIN_BACK_SEQ, note: `Refund or cancel: ${event} product ${pid}` };
  if (event.includes('delinquent'))
    return { ...base, action: 'revoke', spaces: REVOKE_SPACES[tier], tags_add: LEFT_TAGS[tier], tags_remove: OFF_TAGS[tier], sequence_id: '', note: `Delinquent plan: ${event} product ${pid}` };
  if (event.includes('recover') || event.includes('restart'))
    return { ...base, action: 'grant', spaces: GRANT_SPACES[tier], tags_add: MEMBER_TAGS[tier], tags_remove: LEFT_TAGS[tier], sequence_id: '', note: `Plan recovered/restarted: ${event} product ${pid}` };
  if (event.includes('fail'))
    return { ...base, action: 'payment_failed', spaces: '', tags_add: '', tags_remove: '', sequence_id: '', note: `Payment failed (grace period, access kept): ${event} product ${pid}` };
  return null;
}

// The engine: Circle spaces, Kit tags, a sequence, a line on the Members tab. Each step on its own: one failing
// doesn't stop the others (as in Make). Returns what it did, step by step (no emails).
export async function engine(r, { dry = !isLive() } = {}) {
  const email = clean(r.email).toLowerCase(), staff = STAFF.has(email);
  const steps = [];
  if (r.action === 'grant' && list(r.spaces).length) {
    steps.push({ step: 'circle account', run: () => circleCall('/community_members', { method: 'POST', body: { email, name: r.name || email, space_ids: list(r.spaces).map(Number), skip_invitation: true } }) });
    for (const s of list(r.spaces)) steps.push({ step: `space +${s}`, run: () => circleCall('/space_members', { method: 'POST', body: { email, space_id: Number(s) } }) });
  }
  if (r.action === 'revoke' && !staff)
    for (const s of list(r.spaces)) steps.push({ step: `space -${s}`, run: () => circleCall(`/space_members?email=${encodeURIComponent(email)}&space_id=${Number(s)}`, { method: 'DELETE' }) });
  for (const t of list(r.tags_add)) steps.push({ step: `tag +${t}`, run: () => addTag(t, email) });
  if (list(r.tags_remove).length) {
    let sub;
    for (const t of list(r.tags_remove)) steps.push({ step: `tag -${t}`, run: async () => { sub ||= await findSubscriber(email); if (sub) await removeTag(t, sub.id).catch(e => { if (e.status !== 404) throw e; }); } });
  }
  if (clean(r.sequence_id)) steps.push({ step: `sequence ${r.sequence_id}`, run: () => addToSequence(r.sequence_id, email) });
  steps.push({ step: 'members log', run: () => appendRows(REVENUE_SHEET(), "'Members'!A:G", [[new Date().toISOString().slice(0, 16).replace('T', ' '), 'SS access engine', clean(r.note), clean(r.action), email, '', `spaces ${clean(r.spaces)} | +tags ${clean(r.tags_add)} | -tags ${clean(r.tags_remove)}`]]) });
  const out = { dry, action: r.action, tier: r.tier || '', staff, steps: steps.map(s => s.step), failed: [] };
  if (dry) return out;
  for (const s of steps) {
    try { const res = await s.run(); if (res && typeof res.status === 'number' && res.status >= 300 && !(s.step === 'circle account' && [409, 422].includes(res.status)) && !(s.step.startsWith('space') && [404, 409, 422].includes(res.status))) out.failed.push(`${s.step} (${res.status})`); }
    catch (e) { out.failed.push(`${s.step} (${String(e.status || e.message).slice(0, 40)})`); }
  }
  return out;
}

export async function samcart(body, opts) {
  const r = samcartRequest(body || {});
  if (!r) return { skipped: 'not a Sādhana School product, or no email' };
  return engine(r, opts);
}

// ---- Kit tag added/removed → Circle access groups ----
const ADD_GROUPS = { 24360186: '162496,162489,162490', 24360187: '162489,162490', 24360188: '162489,162491', 24360189: '162489,162492', 24360190: '162489,162493', 24360191: '162494,162496,162489,162490' };
const REMOVE_GROUPS = { 24360186: '162496,162489,162490,162491,162492,162493', 24360187: '162490', 24360188: '162491', 24360189: '162492', 24360190: '162493', 24360191: '162494' };
export async function tagGroups(body, params, { dry = !isLive() } = {}) {
  const email = clean(body?.subscriber?.email_address).toLowerCase(), tag = clean(params.get('tag')), action = clean(params.get('action'));
  const groups = list(action === 'add' ? ADD_GROUPS[tag] : action === 'remove' ? REMOVE_GROUPS[tag] : '');
  if (!email || !groups.length) return { skipped: 'no email, or not one of the Sādhana School tags' };
  if (action === 'remove' && STAFF.has(email)) return { skipped: 'staff are never removed' };
  const out = { dry, action, groups, failed: [] };
  if (dry) return out;
  for (const g of groups) {
    const r = action === 'add'
      ? await circleCall(`/access_groups/${g}/community_members`, { method: 'POST', body: { email } })
      : await circleCall(`/access_groups/${g}/community_members?email=${encodeURIComponent(email)}`, { method: 'DELETE' });
    if (r.status >= 300 && ![404, 409, 422].includes(r.status)) out.failed.push(`${g} (${r.status})`);
  }
  return out;
}

// ---- Kit tag "Navarātri 2026" added → Circle invitation to its spaces + welcome sequence ----
export async function navaratri(body, { dry = !isLive() } = {}) {
  const email = clean(body?.subscriber?.email_address).toLowerCase();
  if (!email) return { skipped: 'no email' };
  const out = { dry, steps: ['circle invite + Navarātri spaces', 'sequence 2925022'], failed: [] };
  if (dry) return out;
  const r = await circleCall('/community_members', { method: 'POST', body: { email, name: clean(body.subscriber.first_name) || email, space_ids: [2896981, 2896982], skip_invitation: false } });
  if (r.status >= 300 && ![409, 422].includes(r.status)) out.failed.push(`circle (${r.status})`);
  // Already in the community: make sure they're in the two spaces
  if ([409, 422].includes(r.status)) for (const s of [2896981, 2896982]) await circleCall('/space_members', { method: 'POST', body: { email, space_id: s } });
  await addToSequence(2925022, email).catch(() => out.failed.push('sequence'));
  return out;
}

// ---- Circle workflow (Sādhana School paywall) → Kit tag, optionally only for one paywall price ----
export async function circleTag(body, params, { dry = !isLive() } = {}) {
  const id = clean(body?.data?.community_member_id), tag = clean(params.get('tag_id')), price = clean(params.get('price_id'));
  if (!id || !tag) return { skipped: 'no member or no tag_id' };
  if (price && clean(body?.data?.paywall_price_id) !== price) return { skipped: 'another price' };
  if (dry) return { dry, steps: [`tag +${tag}`] };
  const m = await memberById(id);
  if (!m) return { skipped: 'member not found in Circle' };
  await addTag(tag, m.email);
  return { dry, steps: [`tag +${tag}`] };
}
