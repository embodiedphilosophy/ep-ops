// Ads › Autonomy: THE MAKE COMPARISON. Make's Ad Agent is still the one acting on the account (mode AUTO). Before it is switched off, this puts what it DID next to what Ops WOULD have done, day by
// day and ad set by ad set, so the hand-over rests on evidence. It only reads, and it never says which of the two is "right".
//
// What Make's sheet looks like (the EP Revenue & Metrics System sheet, read by header NAME, so a moved column does not break it):
//   "Agent Log"  one row per thing the agent did (not per thing it considered): Log ID, Timestamp (New York time, "2026-11-29 6:30"), Ad Set ID (Meta's own id), Ad Set, Campaign, Action (PAUSE or SCALE),
//                Status Before / After, Budget Before / After (cents), Reason ("Auto: ROAS 2.04x on $180 spend, 61 sales, ..." for the daily run, "Manual (Jake): ..." for a person's own change), Reversed,
//                Reversed At, and a last column the daily digest reads (not used here). The daily run is at about 6:30.
//   "Ad Agent"   its settings: pause below ROAS (1.5), scale at ROAS (2.0), the minimum spend before judging ($40), the no-sale cutoff ($75), the least purchases before scaling (3), days between raises (2),
//                exempt-from-pause numbers, and the Mode (AUTO or RECOMMEND ONLY).
// Ops' side: the autonomy log (every would-have and real decision, with the numbers, lib/ops/adsautonomy.js) plus the days the morning job really ran (adoption state). A day counts only when Ops ran
// that morning with the step not Off, and only for ad sets that are under Ops' rules (built in Ops, or adopted before that day); the rest is shown as "not compared".
import { readRange } from '../google.js';
import { adsTablesExist, listRows } from './adsstore.js';
import { readSettingValue } from './alerts.js';
import { readAdoption, readAdoptState } from './adsadoptstore.js';
import { LOG_KEY } from './adsautonomy.js';
import { nyDate, addDays } from './adssync.js';
import { RULE_DEFAULTS } from './adsplan.js';

