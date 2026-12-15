// Ads › Experiments and Findings (the pure rules, Autonomy Build 3). No database, no Meta, no model: the tests load this file on its own.
//
// AN EXPERIMENT is a hypothesis with a read date. "The untried audiences will return at least 20% more than <offer> does now, judged on real sales where they can be matched, once the test has spent
// $100 and made 5 purchases; read on <date>." It is proposed by the system from evidence it already holds (the Suggestions queue's "widen with untried audiences", What we've learned, the outside
// research), is STARTED only by a person (the draft is built by one press and launched by another, through the existing Launch button), and is READ by code when it is due.
//
// THE VERDICT (experimentVerdict), worked out only from the numbers:
//   too early      before the read date; or after it while the test has not yet spent the minimum or made the minimum purchases (it waits GRACE_DAYS more days)
//   win            the test's adjusted return is at or above the original's adjusted return before the test, raised by the hypothesis' percentage, AND real sales could be matched to the test (Meta's number
//                  alone is never enough to call a win, the same rule as Room to widen; on Meta's number alone a result can still be a loss or "could not tell")
//   loss           the test's adjusted return is below the original's
//   inconclusive   in between (better than the original, but not by the amount the hypothesis named), or the minimums were never reached, or there is nothing to compare with
// "Adjusted return" is Meta's number lowered to what real sales (Kit and Circle) back up where the campaign's sales can be matched; otherwise Meta's number alone, and every line says which.
//
// A FINDING is the permanent record of a concluded experiment, and of a launched suggestion read after its window: what was tried, why, the numbers, the verdict, the date, who approved it
// (the person who pressed Launch). A WIN is an evidence line for the same idea next time (it raises confidence); a LOSS keeps the same idea out of the Suggestions list for SUPPRESS_DAYS days.
import { topicKey, MIN_SPEND_CENTS, MIN_PURCHASES } from './insightsverify.js';
import { addDays } from './adssync.js';

export const LIFT_PCT = 20, WINDOW_DAYS = 14, GRACE_DAYS = 14, SUPPRESS_DAYS = 90, SUGGESTION_WINDOW_DAYS = 14, SUGGESTION_GRACE_DAYS = 14;
export const MIN_TEST_SPEND_CENTS = MIN_SPEND_CENTS * 2, MIN_TEST_PURCHASES = MIN_PURCHASES;
export const VERDICT_WORD = { win: 'It worked', loss: 'It did not work', inconclusive: 'Could not tell', too_early: 'Too early to say' };
export const SOURCE_WORD = { learned: 'What we’ve learned', research: 'Outside research', suggestions: 'Our own results' };
const x2 = v => `${+Number(v).toFixed(2)}×`;
const usd = c => `$${((c || 0) / 100).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
const dayText = d => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');

// What a campaign returned over the time asked about: Meta's number, lowered to what real sales back up where they can be matched (the same rule as Room to widen and the Suggestions cards).
// life: { spend_cents, revenue_cents, purchases }; realCamp: the safety net's saved per-campaign reading ({ attributable, meta_roas, real_roas }) or undefined.
export function adjustedLife(life, realCamp) {
  if (!life || life.spend_cents <= 0) return null;
  const meta = Math.round((life.revenue_cents / life.spend_cents) * 100) / 100, real = realCamp?.attributable && realCamp.meta_roas > 0;
  const adjusted = real ? Math.round(meta * Math.min(1, (realCamp.real_roas || 0) / realCamp.meta_roas) * 100) / 100 : meta;
  return { meta, adjusted, basis: real ? 'real' : 'meta', spend_cents: life.spend_cents, purchases: life.purchases };
}
const basisWord = b => (b === 'real' ? 'real sales counted' : 'Meta’s number only');

// ---- Idea keys: what a finding is about, so the same idea can be recognised later
export const ideaKey = {
  aud: (offer, audienceId) => `aud|${topicKey(offer)}|${audienceId}`,   // an audience tried with an offer
  fresh: offer => `fresh|${topicKey(offer)}`,                              // fresh words for an offer that runs on Advantage+
  relaunch: offer => `relaunch|${topicKey(offer)}`,                        // running a finished campaign again
  fresh_launch: name => `new|${topicKey(name)}`,                           // a new campaign for a launch
};

// ---- Proposals: an experiment worth running, made from a Suggestions "widen" card (never from anything else, so it can always be built and launched by the existing buttons)
export function proposalFor(card) {
  if (!card || card.kind !== 'widen' || card.status !== 'suggested' || !card.control || !(card.control.adjusted > 0)) return null;
  const c = card.control, audience = card.contains?.structure !== 'advantage', offer = card.contains?.offer || '', names = (card.candidates || []).map(k => k.name), thr = Math.round(c.adjusted * (1 + LIFT_PCT / 100) * 100) / 100;
  const list = names.length > 2 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more` : names.join(' and ');
  const hypothesis = audience
    ? `The untried audiences (${list}) will return at least ${LIFT_PCT}% more than ${offer} does now (${x2(c.adjusted)}, so ${x2(thr)} or better), judged on real sales where they can be matched.`
    : `A fresh draft of ${offer} (new words, the pictures that worked) will return at least ${LIFT_PCT}% more than the campaign does now (${x2(c.adjusted)}, so ${x2(thr)} or better), judged on real sales where they can be matched.`;
  const source = card.lines.some(l => l.key === 'history') ? 'learned' : card.lines.some(l => l.key === 'outside') ? 'research' : 'suggestions';
  return { id: `exp:${card.id}`, card_id: card.id, kind: audience ? 'audience' : 'fresh_copy', offer, hypothesis, lift_pct: LIFT_PCT, control: c, threshold: thr, window_days: WINDOW_DAYS, min_spend_cents: MIN_TEST_SPEND_CENTS, min_purchases: MIN_TEST_PURCHASES,
    source, source_word: SOURCE_WORD[source], evidence: card.lines.filter(l => l.counts).map(l => ({ text: l.text, href: l.href, label: l.label })), idea_keys: card.idea_keys || [], audiences: names, confidence: card.confidence,
    plan_text: audience ? 'Builds an unsent targeting-test draft with these audiences. The test starts only when a person reads it and presses Launch.' : 'Builds an unsent draft with fresh words and the pictures that worked. The test starts only when a person reads it and presses Launch.',
    read_text: `Ops reads it ${WINDOW_DAYS} days after it starts, once it has spent ${usd(MIN_TEST_SPEND_CENTS)} and made ${MIN_TEST_PURCHASES} purchases (it waits up to ${GRACE_DAYS} more days for that).` };
}

