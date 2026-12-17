// Ads › Autonomy (Build 1 of the autonomy program): the control framework for what Ops may change in Meta by itself.
//
// A STEP is one kind of automatic change, listed in STEPS below (a registry, so later builds add more). Each step has a three-way state kept in one small row of ads_settings
// (key `autonomy`): Off (not even recorded), Recommend only (the decision is recorded as "would have", nothing is changed in Meta) or On (it changes Meta, but only when the three
// locks are also open: OPS_LIVE=1, META_ADS_LIVE=live and Make's Ad Agent not on AUTO; lib/ops/adsrules.js lockState). Every step starts as Recommend only.
// The KILL SWITCH ("Pause all automatic changes") makes every step behave as Recommend only; it trips by itself when too many changes are wanted inside one hour.
// Each step carries a `scope` ('ops_made' now: campaigns built in Ops; 'all_campaigns' later) so a later build can widen it without a migration.
//
// LIMITS (per step, editable by directors): most ad sets paused in a day, most the total daily budget may rise in a day (a share of the CURRENT total daily budget of the live ad
// sets), and most automatic changes in an hour. A decision over a limit is recorded as held, not applied.
//
// The DECISION LOG (ads_settings key `autonomy_log`) keeps every decision, would-have or real, with the numbers it was based on; evaluateTrackRecord() looks at what happened three
// days later (from ads_results) and labels it. Nothing here calls Meta. Alerts go through lib/ops/alerts.js (announce below); no phone number is ever put in a log or a page.
import { peekRows, createRow, updateRow, listResults } from './adsstore.js';
import { readSettingValue, writeSetting, getConfig, resolvePeople, loadPeopleSettings, makeDeps, raiseAlert } from './alerts.js';
import { nyDate, addDays } from './adssync.js';
import { readAdoption, watched } from './adsadoptstore.js';

export const STATE_KEY = 'autonomy', LOG_KEY = 'autonomy_log';
export const STATES = ['off', 'recommend', 'on'];
export const STATE_WORD = { off: 'Off', recommend: 'Recommend only', on: 'On' };
const HOUR = 3600e3, user = m => Object.assign(new Error(m), { user: true });

// The registry. kind: 'pause' (counts ad sets or ads turned off) or 'raise' (counts budget added). scope: where it may act.
export const STEPS = {
  pause_non_converters: { title: 'Pause ad sets that are not converting', kind: 'pause', scope: 'ops_made',
    does: 'Each morning Ops will turn OFF, in Meta, any ad set whose return (judged on real sales where it can) over the last 3 days is below the turn-off line (1.2× unless that campaign’s rules say otherwise) once it has spent the campaign’s minimum, and the weakest ad in a set where a campaign’s rules ask for that. Each pause can be put back with its Reverse button.' },
  scale_winners: { title: 'Raise the budget of ad sets that are winning', kind: 'raise', scope: 'ops_made',
    does: 'Each morning Ops will raise, in Meta, the daily budget of any ad set whose return (judged on real sales) over the last 3 days is at or above the raise line (1.5× unless that campaign’s rules say otherwise) by that campaign’s step (20%), at most once every 48 hours, and never above that ad set’s own ceiling if one is set. Each raise can be put back with its Reverse button.' },
};
// Build 3 adds three steps that make or read things in Ops's own database and never change Meta: 'build' (a draft is built, a person must still approve and press Launch) and 'read' (a result is read and written down).
STEPS.auto_relaunch = { title: 'Build drafts of past winners to run again', kind: 'build', scope: 'ops_made',
  does: 'Once a day, when a finished campaign qualifies as a “Run it again” suggestion (it returned at or above its raise line on real sales, with enough spend and purchases), Ops builds the unsent draft for you, with fresh copy and the pictures that worked, and puts it under “Waiting for approval”. Ops never launches it: a person (Jake or Rebecka) must read the words and the pictures and press Launch. Nothing is sent to Meta, and it builds nothing while Make’s Ad Agent is on AUTO.',
  means: { off: 'Ops does not look for past winners and records nothing.', recommend: 'Ops notes which past winners it would have built a draft for. Nothing is built and nothing is sent to Meta.', on: 'Ops builds the draft (it only ever makes an unsent draft) and tells the Ads people. It never launches. It builds nothing while Make’s Ad Agent is on AUTO.' },
  on_text: 'Ops will build unsent drafts by itself, at most as many a week as the limit below, and tell the Ads people each time. It never sends anything to Meta and never launches: a person always reads the copy and the pictures and presses Launch. It builds nothing while Make’s Ad Agent is on AUTO.' };
