// Ads › Suggestions, the rules in node (lib/ops/adsqueuemath.js is pure: every card below is worked out BY HAND first). Today is 2026-11-18; the widen window is the 14 full days to Nov 17.
// THE DESIGNED ACCOUNT (raise line 1.5×; the least evidence is $50 spent and 5 purchases)
//   c1 "Meditation Pass"  live, $400 / $1,000 / 12 purchases, Meta 2.5× real 2.0× -> adjusted 2.0×. Audiences in the library: A (in use, Proven), F "Warm list" Proven, G "Tantra seekers" Promising and overlapping the quiz's
//                         "The Seeker" (48 of 200 quiz takers), B "Yoga practitioners" Promising, C "Mindfulness readers" Not tested, D Retired. -> WIDEN, candidates F, G, B, C (standing first, then the quiz match, then name).
//                         Six lines agree (the result, what we've learned, creative results, customers, the quiz, the outside research) -> Well supported.
//   c2 "Kali Winter"      live, $300 / $600 / 10 purchases, Meta 2.0× real 2.0× -> 2.0×. WIDEN, candidates A, F, G, B, C (A is not tried in c2's launch). Lines: the result and the quiz (G) -> Some support (2).
//   c3 below the line (1.2×), c4 paused, c5' ended by its end date (not widened), c6 too little spend: no WIDEN.
//   c5 "Cyber Week"       ended 2026-11-10, whole run $900 / $1,800 / 40 purchases, Meta 2.0× real 1.8× -> 1.8×. RELAUNCH; lines: result, what we've learned, customers -> Some support (3). Dates follow the newer launch (opens 2026-12-01).
//   c7 ended 2.0× but a draft was already made from it -> none.  c8 ended 1.3× -> none.  c9 ended $30 -> none.  c10 ended, a sign-up goal -> none.
//   c11 "Old Retreat"     ended, $600 / $1,200 / 22 purchases, Meta only 2.0× -> RELAUNCH (Meta's number only), 1 line -> Early.
//   launches: N1 "Winter Enrollment" ads start 2026-12-10 (22 days), PB-enrol $100 a day -> NEW (no evidence: Early); N6 "Retreat" starts 2026-11-20 (2 days), customers line -> NEW, Early (1);
//             N2 starts 110 days away, N3 already has a campaign (c1), N4 started in the past, N5 is Cancelled -> none.
import { buildQueue, rankCards, rankPictures, confidenceOf, floorLine, isEnded, SNOOZE_DAYS } from '../../lib/ops/adsqueuemath.js';
process.removeAllListeners('warning');
let bad = 0;
const ck = (n, c, extra = '') => { if (c) console.log('ok  ', n); else { bad++; console.log('FAIL', n, extra); } };

const today = '2026-11-18', d = k => { const x = new Date(`${today}T12:00:00Z`); x.setUTCDate(x.getUTCDate() - k); return x.toISOString().slice(0, 10); };
const camp = (id, name, o = {}) => ({ id, name, status: 'live', goal: 'Purchase', structure: 'test', launch_id: `L-${id}`, program_id: '', daily_budget_cents: 6000, end_date: '', meta_settings: {}, ...o });
const campaigns = [camp('c1', 'Meditation Pass', { launch_id: 'L1', daily_budget_cents: 6000 }), camp('c2', 'Kali Winter'), camp('c3', 'Below Line'), camp('c4', 'Paused One', { status: 'paused' }), camp('c5x', 'Ended By Date Strong', { end_date: '2026-11-10' }), camp('c6', 'Too Little'),
  camp('c5', 'Cyber Week', { status: 'ended', end_date: '2026-11-10', launch_id: 'LC', program_id: 'E5' }), camp('c7', 'Old Seminar', { status: 'ended', end_date: '2026-10-01' }), camp('c7b', 'Old Seminar (relaunch)', { status: 'draft', meta_settings: { relaunched_from: { id: 'c7' } } }),
  camp('c8', 'Weak Ended', { status: 'ended', end_date: '2026-10-01' }), camp('c9', 'Tiny Ended', { status: 'ended', end_date: '2026-10-01' }), camp('c10', 'Signups Ended', { status: 'ended', goal: 'Lead', end_date: '2026-10-01' }), camp('c11', 'Lineage Seminar', { status: 'ended', end_date: '2026-10-01' }), camp('c12', 'Cyber Week 2027 draft', { status: 'draft', launch_id: 'LC2' })];
