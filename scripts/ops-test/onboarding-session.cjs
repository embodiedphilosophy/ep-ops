// A talk inside a larger program (Dec 19 2026, Meditation Resolution's shape; the mock's "Test Retreat 2027" and its one lecture, E951):
// the word levels (Every program · Only Test Retreat 2027 · Only the talk), Teaching space (Zoom link and Circle space, each switchable),
// "Your session" (the teacher gives just its title and description, which go onto the schedule and the program's landing page, with their
// bio), the emails previewed as they'll arrive, "They've already confirmed", and sending from Jacob's own Gmail so the reply comes back.
// Fresh run.sh (MOCK_RESEND=1), then `source scripts/ops-test/env.sh`. Mock only.
const { chromium } = require('./pw.cjs');
const crypto = require('crypto'), fs = require('fs');
const O = __dirname + '/out', B = 'http://localhost:3100', J = 'jacob@embodiedphilosophy.com';
const secret = fs.readFileSync(O + '/ops_secret', 'utf8').trim();
const ck = email => { const b = Buffer.from(JSON.stringify({ email, exp: Date.now() + 864e5 })).toString('base64url'); return `${b}.${crypto.createHmac('sha256', secret).update(b).digest('base64url')}`; };
const get = (u, who = J) => fetch(B + u, { headers: { Cookie: `ep_ops=${ck(who)}` } }).then(r => r.json());
const post = (u, body, who = J) => fetch(B + u, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: `ep_ops=${ck(who)}` }, body: JSON.stringify(body) }).then(async r => ({ status: r.status, ...(await r.json().catch(() => ({}))) }));
let fails = 0; const t = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 500)}`); if (!ok) fails++; };
const wait = ms => new Promise(z => setTimeout(z, ms));
const until = async (f, n = 20) => { let v; for (let i = 0; i < n; i++) { v = await f(); if (v) return v; await wait(3000); } return v; };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

(async () => {
  const people = (await get('/api/ops/onboarding')).people || [];
  const me = people.find(p => /map of attention/.test(p.next?.title || ''));
  t('the retreat’s lecturer is on the onboarding list', !!me, people.map(p => p.next?.title));
  const T = me.email;
  const d0 = await get(`/api/ops/onboarding?email=${encodeURIComponent(T)}`), o = d0.data.offerings[0];
  t('the talk knows its program and itself', o.whole === 'Test Retreat 2027' && o.talk === 'Lecture: The map of attention' && o.scopeName === 'Test Retreat 2027' && o.oscopeName === 'Lecture: The map of attention', o);
  t('its words come from the program’s series and the talk, not a track program', o.scope === 'o-test-retreat' && o.oscope === `o-${o.sessions[0].sched_id.toLowerCase()}`, [o.scope, o.oscope]);
  t('it is a session to describe, not a course page', o.mode === 'session' && o.sessionSent === false && o.sessionNow?.title === 'The map of attention' && /attention in the Yoga Sūtra/.test(o.sessionNow?.text), o.sessionNow);
  t('Teaching space: the Zoom link is on', o.zoom === true, [o.zoom, o.circle]);
  t('the checks mention the Zoom link', d0.checks.some(c => /Teaching space shows their Zoom link/.test(c[1])), d0.checks);

  // A landing page for the program, as Ops makes one (days with a lecture each, a teachers list)
  const date = o.sessions[0].date, dd = new Date(`${date}T12:00:00Z`), label = `${DAYS[dd.getUTCDay()]} ${MON[dd.getUTCMonth()]} ${dd.getUTCDate()}`;
  const content = { layout: 'symposium', hero: { title: 'Test Retreat 2027' }, days: { list: [{ n: '1', date: label, lecture_title: 'The map of attention', lecture_text: 'Old text.' }] }, teachers: { list: [] } };
  const lp = await post('/api/ops/landing', { action: 'save', series: 'test-retreat', slug: 'test-retreat-2027', content, before: '' });
  t('the program has a landing page', lp.ok, lp);

  // Ops: the offering in session mode, with title options, and Circle switched on as well
  const so = await post('/api/ops/onboarding', { action: 'offering', email: T, offering: o.key, program: '', page_url: '', zoom: true, circle: true, drop: [], mode: 'session', titles: 'Attention as a practice\nThe still point', before: {} });
  t('the offering saves for the whole program', so.ok && /Test Retreat 2027/.test(so.message), so);
  const d1 = await until(async () => { const d = await get(`/api/ops/onboarding?email=${encodeURIComponent(T)}`); return d.data.offerings[0].circle ? d : null; });
  t('Circle is on, the title options are kept', d1 && d1.data.offerings[0].circle === true && d1.data.offerings[0].titleOptions.length === 2, d1?.data.offerings[0]);
  const off = await post('/api/ops/onboarding', { action: 'offering', email: T, offering: o.key, program: '', page_url: '', zoom: false, circle: false, drop: [], mode: 'session', titles: 'Attention as a practice\nThe still point', before: {} });
  const d2 = await until(async () => { const d = await get(`/api/ops/onboarding?email=${encodeURIComponent(T)}`); return d.data.offerings[0].zoom === false ? d : null; });
  t('both off: no Zoom link or Circle space', off.ok && d2 && d2.data.offerings[0].circle === false && d2.checks.some(c => /no Zoom link or Circle space/.test(c[1])), d2?.checks);
  await post('/api/ops/onboarding', { action: 'offering', email: T, offering: o.key, program: '', page_url: '', zoom: true, circle: false, drop: [], mode: 'session', titles: 'Attention as a practice\nThe still point', before: {} });
  await until(async () => (await get(`/api/ops/onboarding?email=${encodeURIComponent(T)}`)).data.offerings[0].zoom === true);

  // The emails, as they'll arrive
  const mails = (await post('/api/ops/onboarding', { action: 'mails', email: T, name: 'Sam Speaker' })).mails || [];
  t('every email is previewed', ['invite', 'welcome', 'remind--7', 'remind--1', 'remind-0'].every(k => mails.some(m => m.key === k)), mails.map(m => m.key));
  const wk = mails.find(m => m.key === 'remind--7');
  t('the reminder carries the session’s Zoom link and their name', wk && /82204960970/.test(wk.html) && /Sam/.test(wk.html), wk?.html?.slice(0, 300));
  const tips = k => { const m = mails.find(x => x.key === k); return !!m && /Before you go live/.test(m.html) && /Lighting/.test(m.html) && /Avoiding disturbances/.test(m.html); };
  t('the day-before and day-of reminders carry the Zoom best practices; the week-before one doesn’t', tips('remind--1') && tips('remind-0') && !tips('remind--7'));
  const typed = await post('/api/ops/onboarding', { action: 'mails', email: T, name: 'Sam Speaker', copy: { ...d0.data.copy, invite_subject: 'Unsaved subject for {first}' }, by: {} });
  t('the preview uses words not saved yet', typed.mails?.[0]?.subject === 'Unsaved subject for Sam', typed.mails?.[0]?.subject);

  // The same steps for everyone teaching in the program (before the teacher saves anything: their Teachers row is made here)
  const all = await post('/api/ops/onboarding', { action: 'skip', email: T, name: 'Sam Speaker', skip: ['dashboard'], program: 'test-retreat', programName: 'Test Retreat 2027' });
  t('steps can be set for everyone in the program', all.ok && /in Test Retreat 2027/.test(all.message), all);
  await post('/api/ops/onboarding', { action: 'skip', email: T, name: 'Sam Speaker', skip: [] });

  // New or returning: staff say which; the welcome follows
  const auto = (await get(`/api/ops/onboarding?email=${encodeURIComponent(T)}`)).data;
  t('worked out from what we hold to start with', auto.returningSet === false && auto.returning === false, [auto.returning, auto.returningSet]);
  const rt = await post('/api/ops/onboarding', { action: 'returning', email: T, name: 'Sam Speaker', value: 'returning' });
  const dr = await until(async () => { const d = (await get(`/api/ops/onboarding?email=${encodeURIComponent(T)}`)).data; return d.returning && d.returningSet ? d : null; });
  t('marked as a returning teacher', rt.ok && /returning teacher/.test(rt.message) && !!dr, rt);
  {
    const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 1440, height: 1000 } });
    await c.addCookies([{ name: 'ep_ops', value: ck(J), domain: 'localhost', path: '/' }]);
    const p = await c.newPage(); await p.goto(`${B}/ops/teachers?view=onboarding&email=${encodeURIComponent(T)}`, { waitUntil: 'networkidle' });
    await p.waitForSelector('.ob-rail', { timeout: 60000 });
    t('the editor’s Welcome step asks new or returning, with Returning chosen', /New or returning\?/.test(await p.locator('.ob-panel').innerText()) && await p.locator('.ob-panel [role=radio][aria-checked=true]', { hasText: 'Returning teacher' }).count() === 1);
    t('the rail says so', /returning teacher/.test(await p.locator('.ob-rail').innerText()));
    await p.locator('.ob-views button', { hasText: 'Preview' }).click(); await p.waitForSelector('.ob-frame .t-h1', { timeout: 30000 });
    t('their welcome says Welcome back', /Welcome back/i.test(await p.locator('.ob-frame .eyebrow').first().innerText()));
    await b.close();
  }
  await post('/api/ops/onboarding', { action: 'returning', email: T, name: 'Sam Speaker', value: '' });
  t('and back to working it out', !!(await until(async () => !(await get(`/api/ops/onboarding?email=${encodeURIComponent(T)}`)).data.returningSet)));

  // What the teacher sees before sending: Your session, starting from what's there now
  {
    const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 1440, height: 1000 } });
    await c.addCookies([{ name: 'ep_ops', value: ck(J), domain: 'localhost', path: '/' }]);
    const p = await c.newPage(); await p.goto(`${B}/ops/teachers?view=onboarding&email=${encodeURIComponent(T)}`, { waitUntil: 'networkidle' });
    await p.waitForSelector('.ob-rail', { timeout: 60000 });
    await p.locator('.ob-views button', { hasText: 'Preview' }).click(); await p.waitForSelector('.ob-frame .t-rail', { timeout: 30000 });
    await p.locator('.ob-frame .t-rail button', { hasText: 'Your session' }).click(); await wait(400);
    const f = p.locator('.ob-frame');
    t('Your session starts from the title and description there now', (await f.locator('input[type=text]').first().inputValue()) === 'The map of attention' && (await f.locator('textarea').first().inputValue()) === 'Old text.'); // the landing page's words, which win over the schedule's
    t('it says where it goes: the program page and the schedule', /Test Retreat 2027 page/.test(await f.innerText()));
    await p.screenshot({ path: O + '/onboarding-your-session.png' });
    await b.close();
  }

  // The teacher: "Your session"
  const bad = await post('/api/teach/session', { offering: o.key, title: 'x', text: 'Too short.' }, T);
  t('a description that’s too short is refused', bad.status === 400 && /words/.test(bad.error || ''), bad);
  const text = 'We read the Yoga Sūtra on attention closely, then sit with what it asks: where the mind rests, what pulls it away, and how practice returns it.';
  const sent = await post('/api/teach/session', { offering: o.key, title: 'Attention as a practice', text }, T);
  t('the teacher sends their session', sent.ok && sent.title === 'Test Retreat 2027: Lecture: Attention as a practice' && sent.page === 'test-retreat-2027', sent);
  const d3 = await until(async () => { const d = await get(`/api/ops/onboarding?email=${encodeURIComponent(T)}`); return d.data.offerings[0].sessionSent && /Attention as a practice/.test(d.data.offerings[0].title) ? d : null; });
  t('it is on the schedule, and marked as sent', !!d3, (await get(`/api/ops/onboarding?email=${encodeURIComponent(T)}`)).data.offerings[0]);
  const page = await get('/api/ops/landing?series=test-retreat');
  const day = page.page?.content?.days?.list?.[0];
  t('it is on the program’s landing page', day?.lecture_title === 'Attention as a practice' && day?.lecture_text === text, day);
  const bio = 'Sam Speaker teaches the classical yoga texts of India with a steady eye to practice. Trained in Sanskrit and philosophy, Sam has taught for fifteen years in universities and studios, and writes about attention, memory and the contemplative life for readers who practise and for readers who study the tradition from outside it, and leads two retreats in the mountains each year.';
  const pr = await post('/api/teach/profile', { name: 'Sam Speaker', bio, photo_url: 'https://example.org/sam.jpg' }, T);
  const page2 = await until(async () => { const p = await get('/api/ops/landing?series=test-retreat'); return (p.page?.content?.teachers?.list || []).some(x => x.name === 'Sam Speaker' && x.bio === bio) ? p : null; }, 6);
  t('their new bio and headshot go on the landing page too', pr.ok && !!page2 && page2.page.content.teachers.list.find(x => x.name === 'Sam Speaker').photo === 'https://example.org/sam.jpg', page2?.page?.content?.teachers);

  // "They've already confirmed"
  const cf = await post('/api/ops/onboarding', { action: 'confirm', email: T, name: 'Sam Speaker' });
  t('recording their yes', cf.ok && /Recorded/.test(cf.message) && /whether or not they finish onboarding/.test(cf.message), cf);
  const d4 = await until(async () => { const d = await get(`/api/ops/onboarding?email=${encodeURIComponent(T)}`); return d.confirmed ? d : null; });
  t('it shows as confirmed, with a conversation in Teacher Outreach', d4 && d4.conversation?.status === 'accepted', d4?.conversation);
  const again = await post('/api/ops/onboarding', { action: 'confirm', email: T, name: 'Sam Speaker' });
  t('a second press says it was already recorded', again.ok && /already/.test(again.message), again);

  // Sending from Jacob's own Gmail: the reply comes back to him and onto the conversation
  const jake = (d4?.senders || []).find(x => !x.team && /^jacob@/.test(x.email));
  t('Jacob is offered as a sender', !!jake, d4?.senders);
  const sd = await post('/api/ops/onboarding', { action: 'send', email: T, name: 'Sam Speaker', from: jake?.email });
  t('sent from Jacob, with the reply coming back to his inbox', sd.ok && /jacob@embodiedphilosophy\.com’s inbox/.test(sd.message) && /Teacher Outreach/.test(sd.message), sd);
  const d5 = await until(async () => { const d = await get(`/api/ops/onboarding?email=${encodeURIComponent(T)}`); return d.conversation?.from === jake?.email ? d : null; });
  t('the conversation now carries on from Jacob’s Gmail', !!d5, (await get(`/api/ops/onboarding?email=${encodeURIComponent(T)}`)).conversation);
  // From the team mailbox under a chosen name (Dec 19 2026): Embodied Philosophy or the sender's own name; the address stays the team's
  const names = d5?.teamNames || [];
  t('the team mailbox can go out as Embodied Philosophy, Jacob, Floss or Stephanie', names[0] === 'Embodied Philosophy' && ['Jacob Kyle', 'Floss Harry', 'Stephanie Corigliano'].every(n => names.includes(n)), names);
  const teamBox = (d5?.senders || []).find(x => x.team);
  t('the team mailbox is labelled plainly', /^The team mailbox \(/.test(teamBox?.label || ''), teamBox);
  const asJake = await post('/api/ops/onboarding', { action: 'send', email: T, name: 'Sam Speaker', from: teamBox?.email, fromName: 'Jacob Kyle' });
  t('sent from the team mailbox under Jacob’s name', asJake.ok, asJake);
  const asSteph = await post('/api/ops/onboarding', { action: 'send', email: T, name: 'Sam Speaker', from: teamBox?.email, fromName: 'Stephanie Corigliano' });
  t('and under Stephanie’s', asSteph.ok, asSteph);
  const odd = await post('/api/ops/onboarding', { action: 'send', email: T, name: 'Sam Speaker', from: teamBox?.email, fromName: 'Someone Else' });
  t('a name that isn’t offered falls back to Embodied Philosophy (still sends)', odd.ok, odd);
  {
    const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 1280, height: 1000 } });
    await c.addCookies([{ name: 'ep_ops', value: ck(J), domain: 'localhost', path: '/' }]);
    const p = await c.newPage(); await p.goto(`${B}/ops/teachers?view=onboarding&email=${encodeURIComponent(T)}`, { waitUntil: 'networkidle' });
    await p.waitForSelector('.ob-rail', { timeout: 60000 });
    await p.locator('.ob-head button', { hasText: /Check and send/ }).click(); await p.waitForSelector('#ob-from', { timeout: 30000 });
    await p.selectOption('#ob-from', teamBox.email); await p.waitForTimeout(300);
    t('choosing the team mailbox offers the name they see', await p.locator('#ob-fromname option').count() === 4);
    await p.selectOption('#ob-fromname', 'Jacob Kyle'); await p.waitForTimeout(200);
    t('and says how it will look', /shows “Jacob Kyle”, from/.test(await p.locator('.ob-panel').innerText()));
    await p.selectOption('#ob-from', jake.email); await p.waitForTimeout(200);
    t('not for Jacob’s own Gmail', await p.locator('#ob-fromname').count() === 0);
    await p.screenshot({ path: O + '/sender-name.png' });
    await b.close();
  }
  const bogus = await post('/api/ops/onboarding', { action: 'send', email: T, name: 'Sam Speaker', from: 'someone@else.org' });
  t('an address that can’t send is refused', bogus.status === 400, bogus);

  // In the browser
  const b = await chromium.launch(), errs = [];
  const c = await b.newContext({ viewport: { width: 1440, height: 1000 } }); await c.addCookies([{ name: 'ep_ops', value: ck(J), domain: 'localhost', path: '/' }]);
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', x => x.accept());
  await p.goto(`${B}/ops/teachers?view=onboarding&email=${encodeURIComponent(T)}`, { waitUntil: 'networkidle' });
  await p.waitForSelector('.ob-rail', { timeout: 60000 });
  const scopes = await p.locator('.ob-panel .ob-scope').first().innerText();
  t('the word levels: Every program · Only Test Retreat 2027 · Only the talk (by its new title)', /Every program/.test(scopes) && /Only Test Retreat 2027/.test(scopes) && /Only Lecture: Attention as a practice/.test(scopes) && !/Seasonal/.test(scopes), scopes);
  t('the rail has Teaching space and Their session', /Teaching space/.test(await p.locator('.ob-rail').innerText()) && /Their session/.test(await p.locator('.ob-rail').innerText()));
  t('the program’s “use for everyone” button is there', await p.getByRole('button', { name: 'Use these steps for everyone in Test Retreat 2027' }).count() === 1);
  await p.locator('.ob-step', { has: p.locator('b', { hasText: /^Their session$/ }) }).click();
  const sp = await p.locator('.ob-panel').innerText();
  t('Their session shows course or session, what’s there now and the title options', /Their course/.test(sp) && /Their session/.test(sp) && /Title options/.test(sp) && /Attention as a practice/.test(sp), sp.slice(0, 400));
  await p.locator('.ob-step', { has: p.locator('b', { hasText: /^Check and send$/ }) }).click();
  const cs = await p.locator('.ob-panel').innerText();
  t('Check and send: confirmed, the reminders, and Send from', /has said yes/.test(cs) && /a week before, the day before and the day of/.test(cs) && await p.locator('#ob-from').count() === 1, cs.slice(0, 500));
  // Preview › Their emails
  await p.locator('.ob-views button', { hasText: 'Preview' }).click();
  await p.locator('.ob-pv button', { hasText: 'Their emails' }).click();
  await p.waitForSelector('.ob-mailframe', { timeout: 30000 });
  await p.locator('.ob-maillist button', { hasText: 'Reminder: a week before' }).click(); await wait(400);
  const frame = await p.locator('.ob-mailframe').getAttribute('srcdoc');
  t('the email preview shows the reminder as it will arrive', /82204960970/.test(frame || ''), (frame || '').slice(0, 200));
  await p.screenshot({ path: O + '/onboarding-emails.png' });
  // Their onboarding: Teaching space with the Zoom link, and Your session
  await p.locator('.ob-pv button', { hasText: 'Their onboarding' }).click();
  await p.waitForSelector('.ob-frame .t-rail', { timeout: 30000 });
  const rail = await p.locator('.ob-frame .t-rail').innerText();
  t('the teacher sees Teaching space (their session is already sent)', /Teaching space/.test(rail) && !/Course page/.test(rail), rail);
  await p.locator('.ob-frame .t-rail button', { hasText: 'Teaching space' }).click(); await wait(400);
  t('Teaching space shows the Zoom link', /82204960970/.test(await p.locator('.ob-frame').innerText()));
  // Best practices for their Zoom space, above the link, editable in the editor
  const fr = await p.locator('.ob-frame').innerText();
  t('the Zoom best practices come above the link: lighting, background, audio, disturbances', /Best practices for setting up your Zoom space/.test(fr) && ['Lighting', 'Background and framing', 'Audio', 'Avoiding disturbances'].every(x => fr.includes(x))
    && fr.indexOf('Best practices for setting up your Zoom space') < fr.indexOf('82204960970'), fr.slice(0, 600));
  await p.locator('.ob-head .ob-views button', { hasText: 'Editor' }).click(); await p.waitForSelector('.ob-rail');
  await p.locator('.ob-step', { has: p.locator('b', { hasText: /^Teaching space$/ }) }).click(); await wait(400);
  const tip = p.locator('.ob-panel .ob-f', { hasText: 'Tip 1: heading' }).locator('textarea').first();
  t('the tips are editable in the editor', await tip.count() === 1);
  await tip.fill('Light your face');
  await p.locator('.ob-head .ob-views button', { hasText: 'Preview' }).click(); await p.waitForSelector('.ob-frame .t-rail');
  await p.locator('.ob-frame .t-rail button', { hasText: 'Teaching space' }).click(); await wait(400);
  t('an edited tip shows in the preview', /Light your face/.test(await p.locator('.ob-frame').innerText()));
  await p.screenshot({ path: O + '/onboarding-space.png' });
  await p.setViewportSize({ width: 390, height: 844 }); await wait(500);
  t('no sideways scroll on a phone', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  t('no page errors', !errs.length, errs);
  // Teacher Outreach at a mid width: the panel sits at the top, beside the conversation, not under it; the button is Review onboarding
  await p.setViewportSize({ width: 1182, height: 900 });
  await p.goto(`${B}/ops/teachers?view=invitations`, { waitUntil: 'networkidle' });
  for (const l of await p.locator('.ib-list li a').all()) { await l.click(); await p.waitForLoadState('networkidle'); if (await p.locator('.ib-seeob').count()) break; }
  const rb = await p.locator('.ib-rail').boundingBox(), tb = await p.locator('.ib-thread').boundingBox();
  t('mid width: the side panel is above the conversation, not at the bottom', rb && tb && rb.y < tb.y, [rb?.y, tb?.y]);
  t('the button says Review onboarding', (await p.locator('.ib-seeob').innerText()).trim() === 'Review onboarding');
  t('no empty first card on a conversation agreed outside Ops', !(await p.locator('.ib-msg').first().innerText()).match(/^\s*J\s*Jacob Kyle\s*to Sam Speaker\s*\S+ \d+ \S+\s*$/));
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
