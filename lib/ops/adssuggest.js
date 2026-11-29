// Ads › Outside research › "What the outside research suggests": a clearly separate SUGGESTIONS layer on top of the sourced facts (lib/ops/adsresearch.js).
//
// The facts layer says only what a page says, and may not advise. This layer is where advice is allowed, so it has its own checking and can never present an unsourced claim as fact:
//   - a SECOND model call (no web tool) is sent ONLY (1) the outside statements that already passed their checks, each with an id (s1, s2 ...), its topic name and its source's title, and
//     (2) our own AGGREGATE numbers, each with an id (e1, e2 ...), a label, a value, a unit and a source (built in code below: the quiz's shares, the share of customers each product has,
//     what repeat buyers buy next, and which kinds of ads did better or worse). No person, no email, no name, no raw ad words, and no group of fewer than 5 customers ever goes in.
//   - what comes back is checked IN CODE, suggestion by suggestion (checkSuggestion): every id it cites must exist; at least one outside statement; our own numbers whenever it speaks about us;
//     every number, percentage, dollar amount and year in it must be in a cited statement or a cited number of ours; its "why" may not carry words that none of its cited items carry; it must be
//     worded as a suggestion and may not promise a result; no address, link or phone number; the right length; no duplicate. A suggestion that fails is DROPPED, never repaired.
//   - the CONFIDENCE is decided here, by code (confidenceOf), from how many independent sources stand behind it and whether our own numbers are cited. The model never says how sure it is.
// No key, a failed call or no checked statements: no suggestions, said plainly, and nothing invented. It only informs: it changes no rule and no ad.
import { peekRows, createRow, updateRow, deleteRow, getRow } from './adsstore.js';
import { ask } from './adsask.js';
import { repeatsLoss } from './adsexperimentmath.js';
import { quotedNumbers, words, close, stripNames, show, STOP, topicKey, sameTopic, windowFor, addDays, MIN_QUIZ } from './insightsverify.js';

export const KINDS = ['strategy', 'ad angle', 'course idea', 'offer', 'audience', 'timing'];
export const MAX_SUGGESTIONS = 6;
export const MIN_GROUP = 5;   // a group of fewer than five people is never sent or shown (the same count the Customer value pages use)
const todayET = () => new Date(new Date().toLocaleString('en-US', { timeZone: 'America/New_York' })).toLocaleDateString('en-CA');
const pct = (a, b) => (b > 0 ? (a / b) * 100 : null);
const round2 = v => Math.round(v * 100) / 100;

// ---- Our own numbers, as plain items with ids. Every loader is optional and may be injected (the tests do); a loader that fails or has nothing adds nothing.
async function loadQuiz(today) {
  const R = await import('./reportdata.js'), win = windowFor(today), range = { since: win.d90.from, until: addDays(win.to, 1) };
  const a = await R.archetypeCounts(range);
  if (!a?.ok) return null;
  const breakdowns = [];
  for (const c of (R.answerCategories().categories || []).slice(0, 6)) { const r = await R.answerCounts(c.key, range); if (r?.ok) breakdowns.push({ label: r.label, total: r.total, answers: r.answers }); }
  return { total: a.total, archetypes: a.archetypes, breakdowns };
}
const loadCustomers = async () => (await import('./adscustomers.js')).customersView();
const loadRetention = async () => (await import('./adsretention.js')).retentionView();
const loadHistory = async () => (await import('./adshistory.js')).historyView();
const loadFindings = async today => (await import('./adsexperiments.js')).findingsForResearch(today);   // our own tests' results (Ads › Experiments › Findings)
const loadLosses = async () => (await import('./adsexperiments.js')).lossesForResearch();

