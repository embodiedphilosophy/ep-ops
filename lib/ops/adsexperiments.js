// Ads › Experiments and Findings (Autonomy Build 3): the engine around the rules in adsexperimentmath.js.
//
// WHERE THINGS LIVE: ads_settings, one small row each (the same pattern as the suggestions' states, so no new table and nothing new to migrate): `experiment:<id>` and `finding:<id>`.
// THE LIFE OF AN EXPERIMENT: proposed (worked out on page open from the Suggestions queue, never stored) → planned (a person pressed "Build the test draft": the existing "Build the draft" machinery makes an
// unsent draft; nothing goes to Meta) → running (a person pressed Launch on that draft, the existing Launch button; this is the moment it starts, who pressed it is "who approved") → concluded (read on its
// read date: automatically by the hourly job when the step "Read the results of experiments" is On, or by a person pressing "Read it now"; the verdict and a finding are written down) or cancelled.
// READING IS READ-ONLY: it reads the dashboard's own saved results (ads_results) and the safety net's saved real-sales reading. It never calls Meta, and it never starts, changes or stops a campaign.
import { listRows, createRow, getRow, updateRow, resultTotals, adsTablesExist } from './adsstore.js';
import { readRealState } from './adsrealsales.js';
import { readSettingGroups, putSetting, saveState, dbReason } from './adsrecords.js';
import { buildQueue } from './adsqueuemath.js';
import { readAutonomy, modeOf, STEPS } from './adsautonomy.js';
import { nyDate, addDays } from './adssync.js';
import { proposalFor, experimentVerdict, suggestionVerdict, makeFinding, SUPPRESS_DAYS, VERDICT_WORD } from './adsexperimentmath.js';

export { dbReason };
const user = m => Object.assign(new Error(m), { user: true });
const KEY = id => `experiment:${id}`, FKEY = id => `finding:${id}`;
const isOpen = e => ['planned', 'running'].includes(e.status);
const sumLife = rows => rows.reduce((t, r) => ({ spend_cents: t.spend_cents + r.spend_cents, revenue_cents: t.revenue_cents + r.revenue_cents, purchases: t.purchases + r.purchases }), { spend_cents: 0, revenue_cents: 0, purchases: 0 });
const lifeOf = async campaignId => sumLife(await resultTotals({ campaignId }));
const realOf = (real, campaignId) => (real?.readable ? real.campaigns?.[campaignId] : undefined);

// ---- Reading one experiment: its verdict now, from saved numbers only
async function verdictFor(exp, ctx, today) {
  const life = exp.draft_id ? await lifeOf(exp.draft_id) : null;
  return experimentVerdict(exp, life, realOf(ctx.real, exp.draft_id), today);
}
export async function concludeExperiment(exp, { who, now = new Date(), ctx, save = true }) {
  const today = nyDate(now), verdict = await verdictFor(exp, ctx || { real: await readRealState() }, today);
  if (verdict.label === 'too_early') return { done: false, verdict };
  if (!save) return { done: false, verdict, would: true };
  const next = { ...exp, status: 'concluded', verdict, concluded_at: new Date(now).toISOString(), concluded_by: who };
  const finding = makeFinding({ id: exp.id, kind: 'experiment', title: `${exp.offer}: ${exp.kind === 'audience' ? 'untried audiences' : 'fresh words and pictures'}`, why: exp.hypothesis, verdict, today, approved_by: exp.approved_by, decided_by: who,
    idea_keys: exp.idea_keys, terms: [exp.offer, ...(exp.audiences || [])], campaign_id: exp.draft_id, source_id: exp.id, controlText: exp.control ? `${exp.control.campaign_name || exp.offer} returned ${exp.control.adjusted}× before the test.` : '' });
  const { id, ...value } = next;
  await putSetting(KEY(id), value, who);
  await putSetting(FKEY(id), finding, who);
  await createRow('actions', { campaign_id: exp.draft_id, kind: 'experiment_read', by: who, dry_run: false, detail: `Experiment read: ${verdict.word}. ${verdict.text}` }).catch(() => {});
  return { done: true, verdict, finding };
}