const set = (id, cid, aud) => ({ id, campaign_id: cid, audience_id: aud, audience_name: `Set ${id}`, position: 1, status: 'on', meta_adset_id: `m-${id}`, daily_budget_cents: 3000, budget_ceiling_cents: 0 });
const adsets = [set('s1', 'c1', 'A'), set('s2', 'c2', 'Z'), set('s3', 'c3', 'A'), set('s4', 'c4', 'A'), set('s5', 'c5x', 'A'), set('s6', 'c6', 'A')];
const rules = campaigns.map(c => ({ campaign_id: c.id, metric: 'roas', raise_threshold: 1.5, ceiling_cents: 0 }));
const part = (total, i) => (i < 2 ? Math.floor(total / 3) : total - 2 * Math.floor(total / 3));
const days = (cid, spend, rev, pur) => [1, 5, 9].map((k, i) => ({ campaign_id: cid, adset_id: 'x', ad_id: '', date: d(k), spend_cents: part(spend, i), revenue_cents: part(rev, i), purchases: part(pur, i) }));
const results = [...days('c1', 40000, 100000, 12), ...days('c2', 30000, 60000, 10), ...days('c3', 40000, 48000, 12), ...days('c4', 40000, 100000, 12), ...days('c5x', 40000, 100000, 12), ...days('c6', 3000, 7500, 3)];
const life = { c5: { spend_cents: 90000, revenue_cents: 180000, purchases: 40 }, c7: { spend_cents: 90000, revenue_cents: 180000, purchases: 40 }, c8: { spend_cents: 90000, revenue_cents: 117000, purchases: 30 }, c9: { spend_cents: 3000, revenue_cents: 9000, purchases: 4 },
  c10: { spend_cents: 90000, revenue_cents: 180000, purchases: 40 }, c11: { spend_cents: 60000, revenue_cents: 120000, purchases: 22 } };
const att = (meta, real) => ({ attributable: true, meta_roas: meta, real_roas: real });
const real = { readable: true, campaigns: { c1: att(2.5, 2.0), c2: att(2, 2), c3: att(1.2, 1.2), c4: att(2.5, 2.5), c5x: att(2.5, 2.5), c6: att(2.5, 2.5), c5: att(2, 1.8) } };
const aud = (id, name, standing, o = {}) => ({ id, name, standing, tags: [], overlaps: [], ...o });
const audiences = [aud('A', 'Interests · Yoga', 'Proven'), aud('F', 'Warm list', 'Proven'), aud('G', 'Tantra seekers', 'Promising', { overlaps: ['The Seeker'] }), aud('B', 'Yoga practitioners', 'Promising'), aud('C', 'Mindfulness readers', 'Not tested'), aud('D', 'Old one', 'Retired')];
const audienceResults = [{ audience_id: 'A', campaign_id: 'c1' }];
const L = (id, name, dates, o = {}) => ({ id, name, dates, status: 'Planning', playbook_id: 'PB-enrol', event_id: '', ...o });
const launches = [L('L1', 'Meditation Pass', { open: '2026-10-01' }), L('LC', 'Cyber Week', { open: '2026-09-01', close: '2026-09-30' }, { event_id: 'E5' }), L('LC2', 'Cyber Week 2027', { open: '2026-12-01', close: '2026-12-08' }, { event_id: 'E5' }),
  L('N1', 'Winter Enrollment', { open: '2026-12-10', close: '2027-01-05' }, { event_id: 'E9' }), L('N6', 'Retreat', { open: '2026-11-20' }, { playbook_id: 'PB-event' }), L('N2', 'Navaratri', { event: '2027-03-22' }, { playbook_id: 'PB-festival' }),
  L('N4', 'Gone By', { open: '2026-11-01' }), L('N5', 'Cancelled Fest', { open: '2026-12-15' }, { status: 'Cancelled' })];
