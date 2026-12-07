// Circle workflow webhooks (replaces three Make scenarios that only listened for Circle workflows):
//   "Circle → EP Members"                 a row on the revenue sheet's Members tab for each workflow event
//   "Circle any checkout → Kit"           the buyer in Kit, tagged "Stage: Customer" and "Circle checkout synced"
//   "Circle subscription canceled → Kit"  tagged "Stage: Lapsed" (and the workflow's own tag), member tags off,
//                                         and the win-back sequence unless the workflow says sequence_id=none
// Each Circle workflow keeps its address ending: only "hook.us2.make.com/" becomes
// "ops.embodiedphilosophy.com/api/ops/circle-hook/". The ending (Make's hook id) is the secret that says which job
// to do, and each workflow's own settings after the "?" (tag_id, member_tag_id, sequence_id) carry over unchanged.
// A dry run (says what it would do, changes nothing) until CIRCLE_HOOKS=live.
import { appendRows } from '../google';
import { findSubscriber, upsertSubscriber, addTag, removeTag, addToSequence } from '../kit';
import { memberById } from '../circle';
import { REVENUE_SHEET } from './ledgerkit';
import { circleTag } from './ssaccess';

const TAG = { customer: 24312402, checkoutSynced: 26923995, lapsed: 24312404, member: 24312403, winBack: 24364855 };
const WIN_BACK_SEQUENCE = 2920192;

// Make's hook id → which job
const HOOKS = {
  vk4auk6oyv4xczc2ucibazpv9kl4377d: 'members',
  kxwbu53m0qhl5pr7ynl547qur7qfoiob: 'checkout',
  xynef9wbx2puh1usu88i71dif9f44q4h: 'canceled',
  cecsoehaum8yebct6i6f6ey46nk8r3o7: 'sstag',     // Sādhana School paywall → Kit tag (lib/ops/ssaccess.js; live with SS_ACCESS)
};
const NAMES = { sstag: 'Circle SS access → Kit tag', members: 'Circle → EP Members', checkout: 'Circle checkout → Kit', canceled: 'Circle cancellation → Kit' };

export const isLive = () => process.env.CIRCLE_HOOKS === 'live';
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
const clean = v => String(v ?? '').trim();
const num = v => (/^\d+$/.test(clean(v)) ? Number(clean(v)) : null);

// Who the event is about: the email in the message, or the Circle member it names
async function personOf(body) {
  const d = body?.data || {};
  const cm = body?.community_member || d.community_member || {};
  const email = clean(body?.email || d.email || cm.email).toLowerCase();
  const id = clean(d.community_member_id || body?.community_member_id || cm.id || body?.member_id);
  if (email) return { email, name: clean(cm.name || body?.name || d.name), id };
  if (id) { const m = await memberById(id); if (m) return { ...m, id }; }
  return { email: '', name: '', id };
}

// What to do, before doing any of it (also what a dry run reports)
function plan(job, body, person, params) {
  if (job === 'members') {
    const d = body?.data || {};
    return [{ step: 'members row', row: [today(), 'Circle', clean(body?.space || d.space_name || d.space?.name) || 'Community', clean(body?.type || d.type || body?.event) || 'event', person.email, person.id, 'Circle workflow webhook'] }];
  }
  if (!person.email) return [];
  if (job === 'checkout') return [{ step: 'upsert', first: person.name.split(/\s+/)[0] || '' }, { step: 'tag', id: TAG.customer }, { step: 'tag', id: TAG.checkoutSynced }];
  if (job === 'canceled') {
    const out = [];
    if (num(params.get('tag_id'))) out.push({ step: 'tag', id: num(params.get('tag_id')) });
    out.push({ step: 'tag', id: TAG.lapsed });
    if (num(params.get('member_tag_id'))) out.push({ step: 'untag', id: num(params.get('member_tag_id')) }, { step: 'untag', id: TAG.member });
    const seq = clean(params.get('sequence_id'));
    if (seq.toLowerCase() !== 'none') out.push({ step: 'sequence', id: num(seq) || WIN_BACK_SEQUENCE }, { step: 'tag', id: TAG.winBack });
    return out;
  }
  return [];
}

export async function handle(hookId, body, params, { dry = !isLive() } = {}) {
  const job = HOOKS[clean(hookId)];
  if (!job) return { status: 404, result: { error: 'unknown hook' } };
  if (job === 'sstag') { const r = await circleTag(body, params); return { status: 200, result: { job: NAMES.sstag, dry: r.dry ?? true, steps: r.steps || [], ...(r.skipped ? { note: r.skipped } : { done: !r.dry }) } }; }
  const person = await personOf(body);
  const steps = plan(job, body, person, params);
  const result = { job: NAMES[job], dry, steps: steps.map(s => s.step + (s.id ? ` ${s.id}` : '')), found: !!person.email };
  if (!steps.length) return { status: 200, result: { ...result, note: 'No email in the message and none found in Circle: nothing to do.' } };
  if (dry) return { status: 200, result };
  let sub = null;
  for (const s of steps) {
    if (s.step === 'members row') await appendRows(REVENUE_SHEET(), "'Members'!A:G", [s.row], { typed: true });
    else if (s.step === 'upsert') sub = await upsertSubscriber(person.email, s.first);
    else if (s.step === 'tag') await addTag(s.id, person.email);
    else if (s.step === 'sequence') await addToSequence(s.id, person.email);
    else if (s.step === 'untag') {
      sub = sub || await findSubscriber(person.email);
      if (sub) await removeTag(s.id, sub.id).catch(e => { if (e.status !== 404) throw e; });   // not tagged: fine
    }
  }
  return { status: 200, result: { ...result, done: true } };
}