// A launched suggestion, read after its window (only when no experiment covers it: an experiment writes its own finding)
async function suggestionRead(id, st, ctx, today) {
  const rule = (await listRows('rules', { campaign_id: st.draft_id }))[0] || {}, life = await lifeOf(st.draft_id);
  return suggestionVerdict({ launched_day: nyDate(st.launched_at), today, life, realCamp: realOf(ctx.real, st.draft_id), line: Number(rule.raise_threshold) || 1.5, off: Number(rule.off_threshold) || 1.2 });
}
export async function recordSuggestion(id, st, { who, now = new Date(), ctx, save = true }) {
  const today = nyDate(now), verdict = await suggestionRead(id, st, ctx || { real: await readRealState() }, today);
  if (verdict.label === 'too_early') return { done: false, verdict };
  if (!save) return { done: false, verdict, would: true };
  const snap = st.snapshot || {}, finding = makeFinding({ id: `sug:${id}`, kind: 'suggestion', title: String(snap.headline || id).slice(0, 140), why: String(snap.why || '').slice(0, 400), verdict, today, approved_by: st.launched_by, decided_by: who,
    idea_keys: snap.idea_keys || [], terms: [snap.offer || '', ...(snap.candidates || []).map(k => k.name)].filter(Boolean), campaign_id: st.draft_id, source_id: id });
  await putSetting(FKEY(`sug:${id}`), finding, who);
  await createRow('actions', { campaign_id: st.draft_id, kind: 'suggestion_read', by: who, dry_run: false, detail: `Suggestion read: ${verdict.word}. ${verdict.text}` }).catch(() => {});
  return { done: true, verdict, finding };
}
// Launched suggestions that have no finding yet and are not covered by an experiment
const unread = (groups) => Object.entries(groups.states).filter(([id, st]) => st.state === 'launched' && st.launched_at && st.draft_id && !st.experiment_id && !groups.findings.some(f => f.id === `sug:${id}`));

// ---- The person's side
export async function planExperiment(proposalId, who, { now = new Date() } = {}) {
  const { loadInputs } = await import('./adsqueue.js'), { inp } = await loadInputs({ now }), card = buildQueue(inp).cards.find(c => `exp:${c.id}` === proposalId && c.status === 'suggested'), p = proposalFor(card);
  if (!p) throw user('That experiment isn’t on the list any more. Open Experiments again to see what stands now.');
  if (inp.experiments.some(e => isOpen(e) && e.proposal_id === p.id)) throw user('This experiment is already planned.');
  const { buildFromSuggestion } = await import('./adsqueuebuild.js'), built = await buildFromSuggestion(card.id, who);
  const id = `exp_${globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`, planned_at = new Date(now).toISOString();
  // The test gets its own campaign tag. Campaigns of one launch share the launch's tag, and a sale can only be matched to a campaign whose tag is its own: with the shared tag the test would be judged on Meta's number alone, and Meta's number alone can never make a win.
  const c = await getRow('campaigns', built.id), own = `${c.utm?.utm_campaign || 'test'}-t${id.slice(4, 8)}`;
  await updateRow('campaigns', built.id, { utm: { ...(c.utm || {}), utm_campaign: own }, meta_settings: { ...c.meta_settings, notes: [...(c.meta_settings?.notes || []), 'This test has its own campaign tag, so its sales can be matched to it on their own.'] } });
  await putSetting(KEY(id), { proposal_id: p.id, card_id: card.id, kind: p.kind, offer: p.offer, hypothesis: p.hypothesis, lift_pct: p.lift_pct, control: p.control, window_days: p.window_days, min_spend_cents: p.min_spend_cents, min_purchases: p.min_purchases,
    source: p.source, evidence: p.evidence, idea_keys: p.idea_keys, audiences: p.audiences, status: 'planned', planned_at, planned_by: who, draft_id: built.id, read_date: '', started_at: '', approved_by: '' }, who);
  await saveState(card.id, { experiment_id: id }, who);
  await createRow('actions', { campaign_id: built.id, kind: 'experiment_planned', by: who, dry_run: false, detail: `Planned as an experiment: ${p.hypothesis}` }).catch(() => {});
  return { id, draft_id: built.id, notes: built.notes || [] };
}
// The Launch button calls this after a REAL launch (live changes on): the experiment starts now, and the person who pressed Launch is who approved it.
export async function experimentStarted(draftId, who, now = new Date()) {
  const exp = (await readSettingGroups()).experiments.find(e => e.status === 'planned' && e.draft_id === draftId);
  if (!exp) return null;
  const { id, ...value } = exp, started_at = new Date(now).toISOString();
  await putSetting(KEY(id), { ...value, status: 'running', started_at, started_by: who, approved_by: who, read_date: addDays(nyDate(now), exp.window_days) }, who);
  await createRow('actions', { campaign_id: draftId, kind: 'experiment_started', by: who, dry_run: false, detail: `The experiment started. It is read on ${addDays(nyDate(now), exp.window_days)}.` }).catch(() => {});
  return id;
}
export async function cancelExperiment(id, who, now = new Date()) {
  const exp = (await readSettingGroups()).experiments.find(e => e.id === id);
  if (!exp || !isOpen(exp)) throw user('That experiment isn’t open any more.');
  const { id: _, ...value } = exp;
  await putSetting(KEY(id), { ...value, status: 'cancelled', cancelled_at: new Date(now).toISOString(), cancelled_by: who }, who);
  return { ok: true };
}
export async function readNow(kind, id, who, { now = new Date() } = {}) {
  const groups = await readSettingGroups(), ctx = { real: await readRealState() };
  if (kind === 'experiment') {
    const exp = groups.experiments.find(e => e.id === id); if (!exp) throw user('No such experiment.');
    if (exp.status !== 'running') throw user(exp.status === 'planned' ? 'This experiment has not started yet: its draft has not been launched.' : 'This experiment is already finished or cancelled.');
    return concludeExperiment(exp, { who, now, ctx });
  }
  const st = groups.states[id]; if (!st || st.state !== 'launched' || st.experiment_id) throw user('That suggestion can’t be written up.');
  if (groups.findings.some(f => f.id === `sug:${id}`)) throw user('That one is already written up.');
  return recordSuggestion(id, st, { who, now, ctx });
}

