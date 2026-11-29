// Ads › Suggestions at API level (needs the app on :3100 started by ads-suggestions.sh). node ads-suggestions-api.mjs a | d | c
//   a  Meta key set, the safety switch ON at the Meta mock only (MOCK_ADS=live), the jobs live, a drafting key. Campaigns are built THROUGH THE APP and the Meta mock answers their results (the same every time):
//        a strong Advantage+ campaign ("Meditation Pass"; the mock gives it 2.4× on every dollar; real sales tagged for it say 2.0×), a weak targeting test (about 1.18×), and a strong Advantage+ whose
//        dates are over ("Cyber Weekend": a finished campaign, Meta's number only), plus three launches: one starting soon with no campaign, one far away, one the weak campaign belongs to.
//        BY HAND: the mock's day D (1..7 days ago) spends (10 + D mod 3) dollars on an Advantage+ ad set (ROAS 2.4) and every day buys round(2.4 × spend / 20) = 1 purchase, so a campaign with the whole week
//        in the 14 day window has spent $77 over 7 purchases and returned 2.4× on Meta's number. The checks compare every figure on a card with the same numbers Room to widen and the campaign page show.
//   d  the safety switch OFF, no drafting key (MOCK_ADS=dry MOCK_NOKEY=1): the draft is built with placeholders; Launch is blocked, then Launch records only and Meta sees no write.
//   c  the database out of use (MOCK_DBFAIL=quota): a plain reason, nothing breaks.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PHASE = process.argv[2] || 'a', B = 'http://localhost:3100', MOCK = 'http://localhost:4555', META = 'http://localhost:4556';
const here = path.dirname(fileURLToPath(import.meta.url));
const cookie = who => execFileSync('node', [path.join(here, 'cookie.mjs'), who]).toString().trim();
const DIR = fs.readFileSync(path.join(here, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
const CRON = { Authorization: `Bearer ${process.env.CRON_SECRET || 'mock-cron-secret'}` };
let bad = 0, good = 0;
const ck = (n, c, x = '') => { if (c) { good++; console.log('ok  ', n); } else { bad++; console.log('FAIL', n, x); } };
const call = async (method, url, c = DIR, body, headers = {}) => { const r = await fetch(B + url, { method, redirect: 'manual', headers: { Cookie: `ep_ops=${c}`, ...headers, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }); const text = await r.text(); let j = {}; try { j = JSON.parse(text); } catch {} return { status: r.status, j, text }; };
const get = (u, c) => call('GET', u, c), post = (b, c) => call('POST', '/api/ops/ads', c, b), sug = (b, c) => call('POST', '/api/ops/ads-suggestions', c, b), launchPost = b => call('POST', '/api/ops/email/launches', DIR, b);
const cron = u => fetch(B + u, { headers: CRON }).then(async r => ({ status: r.status, j: await r.json().catch(() => ({})) }));
const meta = async (q = '') => (await fetch(`${META}/__log${q}`)).json(), writes = async () => (await meta()).requests.filter(r => r.write), mode = q => fetch(`${META}/__mode?${q}`);
const nyToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
const addD = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const T = nyToday();
const addCoursePage = () => fetch(`${MOCK}/v4/spreadsheets/mock-sheet/values/${encodeURIComponent("'Course Pages'!A1")}:append`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ values: [['E034', 'kali-winter', 'SS', '', 'Kali Winter', 'Eight Wednesdays with the goddess who wears time as a garland.', 'Study the tradition with practice and live sessions every week.', '', '', 'For anyone drawn to the tradition.']] }) });
async function makeLaunch(name, dates, extra = {}) {
  const r = await launchPost({ action: 'create', confirm: true, name, kind: 'Enrollment', event_id: 'E034', playbook_id: 'PB-enrol', dates, landing_url: 'http://localhost:4555/site/lp/kali', audience: { include: [], exclude: [] }, make_drafts: false,
    steps: [['Doors open', dates.open || dates.event], ['One week left', addD(dates.open || dates.event, 6)], ['Last day', addD(dates.open || dates.event, 12)]].map(([step, date]) => ({ type: 'email', step, date, time: '09:00' })), ...extra });
  if (!r.j.id) console.log('launch create failed', r.status, JSON.stringify(r.j)); return r.j.id;
}
async function writeEmails(lid) {
  const items = (await get(`/api/ops/email/launches?id=${lid}`)).j.items.filter(i => i.lane === 'email').sort((a, b) => a.date.localeCompare(b.date));
  const texts = ['Eight Wednesdays with the goddess who wears time as a garland. Winter Term begins soon.', 'One week left to join the Kali seminar. Study the tradition with Tova Olsson and Nataraj, with practice and live sessions every week.', 'The last day to enrol is near. Doors close at midnight and the seminar begins the next morning.'];
  for (const [i, it] of items.entries()) await call('POST', '/api/ops/email/plan', DIR, { action: 'save', id: it.key, changes: { blocks: [{ type: 'text', text: texts[i] }] } });
}
const tree = async (id, q = '') => (await get(`/api/ops/ads?id=${id}${q}`)).j;
async function realCopy(cid) { const t = await tree(cid); for (const s of t.copysets.filter(x => x.is_placeholder)) await post({ action: 'editCopy', id: cid, copy_id: s.id, main_text: `Words for set ${s.position} about the seminar.`, headline: `Set ${s.position}` }); }
async function goLive(cid) { await realCopy(cid); const a = await post({ action: 'sendToMeta', id: cid, confirm: true }), b = await post({ action: 'start', id: cid, confirm: true }); return a.status === 200 && b.status === 200; }
async function campaignFor(name, dates, { structure, daily, live = true, goal = 'Purchase' }) {
  const lid = await makeLaunch(name, dates); await writeEmails(lid);
  const made = await post({ action: 'saveSwitch', launch_id: lid, on: true, goal, structure, daily_cents: daily }); const cid = made.j.campaign.id;
  if (live) ck(`${name}: sent and started`, await goLive(cid)); return { lid, cid };
}
const list = async (c = DIR) => (await get('/api/ops/ads-suggestions', c)).j;
const byId = (j, id) => (j.cards || []).find(c => c.id === id);
const png = () => fs.readFileSync(path.join(here, 'out/upload-test.png')).toString('base64');

