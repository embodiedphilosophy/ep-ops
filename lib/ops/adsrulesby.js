// Ad Campaigns › Rules & automation › Morning rules: ONE setting, "who applies the morning rules", in place of the Autonomy page's steps, scopes and per-campaign adoption.
//   make    Make's Ad Agent pauses and raises (as before 8 Dec 2026). Ops works out what it would do for every running campaign and writes it down beside what Make did.
//   ops     Ops pauses and raises, for every running sales and lead campaign, except the ones ticked "leave alone". It acts only while the locks are open: Make's Ad Agent
//           not on AUTO (the Mode on the revenue sheet's Ad Agent tab), META_ADS_LIVE=live and the jobs live here (lib/ops/adsrules.js lockState). Otherwise it writes down.
//   nobody  Nobody pauses or raises by itself. Ops works out and shows what the rules say each morning (Ad Campaigns › Live in Meta), and a person presses the buttons.
//
// It works THROUGH the existing machinery rather than beside it, so the morning rules, Reverse, the limits, the kill switch and the Make comparison stay exactly as tested:
//   - adoption (lib/ops/adsadoptstore.js): every running campaign made outside Ops that the rules can judge (sales or leads) is adopted, On when Ops applies the rules,
//     Recommend only otherwise; a campaign ticked "leave alone" is Not adopted. reconcile() brings the adoption in line; it runs when the setting changes and every hour (ads-sync).
//   - the two rule steps (pause_non_converters, scale_winners) are On when Ops applies the rules and Recommend only otherwise, reaching adopted campaigns.
// The rules' own numbers are the defaults (1.2× and 1.5×, lib/ops/adsplan.js RULE_DEFAULTS); a campaign keeps any numbers a director set for it before.
// Nothing is taken over until a director saves a choice on the page: before that, the older per-campaign controls (Settings › Detailed controls) decide, as they always did.
import { readSettingValue, writeSetting } from './alerts.js';
import { readAdoption, writeAdoption, inferGoal, defaultRule, MODE_WORD } from './adsadoptstore.js';
import { setRuleSteps } from './adsautonomy.js';
import { createRow } from './adsstore.js';
import { accountView } from './adsaccount.js';

export const KEY = 'rules_by';
export const CHOICES = ['make', 'ops', 'nobody'];
export const CHOICE_WORD = { make: 'Make’s Ad Agent', ops: 'Ops', nobody: 'Nobody (people press the buttons)' };
const user = m => Object.assign(new Error(m), { user: true });

export async function readRulesBy() {
  const r = (await readSettingValue(KEY, null)) || {};
  return { by: CHOICES.includes(r.by) ? r.by : 'make', set: CHOICES.includes(r.by), left_alone: Array.isArray(r.left_alone) ? r.left_alone.map(String) : [], by_who: r.by_who || '', at: r.at || '', history: Array.isArray(r.history) ? r.history : [] };
}
const save = (r, who) => writeSetting(KEY, { by: r.by, left_alone: r.left_alone, by_who: r.by_who, at: r.at, history: r.history.slice(0, 40) }, who);

// The mode each running campaign should have (pure). rows = Ads › Campaigns' rows (status, objective, made_in_ops).
export function wanted(rows, { by, left_alone }) {
  const out = {};
  for (const c of rows) {
    if (c.made_in_ops || c.status !== 'active') continue;
    if (!inferGoal(c.objective).goal) continue;   // traffic and the like: the rules don't judge them
    out[c.id] = left_alone.includes(c.id) ? 'none' : by === 'ops' ? 'on' : 'recommend';
  }
  return out;
}

// Bring the adoption and the two rule steps in line with the setting. Campaigns that stopped running are left as they are (the rules only look at running ones).
// rows: optional (tests); otherwise the saved look. Returns what changed.
export async function reconcile({ who = 'Ops (morning rules setting)', now = new Date(), rows = null } = {}) {
  const r = await readRulesBy();
  // Until a director has saved a choice, nothing is taken over: the older per-campaign adoption and step controls stay as they were (and so does production on deploy)
  if (!r.set) return { by: r.by, changed: [], steps: { changed: [] }, waiting: true };
  const list = rows || (await accountView({ now, all: true })).rows || [];
  const want = wanted(list, r), a = await readAdoption(), at = new Date(now).toISOString(), changed = [];
  for (const [id, mode] of Object.entries(want)) {
    const have = a.campaigns[id], from = have?.mode || 'none';
    if (from === mode) continue;
    const c = list.find(x => x.id === id), g = inferGoal(c.objective);
    const rec = have || { id, name: c.name, objective: c.objective, goal: g.goal, rule: defaultRule(g.goal), tag: '', by: '', at: '', history: [] };
    rec.name = c.name || rec.name; rec.mode = mode; rec.by = who; rec.at = at;
    rec.history = [{ at, by: who, what: 'Mode', from: MODE_WORD[from], to: MODE_WORD[mode] }, ...(rec.history || [])].slice(0, 40);
    a.campaigns[id] = rec;
    changed.push({ id, name: rec.name, from, to: mode });
  }
  if (changed.length) {
    await writeAdoption(a, who);
    await createRow('actions', { campaign_id: 'account', kind: 'adopt_mode', by: who, dry_run: false,
      detail: `The morning rules now cover ${changed.map(c => `“${c.name}” (${MODE_WORD[c.to]})`).join(', ')}.`, before: { modes: Object.fromEntries(changed.map(c => [c.id, c.from])) }, after: { modes: Object.fromEntries(changed.map(c => [c.id, c.to])) } }).catch(() => {});
  }
  const steps = await setRuleSteps({ state: r.by === 'ops' ? 'on' : 'recommend', who, now });
  return { by: r.by, changed, steps };
}