export async function buildEpContext({ today = todayET(), quiz = loadQuiz, customers = loadCustomers, retention = loadRetention, history = loadHistory, findings = loadFindings } = {}) {
  const items = [], seen = new Set();
  const add = (label, value, unit, source) => {
    if (value == null || !Number.isFinite(value) || seen.has(label)) return;
    seen.add(label);
    items.push({ id: `e${items.length + 1}`, label, value: round2(value), unit, text: show({ value, unit }), source });
  };
  const safe = async f => { try { return await f(); } catch { return null; } };
  const q = await safe(() => quiz(today));
  if (q && q.total >= MIN_QUIZ) {
    for (const a of (q.archetypes || []).filter(x => x.count >= MIN_GROUP).slice(0, 3)) add(`Share of people who took the quiz in the last 90 days whose result was “${a.archetype}”`, pct(a.count, q.total), 'pct', 'The quiz');
    for (const b of (q.breakdowns || []).slice(0, 4)) { const top = b.answers?.[0]; if (top && b.total >= MIN_QUIZ && top.count >= MIN_GROUP) add(`Share who answered “${top.answer}” to “${b.label}” on the quiz`, pct(top.count, b.total), 'pct', 'The quiz'); }
  }
  const c = await safe(() => customers()), total = c?.coverage?.customers || 0;
  if (total >= MIN_GROUP) for (const g of (c.groups?.product || []).filter(x => !x.suppressed && x.customers >= MIN_GROUP && x.label && x.label !== 'Other').slice(0, 5)) {
    add(`Share of customers whose first purchase was “${g.label}”`, pct(g.customers, total), 'pct', 'Customer value');
    if (g.repeat?.status === 'ok' && g.repeat.eligible >= MIN_GROUP) add(`Share of customers who first bought “${g.label}” and bought again within 90 days`, g.repeat.rate, 'pct', 'Customer value');
  }
  const r = await safe(() => retention());
  for (const f of (r?.next || []).filter(x => x.customers >= MIN_GROUP).slice(0, 4)) for (const row of f.rows.filter(x => x.kind === 'product' && !x.few && x.customers >= MIN_GROUP).slice(0, 2)) add(`Share of customers who first bought “${f.first}” and next bought “${row.name}”`, row.share, 'pct', 'Repeat buying');
  const h = await safe(() => history());
  if (h?.exists) for (const [list, say] of [[h.working || [], 'did better than the other ads'], [h.not_working || [], 'did worse than the other ads']]) for (const f of list.filter(x => x.reliability === 'enough' || x.reliability === 'early').slice(0, 3)) {
    const m = (f.metrics || []).find(x => /(return on ad spend|cost per sign-up)$/.test(x.label) && !/across all/.test(x.label));
    if (m) add(`${m.label} (${say})`, m.value, m.unit, 'Ad results');
  }
  const tests = await safe(() => findings(today));   // a confirmed win or loss in our own tests is a number the suggestions may cite
  for (const f of tests || []) add(f.label, f.value, f.unit, 'Findings');
  return items;
}

// ---- Asking
const SYSTEM = `You help the team of a small online school (courses in philosophy, mythology and contemplative practice) decide what to try next. You are given OUTSIDE STATEMENTS (ids s1, s2 ...): each was checked against a web source. You are also given OUR NUMBERS (ids e1, e2 ...): counts and shares from the school's own data. Write 3 to 6 SUGGESTIONS as JSON: {"suggestions":[{"headline":"","kind":"","why":"","try":"","outside_ids":[],"ep_ids":[]}]}. Rules: the headline is a short plain phrase that begins with a verb, like "Try a free-class funnel for the Meditation Pass", or with "Worth" or "Consider". kind is exactly one of: strategy, ad angle, course idea, offer, audience, timing. why is one or two plain sentences that restate what the cited outside statements say and what our cited numbers show, using only their words and figures: never add a fact, a source, a cause or a number that is not in a cited item, and copy every number exactly as given. try is one concrete, low-cost test that begins with a verb and is small enough to run without a commitment, with no number unless it is in a cited item. outside_ids lists the outside statements it rests on (at least one). ep_ids lists our numbers it rests on (at least one whenever the suggestion is about our own courses, offers or audience; otherwise an empty list). Never promise or predict a result: do not use will, guarantee, double or similar. Never include a name of a person, an address, a link or a phone number. Suggest only what the statements support; if they support fewer than 3, write fewer; if they support none, write {"suggestions":[]}.`;

