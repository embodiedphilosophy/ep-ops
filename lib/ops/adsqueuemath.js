// Ads › Suggestions (the pure rules): the queue of things worth trying next. THREE kinds, found and ranked IN CODE from what Ops already knows (nothing is invented, no model decides anything):
//   widen     a running offer that is working, tried with audiences from the library it has not met yet (lib/ops/forecastwiden.js, the same rules as "Room to widen")
//   new       a launch with its ad dates ahead and no ad campaign yet (the launch playbook's starting budget, goal Purchase, a 5 x 5 targeting test)
//   relaunch  a finished campaign that did well and was not relaunched yet (lib/ops/adsrelaunch.js)
// Every card carries its evidence as separate lines, each with its numbers and a link to the page they come from; the CONFIDENCE is the number of those lines that agree (never a model's say).
// The queue never launches anything and never writes to Meta. A suggestion has a state (suggested, draft built, launched, dismissed) kept in ads_settings, one small row each.
import { MIN_SPEND_CENTS, MIN_PURCHASES, MIN_QUIZ, topicKey, sameTopic, words, STOP } from './insightsverify.js';
import { opportunities, WINDOW } from './forecastwiden.js';
import { adDates, startingBudget, newerLaunch } from './adsplan.js';
import { addDays } from './adssync.js';
import { adjustedLife, ideaKey, suppressedKeys, findingLine, heldNote } from './adsexperimentmath.js';