export async function setRulesBy({ by, who, confirm = false, now = new Date(), log = async () => {} }) {
  if (!CHOICES.includes(by)) throw user('Choose Make’s Ad Agent, Ops or Nobody.');
  if (by === 'ops' && confirm !== true) throw user('Letting Ops change budgets in Meta needs your confirmation. Nothing was changed.');
  const r = await readRulesBy(), from = r.by, at = new Date(now).toISOString();
  if (from === by && r.set) return { changed: false, by, ...(await reconcile({ who, now })) };
  r.by = by; r.by_who = who; r.at = at; r.history = [{ at, by: who, from, to: by }, ...r.history];
  await save(r, who);
  await createRow('actions', { campaign_id: 'account', kind: 'rules_by', by: who, dry_run: false, detail: `${who} set who applies the morning rules from ${CHOICE_WORD[from]} to ${CHOICE_WORD[by]}.`, before: { by: from }, after: { by } }).catch(() => {});
  await log(who, 'Ads: morning rules', 'Who applies them', '', CHOICE_WORD[from], CHOICE_WORD[by]);
  return { changed: true, by, ...(await reconcile({ who, now })) };
}

export async function setLeftAlone({ id, alone, who, now = new Date(), log = async () => {} }) {
  if (!/^[A-Za-z0-9_]{3,40}$/.test(String(id || ''))) throw user('That isn’t a campaign.');
  const r = await readRulesBy(), had = r.left_alone.includes(String(id));
  if (had === !!alone) return { changed: false };
  r.left_alone = alone ? [...r.left_alone, String(id)] : r.left_alone.filter(x => x !== String(id));
  await save(r, who);
  await log(who, 'Ads: morning rules', String(id), 'Leave alone', had ? 'Yes' : 'No', alone ? 'Yes' : 'No');
  return { changed: true, ...(await reconcile({ who, now })) };
}

// ---- What the page shows: the choice, what is really happening (the locks), every running campaign the rules can judge with its "leave alone" tick, and the stop switch.
export async function rulesView({ locks, now = new Date() } = {}) {
  const [r, acct, auton] = await Promise.all([readRulesBy(), accountView({ now, all: true }), import('./adsautonomy.js').then(m => m.readAutonomy())]);
  const rows = acct.rows || [], want = r.set ? wanted(rows, r) : {};
  const adopted = r.set ? {} : (await readAdoption()).campaigns;   // before a choice: show what the older controls say
  const campaigns = rows.filter(c => c.status === 'active' && !c.made_in_ops).map(c => ({ id: c.id, name: c.name, judged: !!inferGoal(c.objective).goal, why: inferGoal(c.objective).why || '', alone: r.left_alone.includes(c.id), mode: r.set ? want[c.id] || 'none' : adopted[c.id]?.mode || 'none' }));
  const ops = rows.filter(c => c.status === 'active' && c.made_in_ops).map(c => ({ id: c.id, name: c.name, ops_id: c.ops_id }));
  // What really happens tomorrow morning, in one sentence (the setting AND the locks)
  let effect;
  if (!r.set) effect = 'Nothing is chosen here yet, so the detailed controls decide, as before. Choose one above to make it the one setting.';
  else if (r.by === 'make') effect = locks.makeMode === 'AUTO' ? 'Make’s Ad Agent pauses and raises each morning. Ops writes down what it would have done, beside it.' : `You chose Make, but Make’s Ad Agent is set to ${locks.makeMode} on the revenue sheet, so it doesn’t change anything by itself. Ops only writes down what it would have done.`;
  else if (r.by === 'nobody') effect = 'Nobody changes budgets by itself. Each morning Ad Campaigns › Live in Meta shows what the rules say, and a person presses the buttons.';
  else if (auton.kill.on) effect = 'Ops would apply the rules, but “Pause all automatic changes” is on, so it only writes down what it would do.';
  else if (!locks.open) effect = `Ops is chosen, but nothing changes in Meta yet: ${locks.why.join('; ')}. Until then it only writes down what it would do.`;
  else effect = 'Ops pauses and raises each morning, with a Reverse button on every change.';
  return { by: r.by, set: r.set, by_who: r.by_who, at: r.at, choices: CHOICES.map(id => ({ id, word: CHOICE_WORD[id] })), effect, kill: auton.kill, campaigns, ops,
    locks: { open: !!locks.open, make_mode: locks.makeMode, make_readable: locks.makeReadable, gate: locks.gate, cron: locks.cron, token: locks.token, why: locks.why },
    history: r.history.slice(0, 10) };
}