STEPS.experiment_reading = { title: 'Read the results of experiments', kind: 'read', scope: 'ops_made',
  does: 'When an experiment’s read date comes and it has spent and sold enough, Ops reads how it did against the original (on real sales where they can be matched), decides win, did not work or could not tell, and writes it down in Findings. It only reads: nothing is changed in Meta, and an experiment is only ever started by a person.',
  means: { off: 'Ops does not read experiments by itself. You can still press “Read it now” on an experiment.', recommend: 'Ops works out each due experiment’s verdict and writes it down as “would have”; you press “Read it now” to make it official.', on: 'Ops reads each due experiment, saves the verdict and writes the finding by itself, and tells the Ads people.' },
  on_text: 'Ops will read each experiment when it is due, save its verdict and write it into Findings, and tell the Ads people. This only reads: nothing is changed in Meta and Ops never starts an experiment.' };
STEPS.suggestion_reading = { title: 'Read the results of launched suggestions', kind: 'read', scope: 'ops_made',
  does: 'Two weeks after a suggestion was launched, Ops reads how that campaign did (on real sales where they can be matched) and writes what was tried, the numbers and a verdict into Findings, so the same idea is not repeated if it did not work. It only reads: nothing is changed in Meta.',
  means: { off: 'Ops does not read launched suggestions by itself. You can still press “Write it up” on one.', recommend: 'Ops notes which launched suggestions it would have written up. You press “Write it up” to make it official.', on: 'Ops reads each launched suggestion after its window and writes the finding by itself.' },
  on_text: 'Ops will read each launched suggestion two weeks after it started and write the finding by itself. This only reads: nothing is changed in Meta.' };
export const STEP_IDS = Object.keys(STEPS);
export const RULE_STEP_IDS = STEP_IDS.filter(id => ['pause', 'raise'].includes(STEPS[id].kind));   // the steps the morning rules use
export const STEP_OF = { turn_off: 'pause_non_converters', pause_ad: 'pause_non_converters', raise_budget: 'scale_winners' };   // morning-rule decision → step

export const LIMIT_FIELDS = {
  max_pauses_day: ['Most ad sets or ads paused in a day', 1, 100, 5, 'pause'],
  max_raise_pct_day: ['Most the total daily budget may rise in a day (% of today’s total)', 1, 100, 20, 'raise'],
  max_changes_hour: ['Most automatic changes in an hour', 1, 100, 30, 'any'],
  max_builds_week: ['Most drafts Ops may build by itself in a week', 1, 10, 2, 'build'],
};
export const limitDefs = id => Object.entries(LIMIT_FIELDS).filter(([, f]) => (f[4] === 'any' ? STEPS[id].kind !== 'read' : f[4] === STEPS[id].kind)).map(([k, f]) => ({ key: k, label: f[0], min: f[1], max: f[2], default: f[3] }));
// The scope a step really has. Until a director has chosen one, it is 'all_campaigns' once something has been adopted (the point of adopting) and 'ops_made' before that.
export const SCOPES = ['ops_made', 'all_campaigns'];
export const SCOPE_WORD = { ops_made: 'Only campaigns built in Ops', all_campaigns: 'Campaigns built in Ops, and adopted campaigns that are On' };
export const scopeOf = (a, id, hasAdopted) => (a.steps[id].scope_set && SCOPES.includes(a.steps[id].scope) ? a.steps[id].scope : hasAdopted ? 'all_campaigns' : 'ops_made');
const dflt = () => ({ kill: { on: false, by: '', at: '', why: '' }, steps: Object.fromEntries(STEP_IDS.map(id => [id, { state: 'recommend', scope: STEPS[id].scope, by: '', at: '' }])), limits: {}, history: [] });

export async function readAutonomy() {
  const raw = (await readSettingValue(STATE_KEY, null)) || {}, d = dflt();
  for (const id of STEP_IDS) { const s = raw.steps?.[id]; if (s) d.steps[id] = { ...d.steps[id], ...s, state: STATES.includes(s.state) ? s.state : 'recommend', scope: s.scope_set && SCOPES.includes(s.scope) ? s.scope : STEPS[id].scope, scope_set: !!s.scope_set }; }
  return { ...d, kill: { ...d.kill, ...(raw.kill || {}) }, limits: raw.limits || {}, history: Array.isArray(raw.history) ? raw.history : [] };
}
export const limitsOf = (a, id) => Object.fromEntries(limitDefs(id).map(f => [f.key, Number.isFinite(Number(a.limits?.[id]?.[f.key])) && a.limits?.[id]?.[f.key] != null ? Number(a.limits[id][f.key]) : f.default]));
// The state a step really behaves in: the kill switch turns On into Recommend only (Off stays Off: nothing is recorded)
export const modeOf = (a, id) => { const s = a.steps[id]?.state || 'recommend'; return a.kill.on && s === 'on' ? 'recommend' : s; };