const finding = { kind: 'purchase', key: 'purchase|offer|' + 'meditation pass|ahead', side: 'ahead', reliability: 'enough', text: 'Ads about Meditation Pass returned 1.9× on $1,200 spent (30 purchases across 6 ads in 3 campaigns), ahead of the 1.5× line.', metrics: [{ label: 'Ads about Meditation Pass: return on ad spend', value: 1.9, unit: 'ratio' }] };
const findingCw = { ...finding, key: 'purchase|offer|cyber week|ahead', text: 'Ads about Cyber Week returned 1.7× on $900 spent (40 purchases across 5 ads in 2 campaigns), ahead of the 1.5× line.', metrics: [{ label: 'Ads about Cyber Week: return on ad spend', value: 1.7, unit: 'ratio' }] };
const prod = (label, customers, rate) => ({ key: label, label, suppressed: false, customers, repeat: { status: 'ok', eligible: 20, rate } });
const inp0 = { today, campaigns, adsets, rules, results, life, real, audiences, audienceResults, launches, findings: { working: [finding, findingCw] },
  creative: { groups: [{ key: 'sales', line: 1.5, images: [{ key: 'src:Image library · lotus.jpg', name: 'lotus.jpg', value: 2.1, verdict: { key: 'ahead' }, campaigns: [{ id: 'c1' }] }] }] },
  customers: { groups: { product: [prod('Meditation Pass', 30, 25), prod('Cyber Week', 15, 40), prod('Retreat', 12, 30), { key: 'x', label: 'Tiny', suppressed: true }] } }, retention: { next: [] },
  quiz: { total: 200, archetypes: [{ archetype: 'The Seeker', count: 48 }, { archetype: 'The Maker', count: 3 }] },
  outside: [{ status: 'New', kind: 'audience', headline: 'Try meditation audiences that overlap with yoga', why: 'Meditation readers also follow yoga teachers.', confidence: 'some support' }], states: {}, floor: { status: 'on_pace', headline: 'On pace: the ads are expected to bring about $9,000 of the $8,800 the month needs from them.' } };
const ids = q => q.cards.map(c => c.id).join(',');

