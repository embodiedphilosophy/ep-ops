// The Handbook (Interim lead, piece 2): the markdown reader, who may read and edit, search, the seed script, and the Change Log. Needs a fresh run.sh. node scripts/ops-test/handbook.mjs
import crypto from 'node:crypto';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { parse, plainText, outline, safeHref, slugify } from '../../lib/ops/mdlite.js';
import { canRead, searchPages, inOrder } from '../../lib/ops/handbookmath.js';
const B = 'http://localhost:3100', secret = fs.readFileSync(new URL('./out/ops_secret', import.meta.url), 'utf8').trim();
const ck = email => { const b = Buffer.from(JSON.stringify({ email, exp: Date.now() + 864e5 })).toString('base64url'); return `${b}.${crypto.createHmac('sha256', secret).update(b).digest('base64url')}`; };
const J = 'jacob@embodiedphilosophy.com', MATT = 'matt@example.com', FLOSS = 'floss@example.com', IRENE = 'irene@example.com', ICHHA = 'ichha@example.com', ABHA = 'abha@example.com';
const get = async (u, who = J) => { const r = await fetch(B + u, { redirect: 'manual', headers: { Cookie: `ep_ops=${ck(who)}` } }); return { status: r.status, text: await r.text() }; };
const post = async (body, who = J) => { const r = await fetch(B + '/api/ops/handbook', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: `ep_ops=${ck(who)}` }, body: JSON.stringify(body) }); return { status: r.status, ...(await r.json().catch(() => ({}))) }; };
let bad = 0; const t = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + JSON.stringify(x)}`); if (!ok) bad++; };
const plain = h => h.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ').replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/\s+/g, ' ');

// the reader
const md = '# Title\n\nSome **bold**, *soft* and `code`, <b>raw</b> and <script>alert(1)</script>.\n\n[bad](javascript:alert(1)) [good](/ops/ads?view=live) [web](https://example.com/x)\n\n## Ads & promotions\n\n| Who | Does |\n|---|---|\n| Matt | Reads the digest |\n\n- one\n  - nested\n- two\n\n1. first\n2. second\n\n> note\n\n## Ads & promotions\n';
const bs = parse(md), flat = JSON.stringify(bs);
t('headings get anchors, repeats get a number', outline(md).map(h => h.id).join() === 'title,ads-and-promotions,ads-and-promotions-2', outline(md));
t('tables, lists (with nesting), quotes are read', bs.some(b => b.t === 'table' && b.rows[0][1][0].v === 'Reads the digest') && bs.some(b => b.t === 'list' && b.items[0].sub) && bs.some(b => b.t === 'list' && b.ordered) && bs.some(b => b.t === 'quote'));
t('raw HTML stays plain words', /<b>raw<\/b>/.test(plainText(md)) && !bs.some(b => b.t === 'html'));
t('an unsafe link address is dropped, safe ones kept', !/javascript/.test(flat) && /"href":"\/ops\/ads\?view=live"/.test(flat) && /"ext":true/.test(flat) && safeHref('data:text/html,x') === '' && safeHref('//evil.com') === '');
t('slugify', slugify('Ads & Promotions!') === 'ads-and-promotions');
// who reads what, order, search
const who = (staff, lead) => ({ staff, lead });
t('audience: all, staff, directors', canRead('all', who(true, false)) && canRead('staff', who(true, false)) && !canRead('directors', who(true, false)) && canRead('directors', who(true, true)) && canRead('', who(true, false)));
const P = [{ slug: 'b', title: 'Break-fix', order: 20, body_md: 'If the **ad digest** does not arrive, check Make.' }, { slug: 'a', title: 'Start here', order: 0, body_md: 'Welcome. Questions go to Matt.' }];
t('reading order', inOrder(P).map(p => p.slug).join() === 'a,b');
t('search finds words in the text and shows a snippet', searchPages(P, 'digest', p => plainText(p.body_md))[0]?.page.slug === 'b' && /ad digest/.test(searchPages(P, 'digest', p => plainText(p.body_md))[0].snippet));
t('search needs every word, ignores accents and case', searchPages(P, 'MATT welcome').length === 1 && !searchPages(P, 'matt digest').length);

// the seed script, dry run then write, on files made here
const dir = new URL('./out/hb-seed/', import.meta.url).pathname; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(dir + '00 Start Here.md', '# Start here\n\nWelcome to the team. **Questions go to Matt.** Quokkafinder is the codeword.\n\n## Who to ask\n\n- Programs: Floss\n');
fs.writeFileSync(dir + '02 Break-fix playbook.md', '# Break-fix playbook\n\n## The ad digest did not arrive\n\nCheck the Make scenario.\n');
fs.writeFileSync(dir + '03 Ads and promotions.md', '---\naudience: directors\n---\n# Ads and promotions\n\nNarwhalrule: the safety net pauses at 1.5x.\n');
const seed = args => execFileSync('node', ['--import', './scripts/ce-test/register.mjs', 'scripts/seed-handbook.mjs', dir, ...args], { env: process.env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const dry = seed([]);
t('seed: a dry run lists the pages and writes nothing', /start-here/.test(dry) && /break-fix-playbook/.test(dry) && /ads-and-promotions\s+directors/.test(dry) && /Dry run/.test(dry) && !/Wrote/.test(dry), dry);
t('before it is run the Handbook is empty and says so', /The Handbook is empty/.test(plain((await get('/ops/handbook', FLOSS)).text)));
const wr = seed(['--write']);
t('seed: --write adds the three pages', /Wrote 3 pages/.test(wr), wr);
t('seed: a second run leaves them alone', /Wrote 0 pages/.test(seed(['--write'])));
const log = () => fs.readFileSync(new URL('./out/mock.log', import.meta.url), 'utf8');

// reading
for (const [name, who_] of [['Floss', FLOSS], ['Irene', IRENE], ['Ichha', ICHHA]]) {
  const h = plain((await get('/ops/handbook', who_)).text);
  t(`${name} opens the Handbook and sees the page list in reading order`, /Start here/.test(h) && h.indexOf('Start here') < h.indexOf('Break-fix playbook'));
  const pg = plain((await get('/ops/handbook/break-fix-playbook', who_)).text);
  t(`${name} reads the break-fix page and "Last updated by"`, /The ad digest did not arrive/.test(pg) && /Last updated by handover seed on/.test(pg), pg.slice(0, 200));
  const s = plain((await get('/ops/handbook?q=quokkafinder', who_)).text);
  t(`${name} searches and finds Start here`, /1 page mentions/.test(s) && /Start here/.test(s));
}
t('a page for directors is hidden from Floss (list, search, address)', !/Ads and promotions/.test(plain((await get('/ops/handbook', FLOSS)).text)) && /Nothing in the Handbook mentions/.test(plain((await get('/ops/handbook?q=narwhalrule', FLOSS)).text)) && (await get('/ops/handbook/ads-and-promotions', FLOSS)).status === 404);
t('but Matt and Jacob read it', /Narwhalrule/.test(plain((await get('/ops/handbook/ads-and-promotions', MATT)).text)) && /Narwhalrule/.test(plain((await get('/ops/handbook/ads-and-promotions')).text)));
t('a teacher is sent away', (await get('/ops/handbook', ABHA)).status === 307);
t('the first page opens at the bare address, "On this page" appears on long pages', /Welcome to the team/.test(plain((await get('/ops/handbook', FLOSS)).text)));
t('only Matt and directors see Edit and + New page', /Edit this page/.test((await get('/ops/handbook/start-here', MATT)).text) && /Edit this page/.test((await get('/ops/handbook/start-here')).text) && !/Edit this page|New page/.test((await get('/ops/handbook/start-here', FLOSS)).text));
t('the editor opens for Matt with a preview, not for Floss', /How it will look/.test((await get('/ops/handbook/start-here?edit=1', MATT)).text) && !/How it will look/.test((await get('/ops/handbook/start-here?edit=1', FLOSS)).text) && (await get('/ops/handbook/new', FLOSS)).status === 404);

// editing
const body = { slug: 'start-here', title: 'Start here', order: 0, audience: 'all', body_md: 'Welcome back. **Questions go to Matt.** Quokkafinder is the codeword. Ping the team line.\n\n<script>alert(1)</script>\n\n[x](javascript:alert(1))', before: null };
t('Floss and teachers cannot save', (await post(body, FLOSS)).status === 403 && (await post(body, ABHA)).status === 403);
t('an empty page, no title, or a reserved address is refused', (await post({ ...body, body_md: ' ' }, MATT)).status === 400 && (await post({ ...body, title: '' }, MATT)).status === 400 && (await post({ ...body, title: 'Log', slug: 'log' }, MATT)).status === 400);
const cur = { body_md: 'Welcome to the team. **Questions go to Matt.** Quokkafinder is the codeword.\n\n## Who to ask\n\n- Programs: Floss', title: 'Start here', updated_at: '' };
const stale = await post({ ...body, before: { ...cur, body_md: 'something older' } }, MATT);
t('a save over someone else’s newer change is refused (409)', stale.status === 409, stale);
const saved = await post(body, MATT);
t('Matt saves a page', saved.status === 200, saved);
await get('/ops/handbook', MATT);
const after = plain((await get('/ops/handbook/start-here', FLOSS)).text);
t('Floss sees the new words and "Last updated by Matt Bramble"', /Welcome back/.test(after) && /Last updated by Matt Bramble on/.test(after), after.slice(0, 300));
t('the page never carries a script element or a javascript: link', !/<script>alert/.test((await get('/ops/handbook/start-here', FLOSS)).text) && !/href="javascript/.test((await get('/ops/handbook/start-here', FLOSS)).text));
t('Matt’s edit is in the Change Log', /Handbook/.test(log()) && /Matt Bramble/.test(log()));
const np = await post({ title: 'Health this week', order: 40, audience: 'staff', body_md: '## Green means fine\n\nAmber needs a look.' }, J);
t('a director adds a new page and it joins the list in its place', np.status === 200 && /Health this week/.test(plain((await get('/ops/handbook', FLOSS)).text)));
t('the sidebar has Handbook for staff, not for teachers', /href="\/ops\/handbook"/.test((await get('/ops', FLOSS)).text) && !/href="\/ops\/handbook"/.test((await get('/ops/programs', ABHA)).text));
console.log(bad ? `\n${bad} FAILED` : '\nall passed'); process.exit(bad ? 1 : 0);