const keepHistory = (a, at, by, what, from, to) => { a.history = [{ at, by, what, from, to }, ...a.history].slice(0, 60); };
const stateRow = (who, detail, before, after) => createRow('actions', { campaign_id: 'account', kind: 'autonomy_state', by: who, dry_run: false, detail, before, after });

// ---- Changing the controls (directors; the route checks). `log` is the Change Log writer.
export async function setStepState({ step, state, who, confirm = false, now = new Date(), log = async () => {} }) {
  if (!STEPS[step]) throw user('That isn’t one of the steps.');
  if (!STATES.includes(state)) throw user('A step is Off, Recommend only or On.');
  if (state === 'on' && confirm !== true) throw user('Turning a step On needs your confirmation. Nothing was changed.');
  const a = await readAutonomy(), from = a.steps[step].state;
  if (from === state) return { changed: false, state };
  const at = new Date(now).toISOString();
  a.steps[step] = { ...a.steps[step], state, by: who, at };
  keepHistory(a, at, who, STEPS[step].title, STATE_WORD[from], STATE_WORD[state]);
  await writeSetting(STATE_KEY, a, who);
  await stateRow(who, `${who} set “${STEPS[step].title}” from ${STATE_WORD[from]} to ${STATE_WORD[state]}.`, { step, state: from }, { step, state }).catch(() => {});
  await log(who, 'Ads: autonomy', STEPS[step].title, 'State', STATE_WORD[from], STATE_WORD[state]);
  return { changed: true, state };
}
// Ad Campaigns › Rules & automation › Morning rules (lib/ops/adsrulesby.js): both rule steps to one state, reaching adopted campaigns, in one write. Only what differs is changed and noted.
export async function setRuleSteps({ state, who, now = new Date() }) {
  if (!['on', 'recommend'].includes(state)) throw user('The rule steps are On or Recommend only here.');
  const a = await readAutonomy(), at = new Date(now).toISOString(), changed = [];
  let dirty = false;
  for (const id of RULE_STEP_IDS) {
    const st = a.steps[id];
    if (st.state === state && st.scope === 'all_campaigns' && st.scope_set) continue;
    if (st.state !== state) { keepHistory(a, at, who, STEPS[id].title, STATE_WORD[st.state], STATE_WORD[state]); changed.push(id); }
    a.steps[id] = { ...st, state, scope: 'all_campaigns', scope_set: true, by: who, at };
    dirty = true;
  }
  if (!dirty) return { changed: [] };
  await writeSetting(STATE_KEY, a, who);
  if (changed.length) await stateRow(who, `${who}: ${changed.map(id => `“${STEPS[id].title}”`).join(' and ')} ${state === 'on' ? 'now change Meta (when the locks are open)' : 'now only write down what they would do'}.`, { state: state === 'on' ? 'recommend' : 'on' }, { state }).catch(() => {});
  return { changed };
}
export async function setScope({ step, scope, who, now = new Date(), log = async () => {} }) {
  if (!STEPS[step]) throw user('That isn’t one of the steps.');
  if (!RULE_STEP_IDS.includes(step)) throw user('This step has no “where it acts” choice: it never changes Meta.');
  if (!SCOPES.includes(scope)) throw user('A step acts on campaigns built in Ops only, or on those and the adopted campaigns.');
  const a = await readAutonomy(), hasAdopted = watched(await readAdoption()).length > 0, from = scopeOf(a, step, hasAdopted);
  if (from === scope && a.steps[step].scope_set) return { changed: false, scope };
  const at = new Date(now).toISOString();
  a.steps[step] = { ...a.steps[step], scope, scope_set: true };
  keepHistory(a, at, who, `${STEPS[step].title}: where it acts`, SCOPE_WORD[from], SCOPE_WORD[scope]);
  await writeSetting(STATE_KEY, a, who);
  await stateRow(who, `${who} set where “${STEPS[step].title}” acts: ${SCOPE_WORD[from]} to ${SCOPE_WORD[scope]}.`, { step, scope: from }, { step, scope }).catch(() => {});
  await log(who, 'Ads: autonomy', STEPS[step].title, 'Where it acts', SCOPE_WORD[from], SCOPE_WORD[scope]);
  return { changed: from !== scope, scope };
}
export async function setKill({ on, who, now = new Date(), log = async () => {} }) {
  const a = await readAutonomy(), at = new Date(now).toISOString();
  if (!!a.kill.on === !!on) return { changed: false };
  a.kill = on ? { on: true, by: who, at, why: 'Switched on by hand.' } : { on: false, by: who, at, why: '' };
  keepHistory(a, at, who, 'Pause all automatic changes', on ? 'Off' : 'On', on ? 'On' : 'Off');
  await writeSetting(STATE_KEY, a, who);
  await stateRow(who, `${who} ${on ? 'switched on “Pause all automatic changes”: every step now only recommends' : 'switched “Pause all automatic changes” off: each step goes back to its own state'}.`, { kill: !on }, { kill: !!on }).catch(() => {});
  await log(who, 'Ads: autonomy', 'Pause all automatic changes', 'Switch', on ? 'off' : 'on', on ? 'on' : 'off');
  return { changed: true };
}
export async function saveLimits({ step, values, who, now = new Date(), log = async () => {} }) {
  if (!STEPS[step]) throw user('That isn’t one of the steps.');
  const a = await readAutonomy(), have = limitsOf(a, step), next = { ...have }, defs = limitDefs(step);
  for (const [k, v] of Object.entries(values || {})) {
    const f = defs.find(x => x.key === k); if (!f) continue;
    const n = Math.round(Number(v));
    if (!Number.isFinite(n) || n < f.min || n > f.max) throw user(`“${f.label}” needs a whole number from ${f.min} to ${f.max}.`);
    next[k] = n;
  }
  const changed = defs.filter(f => next[f.key] !== have[f.key]);
  if (!changed.length) return { changed: [], limits: have };
  a.limits = { ...a.limits, [step]: next };
  for (const f of changed) keepHistory(a, new Date(now).toISOString(), who, `${STEPS[step].title}: ${f.label}`, String(have[f.key]), String(next[f.key]));
  await writeSetting(STATE_KEY, a, who);
  for (const f of changed) { await stateRow(who, `${who} changed a limit of “${STEPS[step].title}”: ${f.label}, ${have[f.key]} to ${next[f.key]}.`, { step, [f.key]: have[f.key] }, { step, [f.key]: next[f.key] }).catch(() => {}); await log(who, 'Ads: autonomy', STEPS[step].title, f.label, String(have[f.key]), String(next[f.key])); }
  return { changed: changed.map(f => f.key), limits: next };
}