export const METRICS_SHEET = () => process.env.METRICS_SHEET_ID || '1gK_02Szjd76AYEUCNcUHAXZtJZh5PYIwSpzrek4OSYs';
export const WINDOW_DAYS = 14;
export const KINDS = ['agree', 'ops_only', 'make_only', 'different'];
export const KIND_WORD = { agree: 'Agree', ops_only: 'Ops only', make_only: 'Make only', different: 'Different action' };
const STEP_FOR = { pause: 'pause_non_converters', raise: 'scale_winners' };
const x2 = v => `${+Number(v).toFixed(2)}×`, usd = c => `$${((c || 0) / 100).toLocaleString('en-US', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
const head = h => String(h ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// ---- Make's side
// Header aliases (first match wins), by the words of the header, never by position
const COLS = { id: ['ad set id'], name: ['ad set'], campaign: ['campaign'], action: ['action'], at: ['timestamp', 'time', 'date'], before: ['budget before cents', 'budget before'], after: ['budget after cents', 'budget after'], reason: ['reason'], reversed: ['reversed'] };
export function parseLog(values) {
  const hr = values.slice(0, 8).findIndex(r => r.some(c => head(c) === 'ad set id'));
  if (hr < 0) return { ok: false, note: 'Ops couldn’t find the Ad Set ID column in Make’s Agent Log, so it can’t be compared.', rows: [] };
  const hdr = values[hr].map(head), at = k => { for (const a of COLS[k]) { const i = hdr.indexOf(a); if (i >= 0) return i; } return -1; }, ix = Object.fromEntries(Object.keys(COLS).map(k => [k, at(k)]));
  if (ix.action < 0 || ix.at < 0) return { ok: false, note: 'Make’s Agent Log has no Action or Timestamp column Ops can read, so it can’t be compared.', rows: [] };
  const rows = [];
  for (const r of values.slice(hr + 1)) {
    const g = k => (ix[k] >= 0 ? String(r[ix[k]] ?? '').trim() : ''), id = g('id'), ts = g('at');
    if (!id || !ts) continue;
    const m = /^(\d{4}-\d{2}-\d{2})/.exec(ts), d = m ? m[1] : (() => { const t = Date.parse(ts); return Number.isNaN(t) ? '' : nyDate(new Date(t)); })();
    if (!d) continue;
    const act = g('action'), kind = /pause/i.test(act) ? 'pause' : /scale|raise|increase/i.test(act) ? 'raise' : 'other', reason = g('reason'), roas = /ROAS\s+([\d.]+)\s*x/i.exec(reason), spend = /\$\s*([\d,.]+)\s+spend/i.exec(reason);
    rows.push({ day: d, id, name: g('name'), campaign: g('campaign'), kind, action: act, by: /^manual/i.test(reason) ? 'person' : 'agent', roas: roas ? Number(roas[1]) : null, spend: spend ? Number(spend[1].replace(/,/g, '')) : null, reason,
      from: Number(g('before')) || null, to: Number(g('after')) || null, reversed: !!g('reversed') });
  }
  return { ok: true, note: '', rows };
}
// Make's settings, found by label (the start of it), with the values the sheet had when this was written as the fallback
const SETTING = { pause_below: ['pause below roas', 1.5], scale_at: ['scale at roas', 2], min_spend: ['min spend before judging', 40], no_sale: ['no sale cutoff spend', 75], min_purchases: ['min purchases before scaling', 3], days_between: ['days between budget raises', 2], mode: ['mode', ''] };
export function parseSettings(values) {
  const out = Object.fromEntries(Object.entries(SETTING).map(([k, [, d]]) => [k, d])), found = {};
  for (const r of values) for (const [a, b] of [[0, 1], [5, 6]]) {
    const label = head(r[a]), v = String(r[b] ?? '').trim();
    if (!label || !v) continue;
    for (const [k, [want]] of Object.entries(SETTING)) if (!found[k] && (k === 'mode' ? /^mode\b/.test(label) : label.startsWith(want))) { found[k] = true; out[k] = k === 'mode' ? v.toUpperCase() : Number(v.replace(/[$,x%]/g, '')) || out[k]; }
  }
  return { ...out, read: Object.keys(found).length > 0 };
}
export const modeNote = mode => (mode === 'AUTO' ? 'Make’s Ad Agent is on AUTO: Ops will not act. To hand over: set Make’s mode to RECOMMEND ONLY, then choose Ops in Settings › Morning rules.'
  : /^RECOMMEND/.test(mode || '') ? 'Make’s Ad Agent is on RECOMMEND ONLY: it only suggests, so Ops may act once a step is On. Make’s log below then shows what it suggested, not what it did.'
  : mode === 'OFF' ? 'Make’s Ad Agent is OFF: only Ops decides.' : 'Ops can’t read Make’s mode, so it will not act. Check the Mode cell on the Ad Agent tab.');

// ---- The comparison (pure). make: parseLog rows; ops: { entries (autonomy log), runs ({ day: { modes } }), covered (Map adset meta id → { from: 'YYYY-MM-DD', rule }) }; settings: parseSettings.
export function compare({ make, ops, settings, today, days = WINDOW_DAYS }) {
  const first = addDays(today, -(days - 1)), inWin = d => d >= first && d <= today;
  const counts = { agree: 0, ops_only: 0, make_only: 0, different: 0 }, diffs = [], notCompared = { manual: 0, other: 0, not_under_ops: 0, ops_did_not_run: 0, step_off: 0 };
  const key = (d, id) => `${d}|${id}`, opsBy = new Map(), makeBy = new Map();
  for (const e of ops.entries) {
    const id = e.subject?.meta_id; if (!id || e.subject.type === 'ad' || !['would', 'applied', 'held'].includes(e.outcome)) continue;
    const d = nyDate(e.at); if (!inWin(d)) continue;
    const k = key(d, id); if (!opsBy.has(k)) opsBy.set(k, { ...e, day: d });
  }
  for (const m of make) {
    if (!inWin(m.day)) continue;
    if (m.by === 'person') { notCompared.manual++; continue; }
    if (m.kind === 'other') { notCompared.other++; continue; }
    const k = key(m.day, m.id); if (!makeBy.has(k)) makeBy.set(k, m);
  }
  const ran = d => ops.runs[d], cov = (id, d) => { const c = ops.covered.get(id); return c && c.from <= d ? c : null; };
  const rule = id => ops.covered.get(id)?.rule || {};
  for (const k of new Set([...makeBy.keys(), ...opsBy.keys()])) {
    const m = makeBy.get(k), o = opsBy.get(k), [d, id] = k.split('|'), c = cov(id, d);
    if (!c) { if (m) notCompared.not_under_ops++; continue; }   // not under Ops' rules that day: nothing to compare against (an Ops entry always has a covered ad set)
    if (!ran(d)) { notCompared.ops_did_not_run++; continue; }
    const kind = m?.kind || o?.kind;
    if (m && !o && ran(d).modes?.[STEP_FOR[m.kind]] === 'off') { notCompared.step_off++; continue; }
    const outcome = m && o ? (m.kind === o.kind ? 'agree' : 'different') : m ? 'make_only' : 'ops_only';
    counts[outcome]++;
    const r = rule(id), opsOff = Number(r.off_threshold) || RULE_DEFAULTS.Purchase.off_threshold, opsRaise = Number(r.raise_threshold) || RULE_DEFAULTS.Purchase.raise_threshold, ob = o?.basis || {}, ov = ob.value;
    const opsNum = o ? `${o.outcome === 'held' ? 'Ops wanted to ' : o.outcome === 'applied' ? 'Ops did ' : 'Ops would have '}${o.kind === 'pause' ? 'paused it' : 'raised it'}${Number.isFinite(ov) ? ` (return ${x2(ov)}${ob.spend_cents ? ` on ${usd(ob.spend_cents)}` : ''})` : ''}` : '';
    const makeNum = m ? `Make ${m.kind === 'pause' ? 'paused it' : 'raised it'}${m.roas != null ? ` (return ${x2(m.roas)}${m.spend != null ? ` on $${m.spend}` : ''})` : ''}` : '';
    let why = '';
    if (outcome === 'agree') why = 'Both would act the same way.';
    else if (outcome === 'make_only' && m.kind === 'pause') why = m.roas != null && m.roas >= opsOff && m.roas < settings.pause_below
      ? `The lines differ: Make pauses below ${x2(settings.pause_below)}, Ops below ${x2(opsOff)}. At ${x2(m.roas)} only Make acts.`
      : `Both lines say pause${m.roas != null ? ` (${x2(m.roas)})` : ''}, but Ops did not: it waits for its own minimum spend, leaves an ad set alone for three days after a person turns it back on, and judges on its own three full days (and real sales where the campaign is tagged).`;
    else if (outcome === 'make_only') why = m.roas != null && m.roas >= settings.scale_at
      ? `Both lines are met (Make scales at ${x2(settings.scale_at)}, Ops at ${x2(opsRaise)}), but Ops did not raise: it holds a raise on Meta’s number alone (no matched real sales), within ${r.raise_every_hours || 48} hours of its last raise, or when the budget is shared or lifetime.`
      : `Make scaled it; Ops had no raise for it that day (its line is ${x2(opsRaise)}, judged on its own three full days).`;
    else if (outcome === 'ops_only' && o.kind === 'raise') why = Number.isFinite(ov) && ov < settings.scale_at
      ? `The lines differ: Ops raises from ${x2(opsRaise)}, Make waits for ${x2(settings.scale_at)}. At ${x2(ov)} only Ops acts.`
      : `Both lines are met, but Make did not scale it: it also wants ${settings.min_purchases} purchases and ${settings.days_between} days between raises.`;
    else if (outcome === 'ops_only') why = `Both lines say pause (Ops below ${x2(opsOff)}, Make below ${x2(settings.pause_below)}), but Make did not: it waits for $${settings.min_spend} spent, and has its own no-sale rule ($${settings.no_sale}) and exemptions.`;
    else why = `Make ${m.kind === 'pause' ? 'paused' : 'raised'} it; Ops ${o.kind === 'pause' ? 'would have paused' : 'would have raised'} it. The two sets of rules read the same numbers differently (Make: pause below ${x2(settings.pause_below)}, scale at ${x2(settings.scale_at)}; Ops: pause below ${x2(opsOff)}, raise at ${x2(opsRaise)}).`;
    if (outcome !== 'agree') diffs.push({ day: d, kind: outcome, adset_id: id, adset: m?.name || o?.subject?.name || '', campaign: m?.campaign || o?.subject?.campaign_name || '', make: m ? { action: m.kind, text: makeNum } : null, ops: o ? { action: o.kind, outcome: o.outcome, text: opsNum } : null, why, step: STEP_FOR[kind] });
  }
  diffs.sort((a, b) => b.day.localeCompare(a.day) || a.adset.localeCompare(b.adset));
  const total = KINDS.reduce((n, k) => n + counts[k], 0);
  return { window: { from: first, to: today, days }, counts, total, rate: total ? Math.round((counts.agree / total) * 100) : null, differences: diffs.slice(0, 60), not_compared: notCompared };
}

// ---- The loader: two cached sheet reads and what Ops saved. Never throws; a log that can't be read is said plainly and the rest is still shown.
export async function makeComparison({ now = new Date(), fresh = false } = {}) {
  const today = nyDate(now), out = { as_of: new Date(now).toISOString(), mode: 'UNKNOWN', note: modeNote(''), settings: null, log: { ok: false, note: '' }, result: null };
  let settings = parseSettings([]);
  try { settings = parseSettings(await readRange(METRICS_SHEET(), "'Ad Agent'!A1:G40", { fresh })); out.mode = settings.mode || 'UNKNOWN'; out.settings = settings.read ? { pause_below: settings.pause_below, scale_at: settings.scale_at, min_spend: settings.min_spend, no_sale: settings.no_sale, min_purchases: settings.min_purchases, days_between: settings.days_between } : null; }
  catch { /* the mode stays UNKNOWN and the note says so */ }
  out.note = modeNote(out.mode);
  let parsed;
  try { parsed = parseLog(await readRange(METRICS_SHEET(), "'Agent Log'!A1:N2000", { fresh })); } catch { parsed = { ok: false, note: 'Ops couldn’t read the Agent Log tab of the Revenue & Metrics sheet just now (the sheet didn’t answer). The rest of this page is unaffected; try again in a few minutes.', rows: [] }; }
  out.log = { ok: parsed.ok, note: parsed.note, rows: parsed.rows.length };
  if (!parsed.ok) return out;
  const [entries, state, adoption, made] = await Promise.all([readSettingValue(LOG_KEY, null).then(l => (Array.isArray(l?.entries) ? l.entries : [])), readAdoptState(), readAdoption(), (async () => ((await adsTablesExist()) ? { sets: await listRows('adsets', {}, { limit: 2000 }), rules: await listRows('rules', {}, { limit: 2000 }) } : { sets: [], rules: [] }))()]);
  const covered = new Map(), ruleOf = new Map(made.rules.map(r => [r.campaign_id, r]));
  for (const s of made.sets) if (s.meta_adset_id) covered.set(s.meta_adset_id, { from: '0000-00-00', rule: ruleOf.get(s.campaign_id) || {} });
  for (const rec of Object.values(adoption.campaigns)) {
    if (rec.mode !== 'recommend' && rec.mode !== 'on') continue;
    const from = nyDate(rec.history?.at(-1)?.at || rec.at);   // the day it was first adopted: earlier days had no Ops decisions to compare
    for (const s of state.campaigns[rec.id]?.sets || []) covered.set(s.id, { from, rule: rec.rule });
    covered.set(rec.id, { from, rule: rec.rule });
  }
  out.result = compare({ make: parsed.rows, ops: { entries, runs: state.runs, covered }, settings, today });
  return out;
}