export const SNOOZE_DAYS = 30;          // a dismissed suggestion stays hidden this long, then comes back ranked below the rest
export const LAUNCH_AHEAD_DAYS = 90;    // a launch is suggested when its ads start within this many days
export const REPEAT_GOOD = 20;          // percent of a first product's customers who bought again within 90 days before that line counts as agreeing
export const MIN_GROUP = 5;             // a group of fewer than five people (customers, quiz results) is never used
export const NOT_PROOF = 'Suggestion, not proof';
export const KIND_LABEL = { widen: 'Widen a campaign', new: 'New campaign', relaunch: 'Relaunch' };
export const CHIP = { 'well supported': 'Well supported', 'some support': 'Some support', early: 'Early' };
const CONF_RANK = { early: 0, 'some support': 1, 'well supported': 2 };
const TIER_BEHIND = { widen: 0, relaunch: 1, new: 2 };   // when the month is behind the floor: proven winners widened first, then repeating a winner, then something new
const STANDING = { Proven: 3, Promising: 2, 'Not tested': 1 };
export const DISMISS_REASONS = [['too_similar', 'Too similar to something we have'], ['not_now', 'Not now'], ['wrong_audience', 'Wrong audience'], ['other', 'Other']];
const usd = c => `$${((c || 0) / 100).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
const x2 = v => `${+Number(v).toFixed(2)}×`;
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
const dayText = d => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');
export const confidenceOf = n => (n >= 4 ? 'well supported' : n >= 2 ? 'some support' : 'early');
const confidence = n => ({ level: confidenceOf(n), label: CHIP[confidenceOf(n)], count: n, text: `${CHIP[confidenceOf(n)]}: ${plural(n, 'separate line of evidence agrees', 'separate lines of evidence agree')}.` });

export const isEnded = (c, today) => c.status === 'ended' || (['live', 'paused', 'sent_paused'].includes(c.status) && !!c.end_date && c.end_date < today);
const firstWords = text => new Set(words(text).filter(w => w.length > 4 && !STOP.has(w)));

// ---- Evidence. Every line: { key, text, href, label, counts, numbers: [{ label, value, unit }] }. A line "counts" toward the confidence; the calendar line only explains the timing.
const historyLine = (inp, offer) => {
  const f = (inp.findings?.working || []).find(r => r.kind === 'purchase' && String(r.key).split('|')[1] === 'offer' && sameTopic(String(r.key).split('|')[2], topicKey(offer)) && r.reliability !== 'not_enough');
  if (!f) return null;
  const m = (f.metrics || []).find(x => /return on ad spend$/.test(x.label) && !/aimed for/.test(x.label));
  return { key: 'history', counts: true, text: `What we’ve learned says it too: ${f.text}`, href: '/ops/campaigns?panel=works&part=learned', label: 'What we’ve learned', numbers: m ? [{ label: `${offer}: return on ad spend across past ads`, value: m.value, unit: m.unit }] : [] };
};
const creativeLine = (inp, campaignId) => {
  const g = (inp.creative?.groups || []).find(x => x.key === 'sales'); if (!g || !campaignId) return null;
  const rows = g.images.filter(r => r.verdict?.key === 'ahead' && r.campaigns.some(c => c.id === campaignId));
  if (!rows.length) return null;
  const best = rows.reduce((b, r) => ((r.value || 0) > (b.value || 0) ? r : b), rows[0]);
  return { key: 'creative', counts: true, text: `${plural(rows.length, 'picture', 'pictures')} used in this campaign did better than the ${x2(g.line)} line in Creative results; the best, “${best.name}”, returned ${x2(best.value)}.`, href: '/ops/campaigns?panel=works&part=creative', label: 'Creative results', numbers: [{ label: `Best picture’s return in this campaign`, value: best.value, unit: 'ratio' }] };
};
const customersLine = (inp, offer) => {
  const g = (inp.customers?.groups?.product || []).find(p => !p.suppressed && p.customers >= MIN_GROUP && sameTopic(topicKey(p.label), topicKey(offer)));
  if (!g || g.repeat?.status !== 'ok' || g.repeat.eligible < MIN_GROUP || g.repeat.rate < REPEAT_GOOD) return null;
  const next = (inp.retention?.next || []).find(f => sameTopic(topicKey(f.first), topicKey(offer))), row = next && next.customers >= MIN_GROUP ? next.rows.find(r => r.kind === 'product' && !r.few && r.customers >= MIN_GROUP) : null;
  return { key: 'customers', counts: true, text: `${g.customers} customers first bought “${g.label}”, and ${g.repeat.rate}% of them bought again within 90 days.${row ? ` What they most often buy next is “${row.name}” (${Math.round(row.share)}% of them).` : ''}`, href: '/ops/campaigns?panel=works&part=customers', label: 'Customer value',
    numbers: [{ label: `Customers whose first purchase was “${g.label}”`, value: g.customers, unit: 'count' }, { label: `Share of “${g.label}” customers who bought again within 90 days`, value: g.repeat.rate, unit: 'pct' }] };
};
const outsideLine = (inp, offer, extra = []) => {
  const mine = firstWords([offer, ...extra].join(' '));
  const s = (inp.outside || []).filter(r => r.status !== 'Dismissed' && ['audience', 'offer', 'ad angle', 'course idea'].includes(r.kind)).find(r => [...firstWords(`${r.headline} ${r.why}`)].some(w => mine.has(w)));
  return s ? { key: 'outside', counts: true, text: `The outside research suggests: “${s.headline}” (${s.confidence}). It is a lead to look at, not a result.`, href: '/ops/campaigns?panel=works&part=insights', label: 'Outside research', numbers: [] } : null;
};
const quizLine = (inp, aud) => {
  const q = inp.quiz; if (!q || q.total < MIN_QUIZ) return null;
  const mine = (aud.overlaps || []).map(o => String(o?.archetype ?? o?.name ?? o).toLowerCase()), hit = (q.archetypes || []).filter(a => a.count >= MIN_GROUP && mine.includes(String(a.archetype).toLowerCase())).sort((a, b) => b.count - a.count)[0];
  if (!hit) return null;
  return { key: 'quiz', counts: true, text: `${hit.count} of the ${q.total} people who took the quiz in the last 90 days got “${hit.archetype}”, and the “${aud.name}” audience overlaps with that group.`, href: '/ops/quiz', label: 'Quiz',
    numbers: [{ label: `People whose quiz result was “${hit.archetype}” (last 90 days)`, value: hit.count, unit: 'count' }, { label: 'People who took the quiz in the last 90 days', value: q.total, unit: 'count' }] };
};
const quizAligned = (inp, aud) => !!quizLine(inp, aud);

// ---- The three kinds
function wideningCards(inp, sup, held) {
  const running = inp.campaigns.map(c => (isEnded(c, inp.today) ? { ...c, status: 'ended' } : c));
  const opps = opportunities({ campaigns: running, adsets: inp.adsets, rules: inp.rules, results: inp.results, real: inp.real, audiences: inp.audiences, audienceResults: inp.audienceResults, today: inp.today, max: 1000 });
  return opps.flatMap(o => {
    const c = inp.campaigns.find(x => x.id === o.campaign_id), auds = new Map(inp.audiences.map(a => [a.id, a])), advantage = c.structure === 'advantage';
    let cands = o.candidates.map(k => ({ ...k, row: auds.get(k.id), aligned: quizAligned(inp, auds.get(k.id) || { overlaps: [] }) }))
      .sort((p, q) => (STANDING[q.standing] || 0) - (STANDING[p.standing] || 0) || q.aligned - p.aligned || p.name.localeCompare(q.name)).slice(0, 5);
    // an idea that lost a test in the last 90 days is not suggested again (Experiments › Findings): the audiences that lost are left out, and a card with none left is held back
    const holds = k => sup.get(advantage ? ideaKey.fresh(c.name) : ideaKey.aud(c.name, k.id));
    const lost = cands.filter(holds);
    if (lost.length) { const h = holds(lost[0]); held.push({ id: `widen:${c.id}`, headline: `${advantage ? 'Fresh words for' : 'Untried audiences for'} ${c.name}`, text: heldNote(h.finding, h.until), until: h.until }); }
    if (advantage ? lost.length : false) return [];
    cands = cands.filter(k => !holds(k));
    if (!cands.length) return [];
    const keys = advantage ? [ideaKey.fresh(c.name)] : cands.map(k => ideaKey.aud(c.name, k.id));
    const lines = [{ key: 'own', counts: true, text: o.evidence, href: `/ops/ads/${c.id}`, label: `Campaign: ${c.name}`,
      numbers: [{ label: `${c.name}: return once real sales are counted (last ${WINDOW} days)`, value: o.adjusted_return, unit: 'ratio' }, { label: `${c.name}: purchases (last ${WINDOW} days)`, value: o.purchases, unit: 'count' }, { label: `${c.name}: ad spend (last ${WINDOW} days)`, value: o.spend_cents / 100, unit: 'usd' }, { label: 'Raise line', value: o.raise_line, unit: 'ratio' }] }];
    for (const l of [historyLine(inp, c.name), findingLine(inp.records, keys, inp.today), creativeLine(inp, c.id), customersLine(inp, c.name), cands.map(k => quizLine(inp, k.row || { overlaps: [] })).find(Boolean), outsideLine(inp, c.name, cands.map(k => k.name))]) if (l) lines.push(l);
    const per = c.structure === 'advantage' ? 'one Advantage+ ad set' : `${Math.min(5, cands.length)} ad set${cands.length === 1 ? '' : 's'} of the five`;
    return [card(inp, { id: `widen:${c.id}`, kind: 'widen', source_campaign_id: c.id, weight: o.purchases, idea_keys: keys,
      control: { adjusted: o.adjusted_return, meta: o.meta_return, spend_cents: o.spend_cents, purchases: o.purchases, window: o.window, campaign_name: c.name },
      headline: `Try your ${c.name} offer with the ${cands[0].name} audience${cands.length > 1 ? ` and ${cands.length - 1} more` : ''}`, lines,
      contains: { goal: c.goal, structure: c.structure, audiences: cands.map(k => `${k.name} (${k.standing})`), offer: c.name, daily_cents: c.daily_budget_cents || 0, dates: null,
        text: `A new unsent draft of ${c.name}, with fresh copy and the pictures that worked. ${c.structure === 'advantage' ? 'It is an Advantage+ campaign, so the untried audiences are listed but Meta chooses who sees it; switch it to a targeting test to swap them in.' : `The untried audiences (${cands.map(k => k.name).join(', ')}) go into ${per}.`}` },
      candidates: cands.map(k => ({ id: k.id, name: k.name, standing: k.standing, aligned: k.aligned })) })];
  });
}
function newCards(inp, sup, held) {
  const have = new Set(inp.campaigns.map(c => c.launch_id).filter(Boolean)), out = [];
  for (const l of inp.launches) {
    if (have.has(l.id) || /cancel|done|complete|archiv/i.test(l.status || '')) continue;
    const hold = sup.get(ideaKey.fresh_launch(l.name));
    if (hold) { held.push({ id: `new:${l.id}`, headline: `Start ads for ${l.name}`, text: heldNote(hold.finding, hold.until), until: hold.until }); continue; }
    const d = adDates(l.dates), away = d.start_date ? Math.round((Date.parse(d.start_date) - Date.parse(inp.today)) / 864e5) : null;
    if (away === null || away <= 0 || away > LAUNCH_AHEAD_DAYS) continue;
    const lines = [{ key: 'calendar', counts: false, text: `${l.name} starts its ads on ${dayText(d.start_date)}, ${plural(away, 'day', 'days')} from now${d.end_date ? ` and runs to ${dayText(d.end_date)}` : ''}. It has no ad campaign yet.`, href: l.event_id ? `/ops/programs/${l.event_id}?tab=launch&id=${l.id}` : `/ops/emails?view=launches&id=${l.id}`, label: `Launch: ${l.name}`, numbers: [{ label: `Days until ${l.name} starts its ads`, value: away, unit: 'count' }] }];
    const past = inp.campaigns.filter(c => c.goal === 'Purchase' && ['live', 'paused', 'sent_paused', 'ended'].includes(c.status) && (l.event_id && c.program_id === l.event_id || sameTopic(topicKey(c.name), topicKey(l.name)))).map(c => ({ c, a: adjustedLife(inp.life[c.id], inp.real?.campaigns?.[c.id]) }))
      .filter(x => x.a && x.a.spend_cents >= MIN_SPEND_CENTS && x.a.purchases >= MIN_PURCHASES && x.a.adjusted >= (inp.rules.find(r => r.campaign_id === x.c.id)?.raise_threshold || 1.5)).sort((p, q) => q.a.adjusted - p.a.adjusted)[0];
    if (past) lines.push({ key: 'own', counts: true, text: `Last time, “${past.c.name}” returned ${x2(past.a.adjusted)} on ${usd(past.a.spend_cents)} and ${plural(past.a.purchases, 'purchase', 'purchases')} (${past.a.basis === 'real' ? 'real sales counted' : 'Meta’s number only'}).`, href: `/ops/ads/${past.c.id}`, label: `Campaign: ${past.c.name}`,
      numbers: [{ label: `${past.c.name}: return over its whole run`, value: past.a.adjusted, unit: 'ratio' }, { label: `${past.c.name}: purchases`, value: past.a.purchases, unit: 'count' }] });
    for (const x of [historyLine(inp, l.name), findingLine(inp.records, [ideaKey.fresh_launch(l.name)], inp.today), customersLine(inp, l.name), outsideLine(inp, l.name)]) if (x) lines.push(x);
    out.push(card(inp, { id: `new:${l.id}`, kind: 'new', launch_id: l.id, weight: -away, away, idea_keys: [ideaKey.fresh_launch(l.name)],
      headline: `Start ads for ${l.name}, ${plural(away, 'day', 'days')} before it starts`, lines,
      contains: { goal: 'Purchase', structure: 'test', audiences: ['Five audiences, best fit for the launch first, from the Audience library (Meta’s interest search fills any gap)'], offer: l.name, daily_cents: startingBudget(l.playbook_id, 'test'), dates: d,
        text: `A new unsent 5 × 5 targeting test: five copy sets written from the launch’s own emails and course page, five pictures from the image library, ${usd(startingBudget(l.playbook_id, 'test'))} a day from ${dayText(d.start_date)}.` } }));
  }
  return out;
}
export function relaunchCards(inp, sup = new Map(), held = []) {
  const done = new Set(inp.campaigns.map(c => c.meta_settings?.relaunched_from?.id).filter(Boolean)), out = [];
  for (const c of inp.campaigns) {
    if (!isEnded(c, inp.today) || c.goal !== 'Purchase' || !c.launch_id || done.has(c.id)) continue;
    const a = adjustedLife(inp.life[c.id], inp.real?.campaigns?.[c.id]), rule = inp.rules.find(r => r.campaign_id === c.id), line = rule?.raise_threshold || 1.5;
    if (!a || a.spend_cents < MIN_SPEND_CENTS || a.purchases < MIN_PURCHASES || a.adjusted < line) continue;
    const hold = sup.get(ideaKey.relaunch(c.name));
    if (hold) { held.push({ id: `relaunch:${c.id}`, headline: `Run ${c.name} again`, text: heldNote(hold.finding, hold.until), until: hold.until }); continue; }
    const launch = inp.launches.find(l => l.id === c.launch_id), next = launch ? newerLaunch(c, launch, inp.launches, inp.today) : null;
    const lines = [{ key: 'own', counts: true, text: `${c.name} ended${c.end_date ? ` on ${dayText(c.end_date)}` : ''}. It spent ${usd(a.spend_cents)} and made ${plural(a.purchases, 'purchase', 'purchases')}, returning ${x2(a.adjusted)} (${a.basis === 'real' ? `once real sales are counted; Meta says ${x2(a.meta)}` : 'Meta’s number only: its sales could not be matched'}). Its raise line was ${x2(line)}.`, href: `/ops/ads/${c.id}`, label: `Campaign: ${c.name}`,
      numbers: [{ label: `${c.name}: return over its whole run`, value: a.adjusted, unit: 'ratio' }, { label: `${c.name}: purchases`, value: a.purchases, unit: 'count' }, { label: `${c.name}: ad spend`, value: a.spend_cents / 100, unit: 'usd' }, { label: 'Raise line', value: line, unit: 'ratio' }] }];
    for (const l of [historyLine(inp, c.name), findingLine(inp.records, [ideaKey.relaunch(c.name)], inp.today), creativeLine(inp, c.id), customersLine(inp, c.name), outsideLine(inp, c.name)]) if (l) lines.push(l);
    const names = inp.adsets.filter(s => s.campaign_id === c.id).sort((p, q) => p.position - q.position).map(s => s.audience_name).filter(Boolean);
    out.push(card(inp, { id: `relaunch:${c.id}`, kind: 'relaunch', source_campaign_id: c.id, weight: a.purchases, idea_keys: [ideaKey.relaunch(c.name)], own_life: { adjusted: a.adjusted, meta: a.meta, basis: a.basis, spend_cents: a.spend_cents, purchases: a.purchases },
      headline: `Run ${c.name} again`, lines,
      contains: { goal: c.goal, structure: c.structure, audiences: names, offer: c.name, daily_cents: c.daily_budget_cents || 0, dates: next ? next.dates : null,
        text: `A new unsent draft with the same audiences, pictures, link and budget, and fresh copy written from the launch’s own words. ${next ? `Its dates follow “${next.launch.name}”.` : 'There is no newer launch with dates for this program yet, so you will set the dates in the review.'}` } }));
  }
  return out;
}

function card(inp, c) {
  const counted = c.lines.filter(l => l.counts), numbers = [];
  for (const l of counted) for (const n of l.numbers || []) if (Number.isFinite(n.value)) numbers.push({ id: `n${numbers.length + 1}`, ...n, text: n.unit === 'usd' ? `$${Math.round(n.value).toLocaleString('en-US')}` : n.unit === 'ratio' ? x2(n.value) : n.unit === 'pct' ? `${n.value}%` : String(Math.round(n.value)) });
  const lines = c.lines.map(l => ({ key: l.key, text: l.text, href: l.href, label: l.label, counts: l.counts }));
  return { ...c, lines, numbers, kind_label: KIND_LABEL[c.kind], note: NOT_PROOF, confidence: confidence(counted.length), floor_line: floorLine(inp.floor),
    why: counted.map(l => l.text).join(' '), status: 'suggested' };
}
export function floorLine(f) {
  if (!f) return 'Ops couldn’t work out the revenue floor just now, so the suggestions are ranked without it.';
  if (f.status === 'behind') return f.headline;
  if (f.status === 'not_enough_data') return f.headline;
  return `${f.headline.replace(/ Nothing changes\.$/, '')} Nothing here is urgent.`;
}

// ---- States and ranking. states: { [suggestion id]: { state, draft_id, snapshot, dismissed_at, ... } }
const daysSince = (iso, today) => Math.floor((Date.parse(`${today}T12:00:00Z`) - Date.parse(iso)) / 864e5);
export function rankCards(cards, floorStatus) {
  const behind = floorStatus === 'behind';
  return [...cards].sort((a, b) => (a.penalty || 0) - (b.penalty || 0) || (behind ? TIER_BEHIND[a.kind] - TIER_BEHIND[b.kind] : 0) || CONF_RANK[b.confidence.level] - CONF_RANK[a.confidence.level]
    || b.confidence.count - a.confidence.count || b.weight - a.weight || a.id.localeCompare(b.id));
}
const resultsOf = (campaign, inp) => {
  const a = adjustedLife(inp.life[campaign.id], inp.real?.campaigns?.[campaign.id]);
  return a ? { campaign_id: campaign.id, status: campaign.status, adjusted_return: a.adjusted, basis: a.basis, spend_cents: a.spend_cents, purchases: a.purchases, text: `${x2(a.adjusted)} (${a.basis === 'real' ? 'real sales counted' : 'Meta’s number only'}) on ${usd(a.spend_cents)} spent and ${plural(a.purchases, 'purchase', 'purchases')} so far.` } : { campaign_id: campaign.id, status: campaign.status, text: 'No results yet: Meta’s numbers arrive an hour or so after it starts spending.' };
};
// → { cards (every card to show, ranked: Suggested first, then Draft built, then Launched), hidden (dismissed within 30 days) }
export function buildQueue(inp) {
  const held = [], sup = suppressedKeys(inp.records, inp.today), generated = [...wideningCards(inp, sup, held), ...newCards(inp, sup, held), ...relaunchCards(inp, sup, held)], states = inp.states || {}, shown = [], hidden = [];
  for (const g of generated) {
    const st = states[g.id];
    if (st && (st.state === 'launched' || (st.state === 'built' && inp.campaigns.some(c => c.id === st.draft_id)))) continue;   // shown from its saved snapshot below (a draft that was deleted makes it open again)
    if (st?.state === 'dismissed') {
      const age = daysSince(st.dismissed_at, inp.today);
      if (age < SNOOZE_DAYS) { hidden.push({ id: g.id, headline: g.headline, kind: g.kind, kind_label: g.kind_label, reason: st.reason || '', reason_text: (DISMISS_REASONS.find(r => r[0] === st.reason) || [0, 'No reason given'])[1], dismissed_at: st.dismissed_at, dismissed_by: st.dismissed_by || '', back_on: addDays(st.dismissed_at.slice(0, 10), SNOOZE_DAYS) }); continue; }
      shown.push({ ...g, penalty: 1, dismissed_before: { at: st.dismissed_at, by: st.dismissed_by || '', reason_text: (DISMISS_REASONS.find(r => r[0] === st.reason) || [0, 'No reason given'])[1] } }); continue;
    }
    shown.push(g);
  }
  const ranked = rankCards(shown, inp.floor?.status), later = [], heldNow = held.filter(h => !['built', 'launched'].includes(states[h.id]?.state));   // a suggestion that already became a draft is not “held back”
  for (const [id, st] of Object.entries(states)) {
    if (!['built', 'launched'].includes(st.state) || !st.snapshot) continue;
    const camp = inp.campaigns.find(c => c.id === st.draft_id);
    if (st.state === 'built' && !camp) continue;   // the draft was deleted: the suggestion is simply open again (it is generated above if it still stands)
    const launched = st.state === 'launched' || (camp && !['draft', 'sent_paused'].includes(camp.status));
    later.push({ ...st.snapshot, id, status: launched ? 'launched' : 'built', auto: !!st.auto, waiting: !!st.auto && !launched, experiment_id: st.experiment_id || '', draft_id: st.draft_id, built_at: st.built_at, built_by: st.built_by, launched_at: st.launched_at || '', launched_by: st.launched_by || '', why_worded: st.why_worded || '',
      sent_paused: !launched && camp?.status === 'sent_paused', results: launched && camp ? resultsOf(camp, inp) : null, _t: st.launched_at || st.built_at || '' });
  }
  later.sort((a, b) => (a.status === b.status ? 0 : a.status === 'built' ? -1 : 1) || String(b._t).localeCompare(String(a._t)));
  return { cards: [...ranked, ...later.map(({ _t, ...r }) => r)], hidden, held: heldNow };
}


// ---- Pictures: the library art for an offer, best first. choices: artChoices() rows in topic-match order; rows: Creative results' picture rows ({ key: 'src:<source>', verdict, value, campaigns }).
// Order: pictures that did better than the line (best return first), then pictures not tried or too early to say, then pictures that did worse; inside each group a picture already used in
// OVERUSED_AT campaigns or more goes behind the fresh ones; ties keep the library's own topic-match order.
export const OVERUSED_AT = 3;
export function rankPictures(choices, rows) {
  const by = new Map((rows || []).map(r => [r.key, r]));
  return choices.map((a, i) => {
    const r = by.get(`src:${a.source}`), n = r?.campaigns?.length || 0, tier = r?.verdict?.key === 'ahead' ? 0 : r?.verdict?.key === 'behind' ? 2 : 1;
    const note = tier === 0 ? `Did better than the line: ${x2(r.value)} in ${plural(n, 'campaign', 'campaigns')}` : tier === 2 ? `Did worse than the line: ${x2(r.value ?? 0)}` : r ? 'Used in an ad, too early to say how it did' : 'Not used in an ad yet';
    return { ...a, order: i, tier, value: r?.value ?? null, used_in: n, overused: n >= OVERUSED_AT, note: n >= OVERUSED_AT ? `${note}; already used in ${n} campaigns` : note };
  }).sort((p, q) => p.tier - q.tier || p.overused - q.overused || (p.tier === 0 ? (q.value || 0) - (p.value || 0) : 0) || p.order - q.order);
}