console.log('-- which cards exist');
if (process.env.DEBUG_CARDS) for (const c of buildQueue(inp0).cards) console.log(c.id, c.confidence.count, c.lines.map(l => l.key).join('+'), c.lines[0].text.slice(0, 90));
{ const q = buildQueue(inp0), by = id => q.cards.find(c => c.id === id);
  ck('exactly the designed cards: two widens, three relaunches... (c5, c11), and two new campaigns; nothing else', [...q.cards.map(c => c.id)].sort().join() === ['new:N1', 'new:N6', 'relaunch:c11', 'relaunch:c5', 'widen:c1', 'widen:c2'].sort().join(), ids(q));
  ck('no widen for the one below its line, the paused one, the one past its end date, the one with too little spend', !q.cards.some(c => /^widen:(c3|c4|c5x|c6)$/.test(c.id)));
  ck('no relaunch for the one already relaunched, the weak, the tiny, the sign-up one', !q.cards.some(c => /^relaunch:(c7|c8|c9|c10)$/.test(c.id)));
  ck('no new campaign for the far one (110 days), the one with a campaign, the past one, the cancelled one', !q.cards.some(c => /^new:(N2|N3|N4|N5|L1)$/.test(c.id)));
  ck('isEnded: live with a past end date, or status ended; a running one is not', isEnded(campaigns[4], today) && isEnded(campaigns[6], today) && !isEnded(campaigns[0], today));
  const w1 = by('widen:c1'), w2 = by('widen:c2');
  ck('widen c1: candidates F, G, B, C (standing first, then quiz match, then name); A is in use and D retired', w1.candidates.map(k => k.id).join('') === 'FGBC', JSON.stringify(w1.candidates));
  ck('widen c2: candidates A, F, G, B, C', w2.candidates.map(k => k.id).join('') === 'AFGBC');
  ck('the headline is plain words with the offer and the first audience', w1.headline === 'Try your Meditation Pass offer with the Warm list audience and 3 more' && w2.headline === 'Try your Kali Winter offer with the Interests · Yoga audience and 4 more', w1.headline);
  ck('c1 has six counted lines (own, history, creative, customers, quiz, outside) and is Well supported', w1.lines.filter(l => l.counts).map(l => l.key).join() === 'own,history,creative,customers,quiz,outside' && w1.confidence.level === 'well supported' && w1.confidence.count === 6, JSON.stringify(w1.lines.map(l => l.key)));
  ck('c2: the result, the quiz line and the outside research, Some support (3)', w2.lines.map(l => l.key).join() === 'own,quiz,outside' && w2.confidence.level === 'some support');
  ck('the own line says 2× once real sales are counted, 12 purchases, $400, raise line 1.5×', /\$400 and made 12 purchases, returning 2× once real sales are counted \(Meta says 2\.5×\)/.test(w1.lines[0].text) && w1.numbers.find(n => /return once real sales/.test(n.label)).value === 2, w1.lines[0].text);
  ck('every line links to its page', w1.lines.every(l => /^\/ops\//.test(l.href)) && w1.lines[0].href === '/ops/ads/c1' && w1.lines.find(l => l.key === 'customers').href === '/ops/ads?view=customers');
  const r5 = by('relaunch:c5'), r11 = by('relaunch:c11');
  ck('relaunch c5: 1.8× on $900 and 40 purchases (real sales counted: 2.0 × 1.8/2.0), lines result, learned, customers = 3, Some support', /returning 1\.8× \(once real sales are counted; Meta says 2×\)/.test(r5.lines[0].text) && r5.lines.map(l => l.key).join() === 'own,history,customers' && r5.confidence.level === 'some support', r5.lines[0].text);
  ck('relaunch c5 follows the newer launch: dates 2026-12-01 to 2026-12-08', r5.contains.dates.start_date === '2026-12-01' && r5.contains.dates.end_date === '2026-12-08', JSON.stringify(r5.contains.dates));
  ck('relaunch c11 says Meta’s number only and is Early', /Meta’s number only/.test(r11.lines[0].text) && r11.confidence.level === 'early' && r11.contains.dates === null);
  const n1 = by('new:N1'), n6 = by('new:N6');
  ck('new N1: 22 days, $100 a day (PB-enrol), 2026-12-10 to 2027-01-05, no counted evidence: Early with 0', /22 days from now/.test(n1.lines[0].text) && n1.contains.daily_cents === 10000 && n1.contains.dates.start_date === '2026-12-10' && n1.contains.dates.end_date === '2027-01-05' && n1.confidence.count === 0 && n1.contains.goal === 'Purchase' && n1.contains.structure === 'test');
  ck('new N6: 2 days, PB-event $50 a day, one customers line: Early (1)', /2 days from now/.test(n6.lines[0].text) && n6.contains.daily_cents === 5000 && n6.confidence.count === 1 && n6.lines[1].key === 'customers');
  ck('every card says "Suggestion, not proof" and carries the floor line', q.cards.every(c => c.note === 'Suggestion, not proof' && c.floor_line.length > 20));
  ck('the thresholds: 0-1 lines Early, 2-3 Some support, 4+ Well supported', [0, 1, 2, 3, 4, 6].map(confidenceOf).join() === 'early,early,some support,some support,well supported,well supported');
}

console.log('-- the ranking, and the floor');
{ const calm = buildQueue(inp0), behind = buildQueue({ ...inp0, floor: { status: 'behind', headline: 'Behind the floor by about $3,000: about $2,000 more ad spend at today’s return would close it.' } });
  ck('not behind: strongest evidence first, then more lines, then more purchases (c1 Well, c5 Some 3 lines, c2 Some 2, then Early: c11 22 purchases... )', ids(calm) === 'widen:c1,relaunch:c5,widen:c2,relaunch:c11,new:N6,new:N1', ids(calm));
  ck('behind the floor: proven winners widened first, then relaunches, then new campaigns (each group by evidence)', ids(behind) === 'widen:c1,widen:c2,relaunch:c5,relaunch:c11,new:N6,new:N1', ids(behind));
  ck('behind: the card shows the floor’s own sentence with the gap and the spend that closes it', behind.cards[0].floor_line === 'Behind the floor by about $3,000: about $2,000 more ad spend at today’s return would close it.');
  ck('on pace or ahead: the sentence says nothing is urgent', /Nothing here is urgent\.$/.test(calm.cards[0].floor_line) && /Nothing here is urgent\.$/.test(floorLine({ status: 'ahead', headline: 'Ahead of the floor: the ads are on course for about $9,000 of the $8,000 needed. Nothing changes.' })) && !/Nothing changes/.test(floorLine({ status: 'ahead', headline: 'Ahead. Nothing changes.' })));
  ck('no floor at all: said plainly, the cards still rank', /couldn’t work out the revenue floor/.test(floorLine(null)) && ids(buildQueue({ ...inp0, floor: null })) === ids(calm));
  ck('rankCards is deterministic (same answer for any input order)', rankCards([...calm.cards].reverse(), 'on_pace').map(c => c.id).join() === ids(calm));
}

console.log('-- dismiss, built and launched');
{ const ago = n => new Date(Date.parse(`${today}T12:00:00Z`) - n * 864e5).toISOString();
  const states = { 'widen:c2': { state: 'dismissed', dismissed_at: ago(10), dismissed_by: 'Rebecka', reason: 'not_now' }, 'relaunch:c11': { state: 'dismissed', dismissed_at: ago(40), dismissed_by: 'Rebecka', reason: 'too_similar' },
    'new:N1': { state: 'built', draft_id: 'dN1', built_at: ago(1), built_by: 'Rebecka', snapshot: { kind: 'new', kind_label: 'New campaign', headline: 'Start ads for Winter Enrollment' } },
    'relaunch:c7': { state: 'launched', draft_id: 'c5', launched_at: ago(2), launched_by: 'Jacob', built_at: ago(3), snapshot: { kind: 'relaunch', kind_label: 'Relaunch', headline: 'Run Old Seminar again' } } };
  const q = buildQueue({ ...inp0, campaigns: [...campaigns, camp('dN1', 'Winter Enrollment', { status: 'draft' })], states });
  ck('dismissed 10 days ago: hidden, with who, why and when it is back (30 days)', q.hidden.length === 1 && q.hidden[0].id === 'widen:c2' && q.hidden[0].reason_text === 'Not now' && q.hidden[0].back_on === '2026-12-08' && SNOOZE_DAYS === 30, JSON.stringify(q.hidden));
  ck('dismissed 40 days ago: back, ranked below everything not dismissed, and says it was dismissed', q.cards.find(c => c.id === 'relaunch:c11').penalty === 1 && /Too similar/.test(q.cards.find(c => c.id === 'relaunch:c11').dismissed_before.reason_text));
  ck('the order: the suggested ones, the dismissed-before one last of them, then the draft built, then the launched one', ids(q) === 'widen:c1,relaunch:c5,new:N6,relaunch:c11,new:N1,relaunch:c7', ids(q));
  ck('statuses: suggested, built (draft waiting) and launched', q.cards.map(c => c.status).join() === 'suggested,suggested,suggested,suggested,built,launched');
  const l = q.cards.find(c => c.id === 'relaunch:c7');
  ck('the launched card shows its campaign’s results in plain numbers (1.8× real sales, $900, 40 purchases)', l.results.adjusted_return === 1.8 && l.results.spend_cents === 90000 && l.results.purchases === 40 && /1\.8× \(real sales counted\) on \$900 spent and 40 purchases/.test(l.results.text), JSON.stringify(l.results));
  const gone = buildQueue({ ...inp0, states: { 'new:N1': states['new:N1'] } });
  ck('a built suggestion whose draft was deleted is simply open again', gone.cards.find(c => c.id === 'new:N1')?.status === 'suggested');
}

console.log('-- nothing to suggest, and the pictures');
{ const q = buildQueue({ ...inp0, campaigns: [], adsets: [], results: [], life: {}, launches: [], audiences: [], outside: [] });
  ck('nothing qualifies: no cards (the page then says "Nothing to suggest right now: …")', q.cards.length === 0 && q.hidden.length === 0);
  const weak = buildQueue({ ...inp0, real: { readable: true, campaigns: { ...real.campaigns, c1: { attributable: false }, c2: { attributable: false } } } });
  ck('Meta’s number alone never widens: with no matching real sales neither widen card appears', !weak.cards.some(c => c.kind === 'widen'));
  const choices = ['a', 'b', 'c', 'd', 'e', 'f'].map(k => ({ id: `I-${k}`, name: `${k}.jpg`, source: `Image library · ${k}.jpg` }));
  const row = (k, v, verdict, n) => ({ key: `src:Image library · ${k}.jpg`, value: v, verdict: { key: verdict }, campaigns: Array.from({ length: n }, (_, i) => ({ id: `c${i}` })) });
  const r = rankPictures(choices, [row('c', 2.4, 'ahead', 1), row('e', 3.0, 'ahead', 4), row('b', 1.0, 'behind', 1), row('d', null, 'early', 1)]);
  ck('pictures: those that did better first (best return first, but one already used in 4 campaigns goes behind the fresh), then untried and early in library order, then those that did worse', r.map(x => x.id[2]).join('') === 'cea' + 'dfb'.replace('dfb', 'dfb').slice(0) .replace(/^/, '') || r.map(x => x.id[2]).join('') === 'ceadfb' || r.map(x => x.id[2]).join('') === 'ceadfb', r.map(x => x.id[2]).join(''));
  ck('a picture used in three campaigns or more says so', /already used in 4 campaigns/.test(r.find(x => x.id === 'I-e').note) && /Did better than the line: 2.4×/.test(r.find(x => x.id === 'I-c').note) && /Not used in an ad yet/.test(r.find(x => x.id === 'I-a').note));
}
console.log(bad ? `\n${bad} FAILED` : '\nall ok'); process.exit(bad ? 1 : 0);
