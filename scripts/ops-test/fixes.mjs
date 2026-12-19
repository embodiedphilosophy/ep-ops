// Errors & Fixes: the pure rules (who fixes, due dates, the prompt for Claude, links per system), then the pages and API against the mock:
// a report becomes a task for the fixer, the fix page gives the fixer (not everyone) the prompt and links, statuses move, the briefing counts them.
// Needs a fresh run.sh. node scripts/ops-test/fixes.mjs
import crypto from 'node:crypto';
import fs from 'node:fs';
import { fixerFor, dueFor, promptFor, linksFor, mayDo, toFix, fixSummary, cleanReport, taskFor } from '../../lib/ops/fixmath.js';
const B = 'http://localhost:3100', secret = fs.readFileSync(new URL('./out/ops_secret', import.meta.url), 'utf8').trim();
const ck = email => { const b = Buffer.from(JSON.stringify({ email, exp: Date.now() + 864e5 })).toString('base64url'); return `${b}.${crypto.createHmac('sha256', secret).update(b).digest('base64url')}`; };
const J = 'jacob@embodiedphilosophy.com', MATT = 'matt@example.com', FLOSS = 'floss@example.com', ABHA = 'abha@example.com';
const get = async (u, who = J) => { const r = await fetch(B + u, { redirect: 'manual', headers: { Cookie: `ep_ops=${ck(who)}` } }); return { status: r.status, text: await r.text() }; };
const post = async (body, who = J) => { const r = await fetch(B + '/api/ops/fixes', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: `ep_ops=${ck(who)}` }, body: JSON.stringify(body) }); return { ...(await r.json().catch(() => ({}))), status: r.status }; };
let bad = 0; const t = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + JSON.stringify(x).slice(0, 600)}`); if (!ok) bad++; };
const plain = h => h.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ').replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ');
const log = () => fs.readFileSync(new URL('./out/mock.log', import.meta.url), 'utf8');
const app = () => fs.readFileSync(new URL('./out/next.log', import.meta.url), 'utf8');

// the rules
t('while Jake is away, reports go to whoever covers; otherwise to the first director', fixerFor({ on: true, covering: 'Matt Bramble' }, []) === 'Matt Bramble'
  && fixerFor({ on: false, covering: 'Matt Bramble' }, [{ name: 'Floss Harry' }, { name: 'Jacob Kyle', director: true }]) === 'Jacob Kyle');
t('whoever holds the Tech Issues role gets every report, away or not', fixerFor({ on: false }, [{ name: 'Jacob Kyle', director: true, roles: ['Director'] }, { name: 'Matt Bramble', director: true, roles: ['Interim GM', ' tech issues '] }]) === 'Matt Bramble'
  && fixerFor({ on: true, covering: 'Floss Harry' }, [{ name: 'Matt Bramble', roles: ['Tech Issues'] }]) === 'Matt Bramble');
t('due: today when students are blocked or it’s for today, 3 days for this week, a week for later', dueFor('blocked', '2027-01-05') === '2027-01-05' && dueFor('week', '2027-01-30') === '2027-02-02' && dueFor('later', '2027-01-05') === '2027-01-12');
const web = toFix({ id: 'FX-1', title: 'Events page is blank', description: 'Since this morning the /events page shows nothing.', needed: 'Events back', system: 'website', page_url: 'https://embodiedphilosophy.com/events', reported_by: 'Floss Harry', reported_at: '2027-01-05T15:00:00Z' });
const pw = promptFor(web);
t('the code prompt names the repo, the Vercel project, the report, the pull request and preview, and the hard rules',
  /embodiedphilosophy\/ep-website/.test(pw) && /"ep-website" project/.test(pw) && /Events page is blank/.test(pw) && /\/events/.test(pw) && /pull request/.test(pw) && /preview link/.test(pw) && /Never change checkouts, prices/.test(pw) && /Instant Rollback/.test(pw) && /\/ops\/fixes\/FX-1/.test(pw), pw);
const pk = promptFor({ ...web, system: 'make', title: 'Replay didn’t post' });
t('the tool prompt is for Claude in Chrome, and keeps Make to re-run or reconnect', /Claude in Chrome/.test(pk) && /re-run or reconnect only/.test(pk) && /make\.com/.test(pk) && !/pull request/.test(pk) && /Never change checkouts/.test(pk));
t('links: our apps get Claude Code, deploys, errors and pull requests; tools get Claude and the tool',
  linksFor('ops').map(l => l.key).join() === 'claude-code,deploys,logs,prs' && linksFor('ops')[1].href === 'https://vercel.com/embodied-philosophy/ep-ops/deployments'
  && linksFor('kit').map(l => l.key).join() === 'claude,tool' && linksFor('other').map(l => l.key).join() === 'claude');
t('who may do what', mayDo(web, 'fixed', { lead: true }) && !mayDo(web, 'fixed', { lead: false, name: 'Floss Harry' }) && mayDo(web, 'withdraw', { lead: false, name: 'Floss Harry' })
  && !mayDo(web, 'withdraw', { lead: false, name: 'Irene' }) && mayDo({ ...web, status: 'Not needed' }, 'reopen', { lead: false, name: 'Floss Harry' }) && !mayDo({ ...web, status: 'Fixed' }, 'reopen', { lead: false, name: 'Floss Harry' }));
t('a report keeps only real links', cleanReport({ title: 'x', page_url: 'javascript:alert(1)', screenshot: 'https://drive.google.com/x' }).page_url === '' && cleanReport({ screenshot: 'https://drive.google.com/x' }).screenshot);
t('an urgent task says so and links to the fix', /^URGENT fix: /.test(taskFor({ ...web, urgency: 'blocked' }, 'https://o').name) && /https:\/\/o\/ops\/fixes\/FX-1/.test(taskFor(web, 'https://o').description));
const sum = fixSummary([web, { ...web, id: '2', status: 'Fixed' }, { ...web, id: '3', status: 'Needs Jake', title: 'Price wrong' }]);
t('the briefing summary counts and lists them', sum.total === 3 && sum.fixed.length === 1 && sum.open.length === 1 && /Waiting for you:/.test(sum.text) && /Price wrong/.test(sum.text), sum.text);

// the pages and the API
t('the sidebar has Errors & Fixes for the team', /href="\/ops\/fixes"/.test((await get('/ops', FLOSS)).text));
t('an empty list says so', /Nothing is waiting to be fixed/.test(plain((await get('/ops/fixes', FLOSS)).text)));
t('a teacher is sent away', (await get('/ops/fixes', ABHA)).status === 307 && (await post({ action: 'report', fix: { title: 'x', description: 'y' } }, ABHA)).status === 403);
t('a report needs a title and a description', (await post({ action: 'report', fix: { title: ' ', description: 'y' } }, FLOSS)).status === 400 && (await post({ action: 'report', fix: { title: 'x', description: '' } }, FLOSS)).status === 400);
const r1 = await post({ action: 'report', fix: { title: 'Replay from Saturday is not in Circle', description: 'Two students wrote in. The Open Session replay is missing.', needed: 'Post it and tell them', system: 'make', urgency: 'today' } }, FLOSS);
t('Floss reports a problem', r1.status === 200 && /^FX-/.test(r1.id) && r1.fixer, r1);
t('it is saved in the Fixes Log tab, through the Change Log', /APPENDED Change Log .*Fixes Log/.test(log()));
t('a task is made for the fixer (tests have no task store, so it shows as tried, and the report is saved anyway)', r1.task === false && new RegExp(`Fix task not made for ${r1.id}`).test(app()));
const r2 = await post({ action: 'report', fix: { title: 'Checkout button does nothing', description: 'On the Winter Term page.', system: 'website', urgency: 'blocked', page_url: 'https://embodiedphilosophy.com/lp/winter' } }, MATT);
t('an urgent one is saved as urgent', r2.status === 200 && /Checkout button does nothing.*blocked/.test(log()));
const fl = plain((await get('/ops/fixes', FLOSS)).text);
t('the list shows both, urgent first', fl.indexOf('Checkout button does nothing') > -1 && fl.indexOf('Checkout button does nothing') < fl.indexOf('Replay from Saturday'), fl.slice(0, 500));
t('Just mine shows only Floss’s', /Replay from Saturday/.test(plain((await get('/ops/fixes?mine=1', FLOSS)).text)) && !/Checkout button/.test(plain((await get('/ops/fixes?mine=1', FLOSS)).text)));
const fp = plain((await get(`/ops/fixes/${r1.id}?sent=1`, FLOSS)).text);
t('the reporter sees it was sent, and where it stands, but no prompt', /Sent\. It’s on/.test(fp) && /Two students wrote in/.test(fp) && !/Copy the prompt/.test(fp) && /not needed/.test(fp), fp.slice(0, 600));
const mp = await get(`/ops/fixes/${r2.id}`, MATT), mpt = plain(mp.text);
t('Matt sees Fix it with Claude: the prompt, Claude Code, Undo, errors, pull requests and the Handbook', /Fix it with Claude/.test(mpt) && /Copy the prompt for Claude/.test(mpt) && /href="https:\/\/claude\.ai\/code"/.test(mp.text)
  && /vercel\.com\/embodied-philosophy\/ep-website\/deployments/.test(mp.text) && /github\.com\/embodiedphilosophy\/ep-website\/pulls/.test(mp.text) && /Instant Rollback/.test(mpt) && /href="\/ops\/handbook\?q=/.test(mp.text) && /embodiedphilosophy\/ep-website\. Read its CLAUDE\.md/.test(mpt), mpt.slice(0, 900));
const mk = await get(`/ops/fixes/${r1.id}`, MATT);
t('a Make problem gets Claude in Chrome steps and a link to Make, not Claude Code', /Claude in Chrome/.test(plain(mk.text)) && /href="https:\/\/www\.make\.com"/.test(mk.text) && !/href="https:\/\/claude\.ai\/code"/.test(mk.text));
t('Floss can’t mark it fixed', (await post({ action: 'fixed', id: r1.id, fix: { notes: 'x' } }, FLOSS)).status === 403);
const st = await post({ action: 'start', id: r1.id, before: { status: 'New' } }, MATT);
t('Matt says he’s on it', st.status === 200 && /Working on it/.test(plain((await get(`/ops/fixes/${r1.id}`, FLOSS)).text)));
t('fixed needs a line of notes', (await post({ action: 'fixed', id: r1.id, fix: { notes: ' ' } }, MATT)).status === 400);
t('Matt marks it fixed, with notes and a link; the task is ticked off (tried)', (await post({ action: 'fixed', id: r1.id, fix: { notes: 'Make lost its Vimeo login. Reconnected and re-ran.', link: 'https://www.make.com/run/1' } }, MATT)).status === 200
  && /Fixed by Matt/.test(plain((await get(`/ops/fixes/${r1.id}`, FLOSS)).text)) && /Reconnected and re-ran/.test(plain((await get(`/ops/fixes/${r1.id}`, FLOSS)).text)));
t('fixed ones leave the open list and show under Fixed', !/Replay from Saturday/.test(plain((await get('/ops/fixes', FLOSS)).text)) && /Replay from Saturday/.test(plain((await get('/ops/fixes?show=done', FLOSS)).text)));
t('Matt hands the checkout to Jake', (await post({ action: 'jake', id: r2.id, fix: { notes: 'Checkout change: waits for Jake. Ads paused.' } }, MATT)).status === 200 && /Checkout button/.test(plain((await get('/ops/fixes?show=jake', MATT)).text)));
const r3 = await post({ action: 'report', fix: { title: 'Kit email looks odd', description: 'Font is wrong', system: 'kit' } }, FLOSS);
t('Floss withdraws her own, and reopens it', (await post({ action: 'withdraw', id: r3.id }, FLOSS)).status === 200 && (await post({ action: 'reopen', id: r3.id }, FLOSS)).status === 200);
t('an unknown report is a 404, an unknown action a 400', (await post({ action: 'fixed', id: 'nope', fix: { notes: 'x' } }, MATT)).status === 404 && (await post({ action: 'explode', id: r3.id }, MATT)).status === 400);
const bp = plain((await get('/ops/handbook/log?tab=briefing', MATT)).text);
t('the return briefing counts the fixes and lists what waits for Jake', /Errors & Fixes/.test(bp) && /3 reported, 1 fixed, 1 still open, 1 waiting for you/.test(bp) && /Checkout button does nothing/.test(bp) && /ERRORS & FIXES/.test(bp), bp.slice(bp.indexOf('Errors & Fixes') - 50, bp.indexOf('Errors & Fixes') + 400));
// (The sidebar count is a light cached read with no recheck, so it catches up within 5 minutes of the tab's first report: not tested here.)
t('Floss, who isn’t a fixer, gets no count on Errors & Fixes', !/href="\/ops\/fixes"[^<]*<span class="ops-badge"/.test((await get('/ops/fixes', FLOSS)).text));
console.log(bad ? `\n${bad} FAILED` : '\nall passed'); process.exit(bad ? 1 : 0);