(async () => {
  await fetch(`${META}/__reset`); await fetch(`${MOCK}/__sales?reset=1`); await fetch(`${MOCK}/__why?mode=good`);
  const rb = cookie('rebecka@example.com');

  console.log('-- who may use it');
  for (const [who, email, want] of [['director', null, 200], ['Rebecka (Ads role)', 'rebecka@example.com', 200], ['Floss', 'floss@example.com', 403], ['Irene', 'irene@example.com', 403], ['Ichha', 'ichha@example.com', 403], ['Carolyn', 'carolyn@example.com', 403], ['Stephanie', 'stephanie@example.com', 403], ['a teacher', 'abha@example.com', 403]]) {
    const c = email ? cookie(email) : DIR, pg = await get('/ops/ads?view=suggestions', c);
    ck(`${who}: the API answers ${want} and a build is ${want === 200 ? 'refused only for a missing confirm' : '403'}`, (await get('/api/ops/ads-suggestions', c)).status === want && (await sug({ action: 'build', id: 'widen:x' }, c)).status === (want === 200 ? 400 : 403));
    ck(`${who}: the Suggestions page ${want === 200 ? 'opens with its tab' : 'is not shown'}`, want === 200 ? pg.status === 200 && />Suggestions</.test(pg.text) : pg.status !== 200);
    if (want === 403) ck(`${who}: the launch, note and dismiss doors are shut`, [(await post({ action: 'launch', id: 'cmp_x', confirm: true }, c)).status, (await post({ action: 'reviewNote', id: 'cmp_x', text: 'hello there' }, c)).status, (await sug({ action: 'dismiss', id: 'new:L1' }, c)).status].every(s => s === 403));
  }

  if (PHASE === 'c') {
    const j = await list();
    ck('database out: the answer is still a 200 with a plain reason, no cards and no crash', j.ok === false && j.db === false && /database|quota|storage|connect/i.test(j.reason) && j.cards.length === 0, JSON.stringify(j).slice(0, 200));
    const pg = await get('/ops/ads?view=suggestions'); ck('the page opens (it explains itself when it loads)', pg.status === 200);
    ck('a build says it couldn’t, in plain words, and changes nothing', (await sug({ action: 'build', id: 'new:L9', confirm: true })).status >= 400 && (await writes()).length === 0);
    return finish();
  }

  if (PHASE === 'd') {
    await addCoursePage();
    const NEAR = { open: addD(T, 21), close: addD(T, 40), term: addD(T, 41) }, U = await makeLaunch('Spring Intensive', NEAR); await writeEmails(U);
    const j = await list();
    ck('one card: a new campaign for the launch that starts soon', j.cards.length === 1 && j.cards[0].id === `new:${U}`, JSON.stringify(j.cards.map(c => c.id)));
    await fetch(`${META}/__log?reset=1`);
    const b = await sug({ action: 'build', id: `new:${U}`, confirm: true }), D = b.j.id, t = await tree(D, '&checks=1');
    ck('no drafting key: the draft is built and every copy set is a placeholder (nothing invented)', b.status === 200 && t.copysets.length === 5 && t.copysets.every(x => x.is_placeholder) && t.mode !== 'live');
    ck('the card’s why is the plain sentence the code wrote (no model, no key)', !(await list()).cards[0].why_worded);
    let ln = await post({ action: 'launch', id: D, confirm: true });
    ck('placeholders left in the copy block Launch, in plain words', ln.status === 409 && ln.j.step === 'check' && /placeholders/.test(ln.j.error), JSON.stringify(ln.j));
    await realCopy(D);
    const sv = await post({ action: 'saveDraft', id: D });
    ck('"Save as paused draft" makes no Meta call and says so', sv.status === 200 && /Nothing was sent to Meta/.test(sv.j.message) && (await writes()).length === 0);
    ln = await post({ action: 'launch', id: D, confirm: true }); const t2 = await tree(D);
    ck('Launch with live changes off records only, and says exactly that', ln.status === 200 && ln.j.dryRun === true && ln.j.message === 'Recorded only: Meta wasn’t changed because live changes are off.', JSON.stringify(ln.j));
    ck('Meta saw NO write at all, and the draft is still a draft', (await writes()).length === 0 && t2.campaign.status === 'draft');
    ck('the history records the press as recorded only, with who', t2.actions.some(a => a.kind === 'launch' && a.dry_run === true && a.by));
    ck('the suggestion is still "Draft built", not Launched', (await list()).cards[0].status === 'built');
    return finish();
  }

  console.log('-- nothing yet: the plain message');
  { const j = await list();
    ck('no campaigns, no launches: no cards and "Nothing to suggest right now: …" with the reasons', j.ok && j.cards.length === 0 && /^Nothing to suggest right now: /.test(j.empty) && /running offer/.test(j.empty), j.empty); }

  await addCoursePage();
  const NEAR = { open: addD(T, 21), close: addD(T, 40), term: addD(T, 41) }, FAR = { event: addD(T, 150) }, PAST = { open: addD(T, -40), close: addD(T, -12) }, SOON = { open: addD(T, 28), close: addD(T, 44), term: addD(T, 45) };
  console.log('-- three campaigns through the app, a library from the weak one, real sales for the strong one');
  const S = await campaignFor('Meditation Pass', SOON, { structure: 'advantage', daily: 4000 });
  const W = await campaignFor('Weak Offer', SOON, { structure: 'test', daily: 10000 });
  const E = await campaignFor('Cyber Weekend', PAST, { structure: 'advantage', daily: 4000 });
  const U = await makeLaunch('Spring Intensive', NEAR); await writeEmails(U);
  const FARL = await makeLaunch('Far Festival', FAR);
  const sync = await cron('/api/ops/ads-sync'); ck('the results sync read the three campaigns', sync.status === 200 && sync.j.campaigns === 3 && sync.j.rows > 0, JSON.stringify(sync.j).slice(0, 200));
  const tag = (await tree(S.cid)).campaign.utm.utm_campaign;
  const tagE = (await tree(E.cid)).campaign.utm.utm_campaign;   // the finished campaign has real sales too: once tagging works, a campaign with none would count as nothing
  for (const tg of [tag, tagE]) for (let k = 1; k <= 3; k++) await fetch(`${MOCK}/__sales?add=kit&utm=${encodeURIComponent(tg)}&count=1&cents=2200&day=${addD(T, -k)}`);
  const watch = await cron('/api/ops/ads-watch'); ck('the safety net read the real sales (Kit)', watch.status === 200, JSON.stringify(watch.j).slice(0, 160));
  const lib = await cron('/api/ops/ads-audiences'); ck('the Audience library job filled the library from the weak campaign', lib.status === 200, JSON.stringify(lib.j).slice(0, 160));
  const library = (await get('/api/ops/ads-library')).j.rows;
  ck('the library has the five audiences the weak test used', library.length === 5, String(library.length));
  const wide = (await get('/api/ops/ads-widen')).j.opportunities;
  const wideS = wide.find(x => x.campaign_id === S.cid);
  ck('Room to widen lists the strong campaign (and the finished one, whose end date it does not look at: the suggestions do)', wide.some(x => x.campaign_id === S.cid) && !wide.some(x => x.campaign_id === W.cid), JSON.stringify(wide.map(w => w.offer)));

  console.log('-- the cards');
  await fetch(`${META}/__log?reset=1`);
  let j = await list();
  ck('exactly three cards: widen the strong one, relaunch the finished one, a new campaign for the launch that starts soon', j.ok && j.cards.map(c => c.id).sort().join() === [`new:${U}`, `relaunch:${E.cid}`, `widen:${S.cid}`].sort().join(), JSON.stringify(j.cards.map(c => c.id)));
  ck('none for the weak campaign, the far launch, or the launches that already have a campaign', !byId(j, `widen:${W.cid}`) && !byId(j, `new:${FARL}`) && !byId(j, `new:${S.lid}`) && !byId(j, `new:${W.lid}`) && !byId(j, `relaunch:${S.cid}`));
  const w = byId(j, `widen:${S.cid}`), rl = byId(j, `relaunch:${E.cid}`), nw = byId(j, `new:${U}`);
  const order = [...library].sort((a, b) => ({ Proven: 0, Promising: 1, 'Not tested': 2 }[a.standing] - { Proven: 0, Promising: 1, 'Not tested': 2 }[b.standing]) || a.name.localeCompare(b.name)).map(a => a.name);
  ck('the widen card’s audiences are the library’s five, standing first then name (an independent sort of the library list)', w.candidates.map(k => k.name).join('|') === order.join('|'), `${w.candidates.map(k => k.name)} vs ${order}`);
  ck('its headline is plain words with the first audience', w.headline === `Try your Meditation Pass offer with the ${order[0]} audience and 4 more`, w.headline);
  ck('its evidence is exactly what Room to widen says (spend, purchases, adjusted return)', w.numbers.some(n => /return once real sales/.test(n.label) && n.value === wideS.adjusted_return) && w.numbers.some(n => /purchases/.test(n.label) && n.value === wideS.purchases) && w.numbers.some(n => /ad spend/.test(n.label) && Math.abs(n.value - wideS.spend_cents / 100) < 0.01));
  ck('by hand: $77 or less of spend (7 days at $10 to $12), at most 7 purchases, and 2× once the $66 of real sales over 3 days ($22 a day, against Meta’s $79.20) are counted: 2.4 × 66/79.2 = 2', wideS.spend_cents <= 7700 && wideS.spend_cents >= 6600 && wideS.purchases <= 7 && wideS.purchases >= 5 && wideS.adjusted_return === 2 && wideS.meta_return === 2.4, JSON.stringify(wideS));
  ck('relaunch: the finished campaign’s whole run: its ad set is the mock’s second (ROAS 1.8), $91 and 7 purchases, and the real sales ($66 over 3 days against Meta’s $70.20) lower it to 1.69×; said in plain words', rl.numbers.some(n => /whole run/.test(n.label) && n.value === 1.69) && /spent \$91 and made 7 purchases, returning 1\.69× \(once real sales are counted; Meta says 1\.8×\)/.test(rl.lines[0].text) && rl.confidence.level === 'early', rl.lines[0].text);
  ck('new: the launch’s dates, the playbook budget for Enrollment ($100 a day), a 5 × 5 test, and one line of evidence (the same program’s last campaign, 2×): Early', nw.contains.daily_cents === 10000 && nw.contains.dates.start_date === NEAR.open && nw.contains.structure === 'test' && nw.confidence.level === 'early' && nw.confidence.count === 1 && nw.lines.some(l => l.key === 'own' && /Last time, “Meditation Pass” returned 2×/.test(l.text)));
  ck('every card has its kind chip, "Suggestion, not proof", a confidence chip and the floor sentence; every evidence line has a link', j.cards.every(c => c.kind_label && c.note === 'Suggestion, not proof' && c.confidence.label && c.floor_line && c.lines.every(l => /^\/ops\//.test(l.href))));
  const fl = (await get('/api/ops/ads-floor')).j.floor;
  const tier = { widen: 0, relaunch: 1, new: 2 }, rank = { early: 0, 'some support': 1, 'well supported': 2 };
  const expect = [...j.cards].sort((a, b) => (fl?.status === 'behind' ? tier[a.kind] - tier[b.kind] : 0) || rank[b.confidence.level] - rank[a.confidence.level] || b.confidence.count - a.confidence.count || b.weight - a.weight || a.id.localeCompare(b.id)).map(c => c.id);
  ck(`the order follows the rules (the floor is ${fl?.status || 'not worked out'})`, j.cards.map(c => c.id).join() === expect.join(), j.cards.map(c => c.id).join());
  ck('the Meta mock saw no write from reading the queue', (await writes()).length === 0);
  ck('the same cards for Rebecka', (await list(rb)).cards.map(c => c.id).join() === j.cards.map(c => c.id).join());

  console.log('-- dismiss and the 30 days');
  ck('a dismissal with a reason hides the card, and says when it is back', (await sug({ action: 'dismiss', id: `new:${U}`, reason: 'wrong_audience' }, rb)).status === 200);
  j = await list(); ck('hidden: not in the list, in the dismissed list with the reason and the day it returns (30 days on)', !byId(j, `new:${U}`) && j.hidden.length === 1 && j.hidden[0].reason_text === 'Wrong audience' && j.hidden[0].back_on === addD(new Date().toISOString().slice(0, 10), 30) || j.hidden[0]?.back_on === addD(T, 30), JSON.stringify(j.hidden));
  ck('"Put it back" restores it', (await sug({ action: 'restore', id: `new:${U}` })).status === 200 && !!byId(await list(), `new:${U}`));
  ck('an unknown id or kind is refused', (await sug({ action: 'dismiss', id: 'evil:../x' })).status === 404);

  console.log('-- "Why" worded by the model, only from verified numbers (the plain sentence stays when it fails)');
  await fetch(`${MOCK}/__anthropic-log?reset=1`);
  for (const [m, wantWords] of [['promise', false], ['number', false], ['uncited', false], ['because', false], ['nowords', false], ['fail', false], ['good', true]]) {
    await fetch(`${MOCK}/__why?mode=${m}`);
    const b = await sug({ action: 'build', id: `widen:${S.cid}`, confirm: true });
    const jj = await list(), c = byId(jj, `widen:${S.cid}`);
    ck(`model answer "${m}": ${wantWords ? 'kept, worded from the numbers' : 'dropped, the plain sentence shows'}`, b.status === 200 && (wantWords ? c.why_worded && /return once real sales/.test(c.why_worded) : !c.why_worded) && c.why.length > 20, JSON.stringify([b.j, c?.why_worded]));
    const d = c.draft_id || b.j.id; await post({ action: 'deleteDraft', id: d });
  }
  { const log = (await (await fetch(`${MOCK}/__anthropic-log`)).json()).map(x => { try { return JSON.parse(JSON.parse(x).messages[0].content); } catch { return {}; } }).filter(x => x.kind === 'suggestion_why');
    ck('the model was asked only for the "why", seven times, with numbers and no address, link or person', log.length === 7 && log.every(x => !/@|https?:|testimonial/i.test(JSON.stringify(x)) && x.metrics.every(m => /^m\d|^n\d/.test(m.id))), String(log.length)); }
  await fetch(`${MOCK}/__why?mode=good`);

  console.log('-- build the draft for the new campaign: real, unsent, from the suggestion');
  ck('a build without the confirm is refused', (await sug({ action: 'build', id: `new:${U}` })).status === 400);
  await fetch(`${META}/__log?reset=1`);
  const bn = await sug({ action: 'build', id: `new:${U}`, confirm: true }); const D = bn.j.id;
  ck('the draft is made', bn.status === 200 && /^cmp_/.test(D), JSON.stringify(bn.j));
  const t = await tree(D, '&checks=1&gallery=1&review=1');
  ck('it is a draft in the system: status draft, a 5 × 5 test, 5 ad sets, 25 ads, five copy sets, five pictures with four crops each', t.campaign.status === 'draft' && t.campaign.structure === 'test' && t.adsets.length === 5 && t.ads.length === 25 && t.copysets.length === 5 && t.creatives.length === 5
    && t.creatives.every(x => ['9:16', '4:5', '1:1', '1.91:1'].every(k => /^data:image/.test(x.images?.[k] || ''))), JSON.stringify({ s: t.campaign.status, a: t.adsets.length, c: t.creatives.map(x => Object.keys(x.images || {}).length) }));
  ck('the budget and dates come from the playbook and the launch ($100 a day over five ad sets, the launch’s open and close dates)', t.total_cents === 10000 && t.campaign.start_date === NEAR.open && t.campaign.end_date === NEAR.close && t.adsets.every(a => a.daily_budget_cents === 2000));
  ck('the audiences come from the library, best fit first, then Meta’s interest search', t.adsets.every(a => a.audience_name) && library.some(a => t.adsets.some(s => s.audience_name === a.name)), JSON.stringify(t.adsets.map(a => a.audience_name)));
  ck('the copy was written from the launch’s own emails and course page (each set has a source)', t.copysets.every(s => s.source_kind !== 'placeholder' && !s.is_placeholder && s.source_ref), JSON.stringify(t.copysets.map(s => s.source_kind)));
  ck('the draft records where it came from: the suggestion id, its evidence lines and floor sentence', t.campaign.meta_settings.suggestion?.id === `new:${U}` && t.campaign.meta_settings.suggestion.lines.length >= 1 && !!t.campaign.meta_settings.suggestion.floor_line && t.campaign.meta_settings.suggestion.built_by);
  ck('the history says it was built from the suggestion', t.actions.some(a => a.kind === 'suggestion_draft'));
  ck('ZERO writes reached Meta while the draft was built', (await writes()).length === 0, JSON.stringify((await writes()).map(x => x.path)));
  ck('the pictures were chosen from the library by the ranking: all different', new Set(t.creatives.map(x => x.source)).size === 5 && t.creatives.every(x => /^(Image library|Course Library cover)/.test(x.source)), JSON.stringify(t.creatives.map(x => x.source)));
  ck('the card moved to "Draft built" and links to the draft', (await list()).cards.find(c => c.id === `new:${U}`)?.status === 'built' && (await list()).cards.find(c => c.id === `new:${U}`).draft_id === D);
  ck('building again gives the same draft, not a second one', (await sug({ action: 'build', id: `new:${U}`, confirm: true })).j.id === D && (await get('/api/ops/ads')).j.campaigns.filter(c => c.launch_id === U).length === 1);
  ck('a built suggestion can’t be dismissed (delete the draft first)', (await sug({ action: 'dismiss', id: `new:${U}` })).status === 409);

  console.log('-- the review page');
  ck('the gallery lists library pictures best first: those that did better, then not tried, then those that did worse; each with a plain note', t.gallery.length >= 6 && t.gallery.every(g => g.id && g.name && g.note) && t.gallery.map(g => g.tier).every((x, i, a) => !i || x >= a[i - 1]), JSON.stringify(t.gallery.slice(0, 4)));
  ck('the check list is there with every line in plain words', t.checks.items.length === 8 && t.checks.items.every(i => i.label.length > 5));
  const c1 = t.copysets[0];
  const e1 = await post({ action: 'editCopy', id: D, copy_id: c1.id, main_text: 'Eight Wednesdays, edited here by hand.', headline: 'An edited headline' });
  let t2 = await tree(D);
  ck('inline copy edit saved and tracked as edited by a person, with the time', e1.status === 200 && t2.copysets[0].main_text === 'Eight Wednesdays, edited here by hand.' && t2.campaign.meta_settings._edited.copy.includes(1) && t2.campaign.meta_settings._edited_by.copy['1'].by && t2.campaign.meta_settings._edited_by.copy['1'].at, JSON.stringify(t2.campaign.meta_settings._edited_by));
  await post({ action: 'editCopy', id: D, copy_id: t2.copysets[1].id, main_text: 'Another edit by someone else.', headline: 'Second' }, rb);
  t2 = await tree(D); ck('another person’s edit is tracked under their own name', t2.campaign.meta_settings._edited_by.copy['2'].by !== t2.campaign.meta_settings._edited_by.copy['1'].by);
  const pick = t.gallery.find(g => !t2.creatives.some(x => x.source.includes(g.name)));
  const sw = await post({ action: 'chooseArt', id: D, creative_id: t2.creatives[2].id, image_id: pick.id });
  t2 = await tree(D); ck('swapping a picture from the gallery cuts it to the four sizes, and notes who', sw.status === 200 && t2.creatives[2].source.includes(pick.name) && ['9:16', '4:5', '1:1', '1.91:1'].every(k => t2.creatives[2].images[k]) && t2.campaign.meta_settings._edited_by.creatives['3'].by);
  const before = t2.creatives[1].images['9:16'];
  const rc = await post({ action: 'recrop', id: D, creative_id: t2.creatives[1].id, focus: 'top' }); t2 = await tree(D);
  ck('adjusting the crop cuts the library picture again (four sizes)', rc.status === 200 && ['9:16', '4:5', '1:1', '1.91:1'].every(k => /^data:image/.test(t2.creatives[1].images[k])), JSON.stringify(rc.j));
  ck('a focus that doesn’t exist is refused in words', (await post({ action: 'recrop', id: D, creative_id: t2.creatives[1].id, focus: 'sideways' })).status === 400);
  await post({ action: 'chooseArt', id: D, creative_id: t2.creatives[3].id, data: png() });
  const up = await post({ action: 'recrop', id: D, creative_id: t2.creatives[3].id, focus: 'top' });
  ck('an uploaded picture can’t be cut again (the original isn’t kept): said plainly, nothing changed', up.status === 400 && /uploaded/.test(up.j.error));
  const n1 = await post({ action: 'reviewNote', id: D, ad: 2, text: 'Please put the offer’s name across the top of this picture.' }), n2 = await post({ action: 'reviewNote', id: D, ad: 0, text: 'Check the dates with Floss.' }, rb);
  t2 = await tree(D);
  ck('notes are saved on the draft with who, when and which ad, and stay for the next editor', n1.status === 200 && n2.status === 200 && t2.campaign.meta_settings.review_notes.length === 2 && t2.campaign.meta_settings.review_notes[0].ad === 2 && t2.campaign.meta_settings.review_notes[0].by && t2.campaign.meta_settings.review_notes[0].at && t2.campaign.meta_settings.review_notes[1].by !== t2.campaign.meta_settings.review_notes[0].by);
  ck('and in the draft’s history', t2.actions.filter(a => a.kind === 'review_note').length === 2);
  ck('a note of a few letters is refused', (await post({ action: 'reviewNote', id: D, text: 'hi' })).status === 400);

  console.log('-- Launch is blocked until the checks pass');
  await post({ action: 'editCopy', id: D, copy_id: t2.copysets[2].id, main_text: '[Main text: from the second email]', headline: '[Headline]' });
  await fetch(`${META}/__log?reset=1`);
  let ln = await post({ action: 'launch', id: D, confirm: true }); const t3 = await tree(D, '&checks=1');
  ck('a placeholder left in the copy blocks Launch with a plain reason, and nothing is sent', ln.status === 409 && ln.j.step === 'check' && /placeholders/.test(ln.j.error) && t3.checks.canStart === false && (await writes()).length === 0, JSON.stringify(ln.j));
  ck('Launch needs the confirm', (await post({ action: 'launch', id: D })).status === 400);
  await post({ action: 'editCopy', id: D, copy_id: t2.copysets[2].id, main_text: 'The third set, with real words again.', headline: 'Third set' });

  console.log('-- Launch: Meta refuses the first step, then the second');
  await mode('rejectWrites=1'); await fetch(`${META}/__log?reset=1`);
  ln = await post({ action: 'launch', id: D, confirm: true }); let t4 = await tree(D);
  ck('step 1 refused: a plain message that nothing started, the draft is exactly as it was', ln.status === 409 && ln.j.step === 'send' && /nothing was started and the draft is as it was/.test(ln.j.error) && t4.campaign.status === 'draft' && t4.adsets.every(a => !a.meta_adset_id), JSON.stringify(ln.j));
  await mode('rejectWrites=0'); await mode('failActivate=1'); await fetch(`${META}/__log?reset=1`);
  ln = await post({ action: 'launch', id: D, confirm: true }); t4 = await tree(D);
  ck('step 2 refused: made in Meta but paused, said plainly, kept as "sent to Meta, paused", nothing spending', ln.status === 409 && ln.j.step === 'start' && /did not finish starting/.test(ln.j.error) && t4.campaign.status === 'sent_paused' && (await writes()).filter(x => x.body?.status === 'ACTIVE').length >= 1, JSON.stringify(ln.j));
  ck('the card says it is waiting, sent to Meta paused', (await list()).cards.find(c => c.id === `new:${U}`).sent_paused === true);

  console.log('-- Launch for real (the switch is on at the mock): send paused, then start, in order');
  await mode('failActivate=0'); await fetch(`${META}/__log?reset=1`);
  ln = await post({ action: 'launch', id: D, confirm: true }); const ws = await writes(), t5 = await tree(D);
  const firstOn = ws.findIndex(x => x.body?.status === 'ACTIVE'), lastCreate = ws.map((x, i) => (x.body?.status === 'ACTIVE' ? -1 : i)).reduce((a, b) => Math.max(a, b), -1);
  ck('Launch finished the job: it started (resuming from the paused campaign, no second send)', ln.status === 200 && ln.j.ok && ln.j.dryRun === false && /Launched/.test(ln.j.message) && t5.campaign.status === 'live', JSON.stringify(ln.j));
  ck('the mock saw only the 31 turn-ons (1 campaign + 5 ad sets + 25 ads), nothing created twice', ws.length === 31 && ws.every(x => x.body?.status === 'ACTIVE') && ws.filter(x => /adimages|campaigns|adsets|ads$|adcreatives/.test(x.path) && x.method === 'POST' && !x.body?.status).length === 0, String(ws.length));
  ck('the Ads action history records who pressed Launch and when', t5.actions.some(a => a.kind === 'launch' && a.by && !a.dry_run));
  ck('its rules were NOT switched on by launching', t5.campaign.rules_on === false);
  ck('the campaign is in Ads › Campaigns', (await get('/api/ops/ads')).j.campaigns.some(c => c.id === D && c.status === 'live'));
  j = await list(); const lc = j.cards.find(c => c.id === `new:${U}`);
  ck('the suggestion moved to Launched with a link to its campaign', lc.status === 'launched' && lc.draft_id === D && lc.launched_by && lc.results.text.length > 10);
  await cron('/api/ops/ads-sync'); j = await list(); const lr = j.cards.find(c => c.id === `new:${U}`).results;
  ck('after the next sync its card shows the campaign’s own results: adjusted return, spend, purchases', lr.spend_cents > 0 && lr.adjusted_return > 0 && lr.purchases >= 0 && /spent/.test(lr.text), JSON.stringify(lr));
  ck('Launch again on a running campaign is refused', (await post({ action: 'launch', id: D, confirm: true })).status === 409);

  console.log('-- a full Launch in one press (relaunch of the finished campaign)');
  const br = await sug({ action: 'build', id: `relaunch:${E.cid}`, confirm: true }), R = br.j.id, tr = await tree(R);
  ck('the relaunch draft is unsent, follows the next launch of the same program (dates from it), keeps the old budget and has fresh copy', br.status === 200 && tr.campaign.status === 'draft' && tr.campaign.meta_settings.relaunched_from.id === E.cid && tr.campaign.start_date === NEAR.open && tr.campaign.meta_settings.suggestion.id === `relaunch:${E.cid}` && tr.total_cents === 4000);
  await post({ action: 'update', id: R, changes: { start_date: '' } });
  ck('without dates, Launch is blocked with the plain reason', (await post({ action: 'launch', id: R, confirm: true })).j.step === 'check');
  await post({ action: 'update', id: R, changes: { start_date: addD(T, 3), end_date: addD(T, 20) } }); await realCopy(R);
  await fetch(`${META}/__log?reset=1`);
  const lr2 = await post({ action: 'launch', id: R, confirm: true }), w2 = await writes(), on = w2.findIndex(x => x.body?.status === 'ACTIVE'), creates = w2.map((x, i) => (x.body?.status === 'ACTIVE' ? -1 : i)).reduce((a, b) => Math.max(a, b), -1);
  ck('one press: created paused (campaign, ad set, creatives, ads, pictures) and only then turned on (1 + 1 + 5), in that order', lr2.status === 200 && lr2.j.dryRun === false && on > creates && w2.filter(x => x.body?.status === 'ACTIVE').length === 7 && w2.filter(x => x.body?.status === 'PAUSED').length >= 7, JSON.stringify(lr2.j) + ` ${on} ${creates}`);
  void firstOn; void lastCreate;
  console.log('-- widen: the draft for the strong offer');
  const bw = await sug({ action: 'build', id: `widen:${S.cid}`, confirm: true }), Wd = bw.j.id, tw = await tree(Wd);
  ck('an unsent draft of the strong campaign (Advantage+) with fresh copy and its pictures; the page says why the audiences were not swapped', bw.status === 200 && tw.campaign.status === 'draft' && tw.campaign.structure === 'advantage' && tw.campaign.meta_settings.suggestion.id === `widen:${S.cid}` && bw.j.notes.some(n => /Advantage\+/.test(n)), JSON.stringify(bw.j.notes));
  ck('no secret and no phone number in any answer', !/mock-ads-token|mock-anthropic-key|\+?\d{3}[-. ]\d{3}[-. ]\d{4}/.test(JSON.stringify(j) + JSON.stringify(tw)));
  const appLog = (() => { try { return fs.readFileSync(path.join(here, 'out/next.log'), 'utf8'); } catch { return ''; } })();
  ck('no key in the app log', !/mock-ads-token|mock-anthropic-key/.test(appLog));
  // what the browser flow starts from: two launches that start soon with no campaign
  for (const n of ['Open Retreat', 'Autumn Pilgrimage']) { const l = await makeLaunch(n, { open: addD(T, n === 'Open Retreat' ? 33 : 36), close: addD(T, 50) }); await writeEmails(l); }
  return finish();
})();

function finish() { console.log(`\n${good} ok, ${bad} failed`); process.exit(bad ? 1 : 0); }