// ---- The verdict of an experiment. life/realCamp: the test campaign's results since it started. today: 'YYYY-MM-DD'.
export function experimentVerdict(exp, life, realCamp, today) {
  const t = adjustedLife(life, realCamp), c = exp.control || {}, thr = c.adjusted > 0 ? Math.round(c.adjusted * (1 + exp.lift_pct / 100) * 100) / 100 : null;
  const out = (label, text, extra = {}) => ({ label, word: VERDICT_WORD[label], text, basis: t?.basis || '', control: c.adjusted ?? null, threshold: thr, test: t ? { adjusted: t.adjusted, meta: t.meta, spend_cents: t.spend_cents, purchases: t.purchases } : null, ...extra });
  const spent = t ? `${usd(t.spend_cents)} spent and ${plural(t.purchases, 'purchase', 'purchases')}` : 'nothing spent yet';
  if (today < exp.read_date) return out('too_early', `It is read on ${dayText(exp.read_date)}. So far: ${spent}.`, { waiting: true });
  const enough = t && t.spend_cents >= exp.min_spend_cents && t.purchases >= exp.min_purchases;
  if (!enough) {
    const until = addDays(exp.read_date, GRACE_DAYS);
    if (today <= until) return out('too_early', `The read date has come, but the test has only ${spent} (it needs ${usd(exp.min_spend_cents)} and ${plural(exp.min_purchases, 'purchase', 'purchases')}). Ops looks again until ${dayText(until)}.`, { waiting: true });
    return out('inconclusive', `The test never reached ${usd(exp.min_spend_cents)} spent and ${plural(exp.min_purchases, 'purchase', 'purchases')} (it had ${spent}), so there is not enough to say.`);
  }
  if (!(thr > 0)) return out('inconclusive', 'The original campaign had no usable return to compare with, so there is nothing to measure the test against.');
  const was = `${x2(c.adjusted)} for the original before the test`, got = `The test returned ${x2(t.adjusted)} (${basisWord(t.basis)}) on ${usd(t.spend_cents)} and ${plural(t.purchases, 'purchase', 'purchases')}, against ${was}.`;
  if (t.adjusted >= thr - 1e-9) return t.basis === 'real' ? out('win', `${got} That is ${Math.round((t.adjusted / c.adjusted - 1) * 100)}% more; the hypothesis was at least ${exp.lift_pct}%.`)
    : out('inconclusive', `${got} That would be a win, but this campaign’s real sales could not be matched to it, and Meta’s number alone is never enough to call something a win, so it is left as “could not tell”.`);
  if (t.adjusted < c.adjusted) return out('loss', `${got} It did worse than the original.`);
  return out('inconclusive', `${got} It did not do worse than the original, but it fell short of the ${exp.lift_pct}% more the hypothesis named (${x2(thr)}), so it cannot be called a win.`);
}