// ---- Checking one suggestion
const VERBS = new Set(('try test run offer add build create invite use ask send pair bundle start launch make show share lead keep move follow publish host schedule plan repeat price split record write tell say measure compare check review give open teach turn put set pick choose combine focus feature promote post email reach speak aim lean take play mix explore look find join introduce pilot trial design draft prepare gather collect list name frame pitch swap shift stage hold sell bring reuse reframe highlight remind nudge welcome follow-up').split(/\s+/));
const PROMISE = /\b(will|won't|guarantee[ds]?|guaranteed|double[ds]?|doubling|triple[ds]?|tripling|certain(?:ly)?|surely|definitely|always|never fail|proven|ensure[ds]?|sure to|bound to)\b|\b\d+(?:\.\d+)?\s?[x×]\b/i;
const PERSONAL = /@|https?:|www\.|\b\d{3}[-. ]\d{3,4}[-. ]\d{4}\b|\b\d{7,}\b/i;
const GLUE = new Set('suggest suggests worth sources source outside research numbers number own point points show shows shown say says said report reports reported early small test tested low'.split(' '));
const stem = w => (w.length > 4 ? w.replace(/(ing|ed|es|s)$/, '') : w);
const content = t => [...new Set(words(t).filter(w => !STOP.has(w)).map(stem))];
const sentences = t => String(t || '').split(/(?<=[.!?])\s+/).map(x => x.trim()).filter(Boolean);
const normHead = t => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const namesIn = t => [...String(t || '').matchAll(/“([^”]+)”/g)].map(m => m[1]);
const touchesUs = (text, names) => /\b(our|we|us|ep|embodied)\b/i.test(text) || names.some(n => text.toLowerCase().includes(n.toLowerCase()));
const isSuggestion = t => { const w = String(t || '').trim().split(/\s+/)[0].toLowerCase().replace(/[^a-z-]/g, ''); return VERBS.has(w) || /\b(suggest|worth)\b/i.test(t) || /^(consider|worth)$/.test(w); };

// sById: Map of id → { id, statement, topic_name, title, sources:[{url}] }; eById: Map of id → item. Returns '' when it stands, or the reason it was left out (plain words).
export function checkSuggestion(raw, sById, eById) {
  const headline = String(raw?.headline || '').trim(), kind = String(raw?.kind || '').trim().toLowerCase(), whyText = String(raw?.why || '').trim(), tryText = String(raw?.try || '').trim();
  const oIds = Array.isArray(raw?.outside_ids) ? [...new Set(raw.outside_ids.map(String))] : null, eIds = Array.isArray(raw?.ep_ids) ? [...new Set(raw.ep_ids.map(String))] : [];
  if (!oIds) return 'It cited no outside statement.';
  if (!KINDS.includes(kind)) return 'Its kind was not one we use.';
  if (headline.length < 12 || headline.length > 110 || whyText.length < 30 || whyText.length > 420 || tryText.length < 15 || tryText.length > 260 || sentences(whyText).length > 2) return 'Its length was wrong.';
  if (!oIds.length) return 'It cited no outside statement.';
  if (oIds.some(id => !sById.has(id)) || eIds.some(id => !eById.has(id))) return 'It cited something that does not exist.';
  const sCited = oIds.map(id => sById.get(id)), eCited = eIds.map(id => eById.get(id)), all = `${headline} ${whyText} ${tryText}`;
  if (PERSONAL.test(all)) return 'It contained an address, a link or a phone number.';
  if (PROMISE.test(all)) return 'It promised a result.';
  if (!isSuggestion(headline) || !isSuggestion(tryText)) return 'It was not worded as a suggestion.';
  if (!eIds.length && touchesUs(all, [...eById.values()].flatMap(e => namesIn(e.label)))) return 'It spoke about our own courses or audience but cited none of our numbers.';
  const names = eCited.flatMap(e => namesIn(e.label)), pool = [...sCited.flatMap(s => quotedNumbers(s.statement)), ...eCited.flatMap(e => quotedNumbers(stripNames(e.label, names)))];   // the numbers a cited statement carries, and the ones in the words of a cited number of ours (“the last 90 days”)
  for (const n of quotedNumbers(stripNames(all, names))) {
    if (n.unit === 'k') return 'A number in it was not in anything it cited.';
    if (!(pool.some(h => h.v === n.v && (n.unit === '' || n.unit === h.unit)) || eCited.some(e => (n.unit === '' || n.unit === (e.unit === 'count' ? '' : e.unit)) && close(n.v, e.value, n.d)))) return 'A number in it was not in anything it cited.';
  }
  const have = new Set([...sCited.flatMap(s => [...content(s.statement), ...content(s.title || ''), ...content(s.topic_name || '')]), ...eCited.flatMap(e => content(e.label)), ...[...GLUE].map(stem)]);
  const rests = t => { const mine = content(t); return mine.length < 2 || mine.filter(w => have.has(w)).length / mine.length >= 0.4; };
  if (!rests(whyText) || !sentences(whyText).every(rests)) return 'Its reason said something that none of the statements or numbers it cited say.';
  return '';
}

// ---- Confidence: decided by code. "Independent" = a different site (the sites Meta owns count as one, and so do Google's and Kit's own).
const OWNED = [['meta', /(^|\.)(facebook|meta|fb)\.com$/], ['google', /(^|\.)(google|googleapis)\.com$/], ['kit', /(^|\.)(kit|convertkit)\.com$/]];
export const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
export const groupOf = host => (OWNED.find(([, rx]) => rx.test(host)) || [null])[0] || host.split('.').slice(-2).join('.');
export const CONFIDENCE_TEXT = {
  'early': 'Early: only one outside source, and none of our own numbers, stand behind it. Treat it as something to look at, not as a finding.',
  'some support': 'Some support: two independent outside sources, or one outside source plus our own numbers, stand behind it.',
  'well supported': 'Well supported: three or more independent outside sources and our own numbers stand behind it.',
};
export function confidenceOf(sources, epCount) {
  const n = new Set(sources.map(s => groupOf(hostOf(s.url))).filter(Boolean)).size;
  if (n >= 3 && epCount >= 1) return 'well supported';
  if (n >= 2 || (n >= 1 && epCount >= 1)) return 'some support';
  return 'early';
}
const RANK = { 'well supported': 0, 'some support': 1, early: 2 };

// ---- Making them. statements = what already passed the facts checks: [{ id, topic, topic_name, statement, sources:[{url,title,page_age,published}] }].
// ep: our numbers (built here when not given; loaders: the readers of our own data, which the tests replace); deadline: the moment (Date.now() scale) this run must be done by. With under 8 seconds left after our numbers are read, nothing is asked: the page says it ran out of time.
export async function makeSuggestions({ statements, ep, loaders = {}, deadline, today = todayET() }) {
  if (!statements.length) return { state: 'no_statements', items: [], dropped: [] };
  const eItems = ep || await buildEpContext({ today, ...loaders }), left = deadline ? deadline - Date.now() : 45000;
  if (left < 8000) return { state: 'deadline', items: [], dropped: [] };
  const r = await ask(SYSTEM, { kind: 'outside_suggestions', statements: statements.map(s => ({ id: s.id, topic: s.topic_name, source: s.sources[0]?.title || '', text: s.statement })), ours: eItems.map(e => ({ id: e.id, label: e.label, text: e.text, value: e.value, unit: e.unit, source: e.source })) }, { timeoutMs: Math.min(45000, left - 1500), maxTokens: 2600 });
  if (r.state !== 'ok') return { state: r.state, items: [], dropped: [] };
  const sById = new Map(statements.map(s => [s.id, { ...s, title: s.sources[0]?.title || '' }])), eById = new Map(eItems.map(e => [e.id, e]));
  const items = [], dropped = [], seenHead = new Set(), seenIds = new Set(), lost = await (loaders.losses || loadLosses)().catch(() => []);
  for (const raw of (Array.isArray(r.json?.suggestions) ? r.json.suggestions : []).slice(0, 12)) {
    let why = checkSuggestion(raw, sById, eById);
    if (!why && repeatsLoss(`${raw?.headline} ${raw?.why} ${raw?.try}`, lost, today)) why = 'It repeated an idea that did not work in our own test in the last 90 days.';
    const head = normHead(raw?.headline), idKey = [...new Set((raw?.outside_ids || []).map(String))].sort().join(',') + '|' + String(raw?.kind || '').toLowerCase();
    if (!why) { if (seenHead.has(head) || seenIds.has(idKey)) why = 'It said the same thing as a suggestion already kept.'; else { seenHead.add(head); seenIds.add(idKey); } }
    if (why) { dropped.push(why); continue; }
    const oIds = [...new Set(raw.outside_ids.map(String))], eIds = [...new Set((raw.ep_ids || []).map(String))], used = oIds.map(id => sById.get(id));
    items.push({ headline: String(raw.headline).trim(), kind: String(raw.kind).trim().toLowerCase(), why: String(raw.why).trim(), try_small: String(raw.try).trim(), norm: head,
      confidence: confidenceOf(used.flatMap(s => s.sources), eIds.length),
      outside: used.map(s => ({ id: s.id, topic: s.topic, topic_name: s.topic_name, statement: s.statement, title: s.sources[0]?.title || '', host: hostOf(s.sources[0]?.url), url: s.sources[0]?.url || '', published: s.sources[0]?.published || '' })),
      ep: eIds.map(id => { const e = eById.get(id); return { id, label: e.label, text: e.text, source: e.source }; }) });
  }
  items.sort((a, b) => RANK[a.confidence] - RANK[b.confidence]);
  return { state: items.length ? 'ok' : dropped.length ? 'all_dropped' : 'empty', items: items.slice(0, MAX_SUGGESTIONS), dropped: [...dropped, ...items.slice(MAX_SUGGESTIONS).map(() => 'There were more than six.')] };
}

// ---- Keeping them (the dashboard's own table, made by the first save). A week's suggestions are replaced by the same week's next look; a dismissed one stays dismissed; one seen in an earlier week is "Seen before".
export async function saveSuggestions(week, items, now = new Date()) {
  const all = await peekRows('outside_suggestions', {}, { limit: 2000 }), gone = new Map(all.filter(r => r.status === 'Dismissed').map(r => [r.norm, r])), before = new Set(all.filter(r => r.week_start !== week).map(r => r.norm)), sent = new Map(all.filter(r => r.idea_id).map(r => [r.norm, r.idea_id]));
  for (const r of all.filter(x => x.week_start === week)) await deleteRow('outside_suggestions', r.id);
  for (const s of items) {
    const d = gone.get(s.norm);
    await createRow('outside_suggestions', { week_start: week, headline: s.headline, kind: s.kind, why: s.why, try_small: s.try_small, confidence: s.confidence, outside: s.outside, ep: s.ep, norm: s.norm, read_at: now.toISOString(),
      status: d ? 'Dismissed' : before.has(s.norm) ? 'Seen before' : 'New', ...(sent.has(s.norm) ? { idea_id: sent.get(s.norm) } : {}), ...(d ? { dismissed_by: d.dismissed_by, dismissed_at: d.dismissed_at } : {}) });
  }
}
export const suggestionsOf = async week => (await peekRows('outside_suggestions', { week_start: week }, { limit: 50 })).sort((a, b) => RANK[a.confidence] - RANK[b.confidence] || a.created_at.localeCompare(b.created_at)).map(r => ({ id: r.id, headline: r.headline, kind: r.kind, why: r.why, try_small: r.try_small, confidence: r.confidence, confidence_text: CONFIDENCE_TEXT[r.confidence] || '', outside: r.outside || [], ep: r.ep || [], status: r.status, idea_id: r.idea_id, can_send: r.kind === 'course idea' || r.kind === 'offer' }));

export const suggestionsExist = async () => (await peekRows('outside_suggestions', {}, { limit: 1 })).length > 0;   // only looks: a table that is not there yet is not made

export async function dismissSuggestion(id, who, now = new Date()) {
  const r = await getRow('outside_suggestions', id);
  if (!r) return { ok: false, status: 404, error: 'No such suggestion.' };
  if (r.status !== 'Dismissed') await updateRow('outside_suggestions', id, { status: 'Dismissed', dismissed_by: who, dismissed_at: now.toISOString() });
  return { ok: true, message: 'Dismissed. It won’t be suggested again.' };
}

// "Send to Programs" for a course idea or an offer: it is made into a topic idea and sent through the existing mechanism (decideIdea), so it lands in the same "Ideas from Ads" strip on Programs. Nothing is added to the calendar or the website.
export async function sendSuggestion(id, who) {
  const r = await getRow('outside_suggestions', id);
  if (!r) return { ok: false, status: 404, error: 'No such suggestion.' };
  if (r.kind !== 'course idea' && r.kind !== 'offer') return { ok: false, status: 400, error: 'Only a course idea or an offer can be sent to Programs.' };
  if (r.idea_id) return { ok: true, message: 'It was already sent to Programs.' };
  const { decideIdea } = await import('./adsinsights.js'), key = topicKey(r.headline), have = await peekRows('topic_ideas', {}, { limit: 1000 });
  if (!key || have.some(i => sameTopic(i.topic_key, key))) return { ok: false, status: 409, error: 'A topic idea with these words is already on the list.' };
  const evidence = [...(r.outside || []).map(o => ({ id: o.id, label: o.statement, text: o.title, source: 'Outside research', period: o.published || '', low: false })), ...(r.ep || []).map(e => ({ id: e.id, label: e.label, text: e.text, source: e.source, period: 'our own numbers', low: false }))];
  const idea = await createRow('topic_ideas', { topic_key: key, title: r.headline.slice(0, 70), summary: r.why, format: 'course', audience_hint: '', evidence, status: 'new', week_start: r.week_start, track: 'EVENT', parent: '' });
  const out = await decideIdea(idea.id, 'send', who);
  if (out.ok) await updateRow('outside_suggestions', id, { idea_id: idea.id });
  return out.ok ? { ok: true, message: out.message } : out;
}