// ---- The hourly job's side (read only; nothing here calls Meta). getRun() makes the autonomy run lazily so an hour with nothing due does not read the log at all.
export async function runReads({ now = new Date(), preview = false, getRun, groups, modes }) {
  const out = { experiments: { due: 0, concluded: 0, would: 0 }, suggestions: { due: 0, written: 0, would: 0 } }, today = nyDate(now);
  const exps = groups.experiments.filter(e => e.status === 'running' && e.read_date && today >= e.read_date), sugs = unread(groups).filter(([, st]) => today >= addDays(nyDate(st.launched_at), 14));
  if (!exps.length && !sugs.length) return out;
  const ctx = { real: await readRealState() };
  // work(save) reads (and, when save is true, writes the verdict and the finding). Only a verdict that is not "too early" is a decision worth writing down.
  const handle = async (step, bucket, field, subject, basis, work) => {
    const mode = modes[step]; if (mode === 'off') return;
    const doIt = mode === 'on' && !preview, r = await work(doIt);
    if (r.verdict.label === 'too_early') return;
    out[bucket].due++;
    const A = await getRun(), reason = `${subject.name}: ${r.verdict.word}. ${r.verdict.text}`;
    if (doIt) { if (r.done) { A.record({ step, kind: 'read', subject, reason, basis, outcome: 'applied' }); out[bucket][field]++; } return; }
    if (!preview && A.seen(step, subject.id, 7)) return;   // the same would-have was written down this week already
    if (!A.record({ step, kind: 'read', subject, reason, basis, outcome: 'would' }).dup) out[bucket].would++;
  };
  for (const exp of exps) await handle('experiment_reading', 'experiments', 'concluded', { type: 'experiment', id: exp.id, name: exp.offer, campaign_id: exp.draft_id }, { due: exp.read_date }, save => concludeExperiment(exp, { who: 'Ops (automatic)', now, ctx, save }));
  for (const [id, st] of sugs) await handle('suggestion_reading', 'suggestions', 'written', { type: 'suggestion', id, name: st.snapshot?.headline || id, campaign_id: st.draft_id }, { due: addDays(nyDate(st.launched_at), 14) }, save => recordSuggestion(id, st, { who: 'Ops (automatic)', now, ctx, save }));
  return out;
}