// ---- The decision log
const normLog = raw => ({ entries: Array.isArray(raw?.entries) ? raw.entries : [] });
const prune = (entries, now) => entries.filter(e => new Date(e.at).getTime() > new Date(now).getTime() - 75 * 86400e3).slice(-600);
const same = (e, f) => e.step === f.step && e.subject?.id === f.subject?.id && e.kind === f.kind && e.outcome === f.outcome;

// One run's view of the controls and the log. Decisions are recorded in memory and written once, by close(). preview: nothing is ever written.
export async function openRun({ now = new Date(), preview = false } = {}) {
  const a = await readAutonomy(), log = normLog(await readSettingValue(LOG_KEY, null)), at = new Date(now).toISOString(), day = nyDate(now), t = new Date(now).getTime();
  const hasAdopted = watched(await readAdoption()).length > 0, fresh = [], alerts = [];
  let dirtyState = false, tripped = null;
  const all = () => [...log.entries, ...fresh];
  const sameDay = e => nyDate(e.at) === day, lastHour = e => new Date(e.at).getTime() > t - HOUR;
  const run = {
    state: a, preview,
    mode: step => modeOf(a, step),
    scope: step => scopeOf(a, step, hasAdopted),
    killed: () => a.kill.on,
    usedDay: step => all().filter(e => e.step === step && e.outcome === 'applied' && sameDay(e)).reduce((n, e) => n + (STEPS[step].kind === 'raise' ? e.amount_cents || 0 : 1), 0),
    usedHour: step => all().filter(e => e.step === step && e.outcome === 'applied' && lastHour(e)).length,
    usedWeek: step => all().filter(e => e.step === step && e.outcome === 'applied' && new Date(e.at).getTime() > t - 7 * 24 * HOUR).length,
    // Has this step already written something down about this subject in the last `days` days (a would-have, a hold or a real one)? Keeps a daily recommendation from repeating.
    seen: (step, id, days) => all().some(e => e.step === step && e.subject?.id === id && new Date(e.at).getTime() > t - days * 24 * HOUR),
    heldHour: step => all().filter(e => e.step === step && e.outcome === 'held' && e.held_by === 'hour' && lastHour(e)).length,
    // May this change be made now? → { allow } or { allow: false, held_by, text }. baseCents: today's total daily budget of the live ad sets (for the raise limit).
    gate(step, { cents = 0, baseCents = 0 } = {}) {
      const L = limitsOf(a, step);
      if (STEPS[step].kind === 'read') return { allow: true };
      if (run.usedHour(step) + 1 > L.max_changes_hour) return { allow: false, held_by: 'hour', text: `Held by the hourly limit: ${L.max_changes_hour} automatic change${L.max_changes_hour === 1 ? '' : 's'} an hour for this step.` };
      if (STEPS[step].kind === 'pause' && run.usedDay(step) + 1 > L.max_pauses_day) return { allow: false, held_by: 'day', text: `Held by the daily limit: at most ${L.max_pauses_day} pause${L.max_pauses_day === 1 ? '' : 's'} a day for this step.` };
      if (STEPS[step].kind === 'build' && run.usedWeek(step) + 1 > L.max_builds_week) return { allow: false, held_by: 'week', text: `Held by the weekly limit: at most ${L.max_builds_week} draft${L.max_builds_week === 1 ? '' : 's'} built by itself in a week.` };
      if (STEPS[step].kind === 'raise') { const cap = Math.floor(baseCents * L.max_raise_pct_day / 100); if (run.usedDay(step) + cents > cap) return { allow: false, held_by: 'day', text: `Held by the daily limit: budgets may rise by at most ${L.max_raise_pct_day}% of the total daily budget (${usd(cap)}) in a day for this step.` }; }
      return { allow: true };
    },
    // Writes the decision down (in memory). Returns { entry } or { dup: true } when the same would-have, held or failed decision was already recorded today.
    record(e) {
      const entry = { id: `aut_${globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`, at, eval: null, ...e };
      if (entry.outcome !== 'applied' && all().some(x => sameDay(x) && same(x, entry))) return { dup: true };
      fresh.push(entry);
      if (entry.outcome === 'held' && entry.held_by === 'hour' && run.heldHour(entry.step) >= limitsOf(a, entry.step).max_changes_hour && !a.kill.on) run.trip(`Too many automatic changes were wanted inside one hour (${limitsOf(a, entry.step).max_changes_hour} is the limit for “${STEPS[entry.step].title}”).`);
      return { entry };
    },
    trip(why) {
      a.kill = { on: true, by: 'Automatic limit', at, why }; keepHistory(a, at, 'Automatic limit', 'Pause all automatic changes', 'Off', 'On'); dirtyState = true; tripped = why;
    },
    // Writes the log and any change of state, and returns the alerts to send (announce) and the counts.
    async close() {
      const mine = fresh, res = { alerts: [], applied: mine.filter(e => e.outcome === 'applied').length, would: mine.filter(e => e.outcome === 'would').length, held: mine.filter(e => e.outcome === 'held').length, tripped: !!tripped };
      if (preview) return res;
      if (mine.length || dirtyState) {
        await writeSetting(LOG_KEY, { entries: prune([...log.entries, ...mine], now) }, 'autonomy');
        if (dirtyState) { await writeSetting(STATE_KEY, a, 'autonomy'); await stateRow('Ops (automatic)', `Automatic changes were paused: ${tripped}`, { kill: false }, { kill: true }).catch(() => {}); }
      }
      for (const step of STEP_IDS.filter(id => !RULE_STEP_IDS.includes(id))) {
        const done = mine.filter(e => e.step === step && e.outcome === 'applied'), held = mine.filter(e => e.step === step && e.outcome === 'held');
        if (done.length) alerts.push(...(STEPS[step].kind === 'build' ? buildAlerts(step, done) : readAlerts(step, done)));
        if (held.length) alerts.push({ key: `auto-held-${step}-${day}`, level: 'routine', once: true, title: 'Ops held back a draft it wanted to build', measure: held.length, link: '/ops/campaigns?panel=rules&part=autonomy', numbers: { count: held.length, step },
          short: `Ops held back ${held.length} draft${held.length === 1 ? '' : 's'} it wanted to build.`, body: `${held.map(e => `- ${e.reason}`).join('\n')}\nNothing was built. You can change the limit or the step on the Autonomy page, or build the draft yourself from Suggestions.` });
      }
      for (const step of RULE_STEP_IDS) {
        const done = mine.filter(e => e.step === step && e.outcome === 'applied'), held = mine.filter(e => e.step === step && e.outcome === 'held');
        if (done.length) alerts.push({ key: `auto-done-${step}-${at}`, level: 'important', title: `Ops ${STEPS[step].kind === 'pause' ? 'paused' : 'raised the budget of'} ${done.length} ad set${done.length === 1 ? '' : 's'} automatically`, measure: done.length, link: '/ops/campaigns?panel=rules&part=autonomy', numbers: { count: done.length, step },
          short: `Ops made ${done.length} automatic change${done.length === 1 ? '' : 's'} (${STEPS[step].title}).`, body: `The step “${STEPS[step].title}” made ${done.length} change${done.length === 1 ? '' : 's'} in Meta this morning:\n${done.map(e => `- ${e.reason}`).join('\n')}\nTo undo one: open the campaign in Ads and press Reverse beside it. To stop all automatic changes at once, press “Pause all automatic changes” on the Autonomy page.` });
        if (held.length) alerts.push({ key: `auto-held-${step}-${day}`, level: 'important', once: true, title: `A limit held back ${held.length} automatic change${held.length === 1 ? '' : 's'}`, measure: held.length, link: '/ops/campaigns?panel=rules&part=autonomy', numbers: { count: held.length, step },
          short: `A limit held back ${held.length} change${held.length === 1 ? '' : 's'} (${STEPS[step].title}).`, body: `The step “${STEPS[step].title}” wanted to make ${held.length} more change${held.length === 1 ? '' : 's'} than its limits allow, so ${held.length === 1 ? 'it was' : 'they were'} not made:\n${held.map(e => `- ${e.reason}`).join('\n')}\nYou can change the limits on the Autonomy page, or make these changes yourself.` });
      }
      if (tripped) alerts.push({ key: `auto-trip-${at}`, level: 'urgent', title: 'Automatic changes were paused because too many happened in an hour', measure: 1, link: '/ops/campaigns?panel=rules&part=autonomy', numbers: {},
        short: 'Automatic changes were paused: too many were wanted in an hour.', body: `${tripped}\nOps has switched “Pause all automatic changes” on, so every step now only recommends. Nothing more will be changed until a director looks at the Autonomy page and switches it off again.` });
      res.alerts = alerts;
      return res;
    },
  };
  return run;
}
const usd = c => `$${((c || 0) / 100).toLocaleString('en-US', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

// The notes for the Ads people about what the build and read steps did (kept short; the details are on the Autonomy page and in Suggestions or Experiments)
const buildAlerts = (step, done) => done.map(e => ({ key: `auto-build-${e.subject.id}-${e.at}`, level: 'important', title: 'Ops built a draft that is waiting for your approval', measure: 1, link: '/ops/campaigns?view=next&part=suggestions', numbers: { count: 1, step },
  short: `A draft of “${e.subject.name}” is waiting for your approval.`, body: `${e.reason}\nOps built it as an unsent draft: nothing has been sent to Meta and nothing will be until a person reads the copy and the pictures and presses Launch. Find it under “Waiting for approval” in Ads › Suggestions.` }));
const readAlerts = (step, done) => [{ key: `auto-read-${step}-${done[0].at}`, level: 'routine', title: `Ops wrote down ${done.length} result${done.length === 1 ? '' : 's'}`, measure: done.length, link: '/ops/campaigns?view=next&part=experiments', numbers: { count: done.length, step },
  short: `Ops wrote down ${done.length} result${done.length === 1 ? '' : 's'} in Findings.`, body: `${done.map(e => `- ${e.reason}`).join('\n')}\nThey are in Ads › Experiments, under Findings, with the numbers.` }];

// ---- Telling people. Each alert goes through the one alert machine (levels, quiet hours); it is a note about something that happened, so it is closed straight away and never repeats.
export async function announce(list, { now = new Date(), preview = false, team = [], base = 'https://ops.embodiedphilosophy.com', deps } = {}) {
  const out = [];
  if (!list.length) return out;
  const cfg = await getConfig(), ctx = { now, preview, cfg, people: resolvePeople(team, await loadPeopleSettings(), cfg), deps: makeDeps(deps), base };
  for (const a of list) {
    if (a.once && !preview && (await peekRows('alerts', { key: a.key }, { limit: 1 })).length) continue;
    const r = await raiseAlert(a, ctx); out.push({ key: a.key, level: a.level, send: r.send });
    if (preview) continue;
    const row = (await peekRows('alerts', { key: a.key, state: 'open' }, { limit: 1 }))[0];
    if (row) await updateRow('alerts', row.id, { state: 'resolved', resolved_at: new Date(now).toISOString() });
  }
  return out;
}

// ---- The track record: what happened three days after each decision (synced daily results, ads_results). Run by the daily job. Pure maths in `judge`.
export const MIN_EVAL_CENTS = 2000, DUE_DAYS = 4, GIVE_UP_DAYS = 8, ENOUGH = 10;
const sumOf = rows => rows.reduce((t, r) => ({ spend: t.spend + r.spend_cents, revenue: t.revenue + r.revenue_cents, leads: t.leads + r.leads, purchases: t.purchases + r.purchases }), { spend: 0, revenue: 0, leads: 0, purchases: 0 });
const valueOfT = (metric, t) => (metric === 'cpl' ? (t.leads > 0 ? Math.round(t.spend / t.leads) / 100 : null) : t.spend > 0 ? Math.round((t.revenue / t.spend) * 100) / 100 : null);
// → { label, value, spend, ... } or null when it is too soon to say anything and more days may still arrive
export function judge(entry, rows, today) {
  const b = entry.basis || {}, metric = b.metric === 'cpl' ? 'cpl' : 'roas', d0 = nyDate(entry.at), from = addDays(d0, 1), to = addDays(d0, 3);
  if (today < addDays(d0, DUE_DAYS)) return null;
  const t = sumOf(rows.filter(r => r.date >= from && r.date <= to)), min = b.min_eval_cents || MIN_EVAL_CENTS, window = { from, to };
  const out = label => ({ label, window, spend_cents: t.spend, revenue_cents: t.revenue, leads: t.leads, value: valueOfT(metric, t) });
  if (entry.kind === 'pause' && entry.outcome === 'applied') return { ...out('not_judged'), note: 'it was turned off, so there is no “what happened next” to compare' };
  if (!rows.some(r => r.date >= from && r.date <= to) && today < addDays(d0, GIVE_UP_DAYS)) return null;   // nothing synced yet: wait a few more days
  if (t.spend < min) return out('too_early');
  const v = valueOfT(metric, t), line = Number(b.line);
  if (!Number.isFinite(line)) return out('too_early');
  const above = metric === 'cpl' ? v != null && v <= line : v != null && v >= line;
  if (entry.kind === 'pause') return out(above ? 'bad' : 'good');
  return out(above ? 'held_up' : 'faded');
}
export async function evaluateTrackRecord({ now = new Date() } = {}) {
  const log = normLog(await readSettingValue(LOG_KEY, null)), today = nyDate(now), out = { checked: 0, labelled: 0 };
  const due = log.entries.filter(e => !e.eval && RULE_STEP_IDS.includes(e.step) && ['would', 'applied'].includes(e.outcome) && today >= addDays(nyDate(e.at), DUE_DAYS));
  if (!due.length) return out;
  const byCampaign = new Map();
  for (const e of due) { out.checked++; const cid = e.subject?.campaign_id; if (!cid) continue; if (!byCampaign.has(cid)) byCampaign.set(cid, await listResults(cid, addDays(today, -30)).catch(() => [])); }
  for (const e of due) {
    const shared = e.subject?.id === e.subject?.campaign_id;   // the shared budget of an adopted campaign: the whole campaign's days
    const rows = (byCampaign.get(e.subject?.campaign_id) || []).filter(r => (e.subject.type === 'ad' ? r.ad_id === e.subject.id : shared ? !r.ad_id : r.adset_id === e.subject.id && !r.ad_id));
    const j = judge(e, rows, today);
    if (j) { e.eval = { at: new Date(now).toISOString(), ...j }; out.labelled++; }
  }
  if (out.labelled) await writeSetting(LOG_KEY, { entries: log.entries }, 'autonomy');
  return out;
}

// ---- What the page shows
const OUT_PAUSE = { good: 'it looks like a good call', bad: 'it looks like a bad call', too_early: 'it is too early to say' }, OUT_RAISE = { held_up: 'the higher budget held up', faded: 'the return faded', too_early: 'it is too early to say' };
const metricWord = (b, v) => (v == null ? 'no result' : b.metric === 'cpl' ? `${usd(Math.round(v * 100))} a lead` : `a return of ${+Number(v).toFixed(2)}×`);
export function describe(e) {
  const b = e.basis || {}, d = new Date(`${nyDate(e.at)}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  if (e.kind === 'build') return `${d}: Ops ${e.outcome === 'applied' ? 'built' : 'would have built'} an unsent draft of “${e.subject?.name || 'it'}” for a person to approve. ${e.reason}`;
  if (e.kind === 'read') return `${d}: Ops ${e.outcome === 'applied' ? 'wrote down' : 'would have written down'} the result for “${e.subject?.name || 'it'}”. ${e.reason}`;
  const was = e.outcome === 'applied' ? 'did' : 'would have', what = e.kind === 'pause' ? `pause ${e.subject?.name || 'it'}` : `raise ${e.subject?.name || 'it'} by ${usd(e.amount_cents)} a day`;
  const then = `${d}: Ops ${was} ${what}. At the time: ${metricWord(b, b.value)} over the last ${b.window_days || 3} days on ${usd(b.spend_cents)} spent (the line was ${b.metric === 'cpl' ? usd(Math.round((b.line || 0) * 100)) : `${b.line}×`}).`;
  if (!e.eval) return `${then} Three days later: not looked at yet.`;
  const v = e.eval, word = (e.kind === 'pause' ? OUT_PAUSE : OUT_RAISE)[v.label] || v.label;
  return `${then} The three days after: ${v.spend_cents ? `${metricWord(b, v.value)} on ${usd(v.spend_cents)} spent` : 'nothing was spent'}, so ${v.label === 'not_judged' ? v.note : word}. This is a rough guide, not a certainty.`;
}
export function trackRecord(step, entries) {
  const done = entries.filter(e => e.step === step && ['would', 'applied'].includes(e.outcome));
  if (!RULE_STEP_IDS.includes(step)) return { simple: true, n: done.length, enough: false, waiting: 0, did: done.filter(e => e.outcome === 'applied').length, would: done.filter(e => e.outcome === 'would').length, counts: {}, rates: {}, last: done.slice(-10).reverse().map(e => ({ id: e.id, at: e.at, outcome: e.outcome, label: '', text: describe(e) })) };
  const judged = done.filter(e => e.eval && e.eval.label !== 'not_judged');
  const c = l => judged.filter(e => e.eval.label === l).length, n = judged.length, pct = k => (n ? Math.round((k / n) * 100) : 0), raise = STEPS[step].kind === 'raise';
  return { n, enough: n >= ENOUGH, waiting: done.filter(e => !e.eval).length, counts: raise ? { held_up: c('held_up'), faded: c('faded'), too_early: c('too_early') } : { good: c('good'), bad: c('bad'), too_early: c('too_early') },
    rates: raise ? { held_up: pct(c('held_up')), faded: pct(c('faded')), too_early: pct(c('too_early')) } : { good: pct(c('good')), bad: pct(c('bad')), too_early: pct(c('too_early')) },
    last: done.slice(-10).reverse().map(e => ({ id: e.id, at: e.at, outcome: e.outcome, label: e.eval?.label || '', text: describe(e) })) };
}
const scopeText = sc => (sc === 'all_campaigns' ? 'Ad sets in campaigns built in Ops whose morning rules are switched on, and in campaigns made outside Ops that a director adopted and set to On. An adopted campaign set to Recommend only is only written down, never changed.' : 'Ad sets in campaigns built in Ops whose morning rules are switched on. Ads made outside Ops are not touched, even adopted ones.');
export async function autonomyView({ now = new Date(), locks }) {
  const a = await readAutonomy(), log = normLog(await readSettingValue(LOG_KEY, null)), day = nyDate(now), adoption = await readAdoption(), hasAdopted = watched(adoption).length > 0;
  const today = (step, outcome) => log.entries.filter(e => e.step === step && e.outcome === outcome && nyDate(e.at) === day).length;
  const make = locks?.makeMode || 'UNKNOWN', mk = !locks ? null : locks.makeOpen ? { open: true, text: make === 'OFF' ? 'Make’s Ad Agent is OFF: only Ops decides.' : `Make’s Ad Agent is on ${make}: it only suggests, so Ops may act.` } : { open: false, text: make === 'AUTO' ? 'Make’s Ad Agent is on AUTO: Ops will not act.' : locks.makeReadable ? `Make’s Ad Agent is on ${make}: Ops will not act until it is OFF or RECOMMEND ONLY.` : 'Ops can’t read Make’s Ad Agent setting, so it will not act.' };
  const lamps = !locks ? [] : [
    { id: 'ops_live', name: 'Back-office jobs (OPS_LIVE)', open: !!locks.cron, text: locks.cron ? 'Open: the daily and hourly jobs run on this project.' : 'Closed: the back-office jobs are paused here, so nothing runs by itself.' },
    { id: 'meta_live', name: 'Meta safety switch (META_ADS_LIVE)', open: !!(locks.gate && locks.token), text: !locks.token ? 'Closed: Meta isn’t connected.' : locks.gate ? 'Open: changes sent to Meta really happen.' : 'Closed: changes are only recorded, never sent to Meta.' },
    { id: 'make_agent', name: 'Make’s Ad Agent mode', open: mk.open, text: mk.text }];
  const steps = STEP_IDS.map(id => ({ id, title: STEPS[id].title, kind: STEPS[id].kind, has_scope: RULE_STEP_IDS.includes(id), means: STEPS[id].means || null, on_text: STEPS[id].on_text || '', scope: scopeOf(a, id, hasAdopted), scope_set: !!a.steps[id].scope_set, scope_text: RULE_STEP_IDS.includes(id) ? scopeText(scopeOf(a, id, hasAdopted)) : '', does: STEPS[id].does, state: a.steps[id].state, effective: modeOf(a, id), by: a.steps[id].by, at: a.steps[id].at,
    limits: limitsOf(a, id), limit_defs: limitDefs(id), today: { made: today(id, 'applied'), would: today(id, 'would'), held: today(id, 'held') }, track: trackRecord(id, log.entries) }));
  return { now: new Date(now).toISOString(), kill: a.kill, lamps, locks_open: !!locks?.open, steps, history: a.history.slice(0, 20), adopted: watched(adoption).length, scopes: SCOPES.map(id => ({ id, word: SCOPE_WORD[id] })) };
}