// ---- The verdict of a launched suggestion read after its window. line: the campaign's raise line; off: its turn-off line.
export function suggestionVerdict({ launched_day, today, life, realCamp, line, off }) {
  const t = adjustedLife(life, realCamp), due = addDays(launched_day, SUGGESTION_WINDOW_DAYS), giveUp = addDays(due, SUGGESTION_GRACE_DAYS);
  const out = (label, text) => ({ label, word: VERDICT_WORD[label], text, basis: t?.basis || '', test: t ? { adjusted: t.adjusted, meta: t.meta, spend_cents: t.spend_cents, purchases: t.purchases } : null, line, off, due });
  if (today < due) return out('too_early', `It is read on ${dayText(due)}.`);
  const enough = t && t.spend_cents >= MIN_SPEND_CENTS && t.purchases >= MIN_PURCHASES, spent = t ? `${usd(t.spend_cents)} spent and ${plural(t.purchases, 'purchase', 'purchases')}` : 'nothing spent';
  if (!enough) return today <= giveUp ? out('too_early', `It has only ${spent} so far (it needs ${usd(MIN_SPEND_CENTS)} and ${plural(MIN_PURCHASES, 'purchase', 'purchases')}). Ops looks again until ${dayText(giveUp)}.`) : out('inconclusive', `It never reached ${usd(MIN_SPEND_CENTS)} spent and ${plural(MIN_PURCHASES, 'purchase', 'purchases')} (it had ${spent}), so there is not enough to say.`);
  const got = `It returned ${x2(t.adjusted)} (${basisWord(t.basis)}) on ${usd(t.spend_cents)} and ${plural(t.purchases, 'purchase', 'purchases')}; its raise line was ${x2(line)} and its turn-off line ${x2(off)}.`;
  if (t.adjusted >= line) return t.basis === 'real' ? out('win', `${got} It beat its raise line.`) : out('inconclusive', `${got} It beat its raise line on Meta’s number, but its real sales could not be matched to it, and Meta’s number alone is never enough to call something a win, so it is left as “could not tell”.`);
  if (t.adjusted < off) return out('loss', `${got} It fell below its turn-off line.`);
  return out('inconclusive', `${got} It was between the two lines, so it is neither a clear win nor a clear loss.`);
}

// ---- A finding: the permanent record. All the words are written by code from the numbers.
export function makeFinding({ id, kind, title, why, verdict, today, approved_by, decided_by, idea_keys = [], terms = [], campaign_id = '', source_id = '', controlText = '' }) {
  const numbers = [];
  if (verdict.test) numbers.push({ label: `${kind === 'experiment' ? 'The test' : 'The campaign'}’s return (${basisWord(verdict.basis)})`, value: verdict.test.adjusted, unit: 'ratio' }, { label: 'Spent', value: Math.round(verdict.test.spend_cents / 100), unit: 'usd' }, { label: 'Purchases', value: verdict.test.purchases, unit: 'count' });
  if (verdict.control != null) numbers.push({ label: 'The original’s return before the test', value: verdict.control, unit: 'ratio' });
  return { id, kind, title, why, verdict: verdict.label, verdict_word: verdict.word, text: verdict.text, numbers, basis: verdict.basis, date: today, approved_by: approved_by || '', decided_by: decided_by || '', idea_keys, terms, campaign_id, source_id, control_text: controlText };
}

// ---- Using findings
// idea keys held back by a loss in the last SUPPRESS_DAYS days → Map(key → { until, finding })
export function suppressedKeys(records, today) {
  const m = new Map();
  for (const f of records || []) {
    if (f.verdict !== 'loss' || !f.date) continue;
    const until = addDays(f.date, SUPPRESS_DAYS); if (today > until) continue;
    for (const k of f.idea_keys || []) if (!m.has(k) || m.get(k).until < until) m.set(k, { until, finding: f });
  }
  return m;
}
// The newest confirmed win about any of these ideas, as an evidence line for a card (it counts toward confidence)
export function findingLine(records, keys, today) {
  const mine = new Set(keys || []), f = (records || []).filter(r => r.verdict === 'win' && (r.idea_keys || []).some(k => mine.has(k)) && today <= addDays(r.date, 365)).sort((a, b) => String(b.date).localeCompare(String(a.date)))[0];
  if (!f) return null;
  return { key: 'tested', counts: true, text: `We tested this ourselves on ${dayText(f.date)} and it worked: ${f.text}`, href: '/ops/campaigns?view=next&part=experiments', label: 'Findings', numbers: (f.numbers || []).filter(n => Number.isFinite(n.value)).slice(0, 4) };
}
export const heldNote = (f, until) => `A test on ${dayText(f.date)} did not work (${f.title}), so this idea is held back until ${dayText(until)}.`;
// For the outside research: our own findings as plain labelled numbers (never a person's name)
export function researchItems(records, today) {
  return (records || []).filter(f => f.verdict === 'win' || f.verdict === 'loss').filter(f => today <= addDays(f.date, 365)).slice(0, 4).map(f => {
    const n = (f.numbers || []).find(x => x.unit === 'ratio' && /return/i.test(x.label));
    return n ? { label: `Our own test “${f.title}”: return (${f.verdict === 'win' ? 'it worked' : 'it did not work'})`, value: n.value, unit: 'ratio' } : null;
  }).filter(Boolean);
}
// Would an outside suggestion repeat an idea that lost in the last 90 days? It must name the offer (the finding's first term) and one of the audiences the finding was about.
export function repeatsLoss(text, records, today) {
  const t = String(text || '').toLowerCase();
  return (records || []).some(f => f.verdict === 'loss' && today <= addDays(f.date, SUPPRESS_DAYS) && (f.terms || []).length >= 2 && t.includes(String(f.terms[0]).toLowerCase()) && f.terms.slice(1).some(w => t.includes(String(w).toLowerCase())));
}