// ---- What the page shows
const dayOf = iso => (iso ? nyDate(iso) : '');
export async function experimentsView({ now = new Date() } = {}) {
  let loaded;
  try { loaded = await (await import('./adsqueue.js')).loadInputs({ now }); } catch (e) { return { ok: false, db: false, reason: dbReason(e), proposals: [], findings: [] }; }
  const { inp, notes } = loaded, q = buildQueue(inp), today = inp.today, exps = inp.experiments, findings = [...inp.records].sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.id).localeCompare(String(a.id)));
  const a = await readAutonomy(), modes = Object.fromEntries(['experiment_reading', 'suggestion_reading', 'auto_relaunch'].map(s => [s, { state: a.steps[s].state, acting: modeOf(a, s), title: STEPS[s].title }]));
  const ctx = { real: inp.real }, byDraft = id => inp.campaigns.find(c => c.id === id);
  const proposals = q.cards.map(proposalFor).filter(Boolean).filter(p => !exps.some(e => isOpen(e) && e.proposal_id === p.id));
  const show = async e => {
    const draft = byDraft(e.draft_id), base = { id: e.id, offer: e.offer, hypothesis: e.hypothesis, kind: e.kind, status: e.status, source_word: ({ learned: 'What we’ve learned', research: 'Outside research', suggestions: 'Our own results' })[e.source] || '', evidence: e.evidence || [], draft_id: e.draft_id, planned_by: e.planned_by, approved_by: e.approved_by || '', read_date: e.read_date, started: dayOf(e.started_at) };
    if (e.status === 'planned') return { ...base, draft_status: draft?.status || 'gone', gone: !draft };
    if (e.status === 'running') { const v = await verdictFor(e, ctx, today); return { ...base, due: today >= e.read_date, now: v.text, preview: v.label, preview_word: v.word, would_be: v.label !== 'too_early' ? v.word : '' }; }
    return { ...base, verdict: e.verdict?.label, verdict_word: e.verdict?.word, verdict_text: e.verdict?.text, concluded_by: e.concluded_by, concluded_on: dayOf(e.concluded_at) };
  };
  const all = []; for (const e of exps.filter(x => ['planned', 'running'].includes(x.status))) all.push(await show(e));
  const done = []; for (const e of exps.filter(x => x.status === 'concluded').sort((x, y) => String(y.concluded_at).localeCompare(String(x.concluded_at))).slice(0, 20)) done.push(await show(e));
  const reads = [];
  for (const [id, st] of unread({ states: inp.states, findings })) {
    const due = addDays(nyDate(st.launched_at), 14), ready = today >= due, v = ready ? await suggestionRead(id, st, ctx, today) : null;
    reads.push({ id, headline: st.snapshot?.headline || id, draft_id: st.draft_id, launched_by: st.launched_by, launched: dayOf(st.launched_at), due, ready: ready && v.label !== 'too_early', note: ready ? v.text : `It is read on ${due}.`, would_be: v && v.label !== 'too_early' ? v.word : '' });
  }
  return { ok: true, db: true, today, notes, modes, proposals, planned: all.filter(e => e.status === 'planned'), running: all.filter(e => e.status === 'running'), concluded: done, reads, findings, held: q.held || [], suppress_days: SUPPRESS_DAYS, words: VERDICT_WORD,
    empty: 'Nothing to propose right now: an experiment is proposed from a running campaign that is doing well (on real sales) and has audiences in the Audience library it has not tried yet, or from one on Advantage+ that fresh words could be tested against.' };
}
// For the outside research: our own findings as plain labelled numbers (a loader the research layer calls; never a person, never ad words)
export async function findingsForResearch(today) {
  if (!(await adsTablesExist())) return [];
  const { researchItems } = await import('./adsexperimentmath.js');
  return researchItems((await readSettingGroups()).findings, today);
}
export async function lossesForResearch() { return (await adsTablesExist()) ? (await readSettingGroups()).findings.filter(f => f.verdict === 'loss') : []; }
