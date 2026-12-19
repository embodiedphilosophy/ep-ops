// The link check (EP Ops 2): every old /ops address in lib/ops/redirects.mjs, with its query strings, must make exactly one redirect
// to the right place and then load; the sidebar must show the right places for each role; and every /ops/... address that
// the code writes into emails, digests and pages must still land somewhere (at most one redirect). Mock data only. Needs run.sh.
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const B = 'http://localhost:3100'; let bad = 0, ok = 0; const t = (n, c, extra = '') => { if (c) ok++; else { bad++; console.log('FAIL', n, extra); } };
const cookie = who => execFileSync('node', [path.join(__dirname, 'cookie.mjs'), who]).toString().trim();
const DIRECTOR = fs.readFileSync(path.join(__dirname, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
const get = (u, ck = DIRECTOR) => fetch(B + u, { redirect: 'manual', headers: { Cookie: `ep_ops=${ck}` } });
(async () => {
  const { REDIRECTS } = await import(path.join(__dirname, '../../lib/ops/redirects.mjs'));
  const samples = { '/ops/email/emails': '?show=unlinked', '/ops/email/edit': '?id=EM001', '/ops/events': '?range=3m', '/ops/social/compose': '?row=12', '/ops/social/library': '?s=sources', '/ops/library/:id': '', '/ops/email/launches': '' };
  console.log('-- every old address, with its query string');
  for (const r of REDIRECTS) {
    if (r.has || r.missing) continue;
    const src = r.source.replace(':id', 'abc'), q = samples[r.source] ?? '', res = await get(src + q);
    const loc = res.headers.get('location') || '', want = new URL(r.destination.split('#')[0].replace(':id', 'abc'), B), got = loc ? new URL(loc, B) : null;
    t(`${src}${q} redirects once`, res.status === 307 && got && got.pathname === want.pathname, `${res.status} ${loc}`);
    if (got) {
      for (const [k, v] of want.searchParams) t(`${src}${q} keeps ${k}=${v}`, got.searchParams.get(k) === v, loc);
      for (const [k, v] of new URLSearchParams(q)) t(`${src}${q} keeps ?${k}=`, got.searchParams.get(k) === v, loc);
      if (!r.source.includes(':id')) { const final = await get(got.pathname + got.search); t(`${src}${q} lands on a page that loads (no second redirect)`, final.status === 200, `${final.status} ${final.headers.get('location')}`); }
    }
  }
  console.log('-- one program is its own page (EP Ops 2, step 4)');
  for (const [u, to] of [['/ops/events?event=P-sadhana-fall-2026', '/ops/programs/P-sadhana-fall-2026'], ['/ops/programs?event=P-sadhana-fall-2026', '/ops/programs/P-sadhana-fall-2026'], ['/ops/events?event=2026-12-01-wsml&all=1', '/ops/programs/2026-12-01-wsml'], ['/ops/events?event=E002', '/ops/programs/E002']]) {
    const res = await get(u), loc = res.headers.get('location') || '';
    t(`${u} redirects once to ${to}`, res.status === 307 && new URL(loc, B).pathname === to, `${res.status} ${loc}`);
  }
  { const res = await get('/ops/events?event=2026-12-01-wsml&show=past'), loc = res.headers.get('location') || '';
    t('a past session (?show=past&event=) stays on the Past list', res.status === 307 && new URL(loc, B).pathname === '/ops/programs' && /show=past/.test(loc) && /event=2026-12-01-wsml/.test(loc), loc);
    const r2 = await get('/ops/programs?show=past&event=2026-12-01-wsml'); t('/ops/programs?show=past&event= loads the Past list', r2.status === 200); }
  for (const tab of ['', '?tab=sessions', '?tab=faculty', '?tab=launch', '?tab=circle', '?tab=recordings', '?tab=library']) { const r = await get('/ops/programs/P-sadhana-fall-2026' + tab); t(`program page ${tab || '(page)'} loads`, r.status === 200, String(r.status)); }
  { const r = await get('/ops/programs/E002'); t('a session ID opens its program (one redirect to the program key)', r.status === 307 || r.status === 200, String(r.status)); }
  t('a teacher can open a program page', (await get('/ops/programs/P-sadhana-fall-2026', cookie('abha@example.com'))).status === 200);
  t('a teacher is not offered the Launch tab', !/tab=launch/.test(await (await get('/ops/programs/P-sadhana-fall-2026', cookie('abha@example.com'))).text()));
  console.log('-- people: one directory, one record per person (EP Ops 2, step 5)');
  for (const [u, to, q] of [['/ops/email/teachers?email=nataraj%40example.com', '/ops/staff/nataraj@example.com', 'tab=profile'], ['/ops/team?tab=onboarding&email=abha%40example.com', '/ops/teachers', 'view=onboarding'], ['/ops/team?tab=invitations', '/ops/staff', 'tab=invitations'],
    ['/ops/email/teachers', '/ops/staff', 'needs=profile'], ['/ops/hours?m=2026-11', '/ops/staff', 'view=hours'], ['/ops/content?tab=review', '/ops/teachers', 'view=review']]) {
    const res = await get(u), loc = res.headers.get('location') || '', g = loc ? new URL(loc, B) : null;
    t(`${u} redirects once to ${to}`, res.status === 307 && g && decodeURIComponent(g.pathname) === to && loc.includes(q), `${res.status} ${loc}`);
    if (g) { const fin = await get(g.pathname + g.search); t(`${u} lands on a page that loads`, fin.status === 200, `${fin.status} ${fin.headers.get('location')}`); }
  }
  { const res = await get('/ops/staff?email=mary%40example.com'), loc = res.headers.get('location') || ''; t('/ops/staff?email= opens the person’s record (one redirect)', res.status === 307 && /\/ops\/staff\/mary/.test(decodeURIComponent(loc)), loc); }
  for (const tab of ['', '?tab=profile', '?tab=invitations', '?tab=hours', '?tab=access']) { const r = await get('/ops/staff/floss%40example.com' + tab); t(`person record ${tab || '(overview)'} loads`, r.status === 200, String(r.status)); }
  for (const v of ['', '?view=hours', '?show=needs', '?q=floss']) { const r = await get('/ops/staff' + v); t(`/ops/staff${v} loads`, r.status === 200, String(r.status)); }
  t('a teacher is not shown a person record', (await get('/ops/staff/abha%40example.com', cookie('abha@example.com'))).status === 307);
  console.log('-- social, YouTube, The Scaffolding; launch emails and student reminders in Programs; teacher reminders in Teachers (Dec 2026)');
  for (const [u, to, q] of [['/ops/social', '/ops/publish', ''], ['/ops/email/calendar', '/ops/marketing', ''], ['/ops/email/edit?id=EM001&event=E002', '/ops/emails', 'view=compose-email'], ['/ops/social/compose?row=12&type=Practice', '/ops/publish', 'view=compose'],
    ['/ops/email/emails?show=draft', '/ops/emails', 'view=kit'], ['/ops/social/sources', '/ops/publish', 's=quotes'], ['/ops/email/newsletter', '/ops/scaffolding', ''],
    ['/ops/publish?view=newsletter&date=2026-12-20', '/ops/scaffolding', 'date=2026-12-20'], ['/ops/publish?view=video&tab=review', '/ops/youtube', 'tab=review'], ['/ops/publish?view=compose&kind=video&id=c1', '/ops/youtube', 'view=cut'],
    ['/ops/publish?view=compose&kind=email&id=EM001', '/ops/emails', 'view=compose-email'], ['/ops/publish?view=compose-email', '/ops/emails', 'view=compose-email'], ['/ops/publish?view=email-calendar', '/ops/marketing', ''],
    ['/ops/publish?show=email', '/ops/marketing', ''], ['/ops/publish?view=promo', '/ops/emails', 'view=emails'], ['/ops/publish?view=reminders', '/ops/programs', 'view=reminders'],
    ['/ops/publish?view=email&show=tidy', '/ops/emails', 'view=kit'], ['/ops/publish?view=week', '/ops/programs', 'view=email-week'], ['/ops/content?tab=email', '/ops/emails', 'view=emails']]) {
    const res = await get(u), loc = res.headers.get('location') || '', g = loc ? new URL(loc, B) : null;
    t(`${u} redirects once to ${to}`, res.status === 307 && g && g.pathname === to && loc.includes(q), `${res.status} ${loc}`);
    if (g) { const fin = await get(g.pathname + g.search); t(`${u} lands on a page that loads`, fin.status === 200, `${fin.status} ${fin.headers.get('location')}`); }
  }
  for (const v of ['', '?view=compose', '?view=compose&row=3', '?view=review', '?view=this-week', '?view=library', '?view=library&s=sources', '?view=published']) { const r = await get('/ops/publish' + v); t(`/ops/publish${v} loads`, r.status === 200, String(r.status)); }
  for (const u of ['/ops/youtube', '/ops/youtube?tab=published', '/ops/youtube?view=cut', '/ops/scaffolding', '/ops/scaffolding?date=2026-12-20', '/ops/emails?view=emails', '/ops/emails?view=compose-email',
    '/ops/programs?view=reminders', '/ops/emails?view=kit', '/ops/programs?view=email-week', '/ops/teachers?view=reminders', '/ops/teachers?view=reminders&problems=1']) { const r = await get(u); t(`${u} loads`, r.status === 200, String(r.status)); }
  { const h = await (await get('/ops/publish')).text(), tabs = [...(h.match(/aria-label="publish views"[\s\S]*?<\/nav>/) || [''])[0].matchAll(/>([^<>]+)<\/a>/g)].map(m => m[1]);
    t('Social shows only its six views, Calendar first', tabs.join('|') === 'Calendar|Review and approve|This Week at EP|Library|Published|Settings', tabs.join('|')); }
  { const h = await (await get('/ops/programs')).text(), tabs = [...(h.match(/aria-label="programs views"[\s\S]*?<\/nav>/) || [''])[0].matchAll(/>([^<>]+)<\/a>/g)].map(m => m[1]);
    t('Programs shows three tabs: Programs, Reminders, Library & pages (launches moved to Campaigns)', tabs.join('|') === 'Programs|Reminders|Library &amp; pages', tabs.join('|')); }
  for (const [u, h1] of [['/ops/marketing', 'Marketing Calendar'], ['/ops/emails', 'Email Promotions'], ['/ops/campaigns', 'Check on the ads'], ['/ops/ads', 'Performance']]) {   // Marketing, Dec 17 2026: four pages, no tab rows
    const h = await (await get(u)).text(); t(`${u} is ${h1}`, h.includes(`<h1>${h1}`), (h.match(/<h1>[^<]*/) || [''])[0]); }
  // Ad Campaigns (Dec 18 2026): every view is a page in its own left-hand menu; the old side panels' addresses (?panel=) redirect once to their page
  for (const p of ['live', 'rules', 'works']) {
    const r = await get(`/ops/campaigns?panel=${p}&part=x`), loc = r.headers.get('location') || '', g = loc && new URL(loc, B);
    t(`/ops/campaigns?panel=${p} redirects once to ?view=${p}`, r.status === 307 && g && g.searchParams.get('view') === p && g.searchParams.get('part') === 'x', `${r.status} ${loc}`);
  }
  for (const [v, label] of [['', 'Check on the ads'], ['live', 'Live in Meta'], ['calendar', 'The plan'], ['campaigns', 'Build a campaign'], ['uploads', 'Ad creative'], ['next', 'Ideas to try'], ['works', 'What works'], ['how', 'How the ads work'], ['rules', 'Rules &amp; automation']]) {
    const h = await (await get('/ops/campaigns' + (v ? `?view=${v}` : ''))).text(), lit = (h.match(/<nav class="mk-side"[\s\S]*?aria-current="page"[^>]*>([^<]+)</) || [])[1];
    t(`Ad Campaigns › ${label}: the menu is there with it lit, and it is the title`, lit === label && h.includes(`<h1>${label}`), `${lit} ${(h.match(/<h1>[^<]*/) || [''])[0]}`);
  }
  // Build a campaign's Template (Dec 19 2026): a toggle at the top of Build a campaign, not an entry of its own in the menu
  { const h = await (await get('/ops/campaigns?view=build')).text(), lit = (h.match(/<nav class="mk-side"[\s\S]*?aria-current="page"[^>]*>([^<]+)</) || [])[1];
    const tog = [...(h.match(/aria-label="Build a campaign"[\s\S]*?<\/nav>/) || [''])[0].matchAll(/>([^<>]+)<\/a>/g)].map(m => m[1]);
    t('Ad Campaigns › Template: Build a campaign stays lit, the toggle shows Build|Template', lit === 'Build a campaign' && tog.join('|') === 'Build|Template' && !/class="mk-side"[\s\S]*?>Build dashboard</.test(h), `${lit} ${tog.join('|')}`); }
  for (const [u, to] of [['/ops/programs?view=launches&id=L1', '/ops/emails?view=launches&id=L1'], ['/ops/ads?view=calendar', '/ops/campaigns?view=calendar'], ['/ops/ads?view=campaigns', '/ops/campaigns?view=campaigns'], ['/ops/ads?view=suggestions', '/ops/campaigns?view=next&part=suggestions']]) {
    const r = await get(u), loc = r.headers.get('location') || '', g = loc && new URL(loc, B);
    t(`${u} goes to ${to}`, r.status === 307 && g && g.pathname + g.search === to, `${r.status} ${loc}`); }
  t('Floss (no YouTube role) is not shown YouTube', (await get('/ops/youtube', cookie('floss@example.com'))).status === 307);
  { const r = await get('/ops/settings?view=social-rules'); t('/ops/settings?view=social-rules loads (Rules, for a director)', r.status === 200, String(r.status)); }
  t('a teacher is not shown Publish', (await get('/ops/publish?view=compose', cookie('abha@example.com'))).status === 307);
  console.log('-- students: one place (EP Ops 2, step 7)');
  for (const [u, to, q] of [['/ops/support?tab=answers&a=2', '/ops/helpdesk', 'view=support'], ['/ops/support?t=9101', '/ops/helpdesk', 'view=support'], ['/ops/mentee-year?tab=months&m=2026-11', '/ops/helpdesk', 'view=mentee'], ['/ops/one-to-ones?f=none', '/ops/helpdesk', 'view=one-to-ones'],
    ['/ops/ce?tab=setup', '/ops/helpdesk', 'view=ce'], ['/ops/settings/pods', '/ops/helpdesk', 'view=pods'], ['/ops/settings/polls', '/ops/helpdesk', 'tab=surveys'], ['/ops/settings/partners', '/ops/helpdesk', 'tab=partners']]) {
    const res = await get(u), loc = res.headers.get('location') || '', g = loc ? new URL(loc, B) : null;
    t(`${u} redirects once to ${to}`, res.status === 307 && g && g.pathname === to && loc.includes(q), `${res.status} ${loc}`);
    if (g) { for (const [k, v] of new URLSearchParams(u.split('?')[1] || '')) t(`${u} keeps ?${k}=`, g.searchParams.get(k) === v, loc); const fin = await get(g.pathname + g.search); t(`${u} lands on a page that loads`, fin.status === 200, String(fin.status)); }
  }
  for (const v of ['', '?view=overview', '?view=support', '?view=support&tab=answers', '?view=mentee', '?view=mentee&tab=surveys', '?view=mentee&tab=partners', '?view=polls', '?view=partners', '?view=pods', '?view=one-to-ones', '?view=ce&tab=held']) { const r = await get('/ops/helpdesk' + v); t(`/ops/helpdesk${v} loads`, r.status === 200, String(r.status)); }
  t('a teacher is not shown Students', (await get('/ops/helpdesk', cookie('abha@example.com'))).status === 307);
  console.log('-- business and settings (EP Ops 2, step 8)');
  for (const [u, to, q] of [['/ops/insights', '/ops/business', 'view=finance'], ['/ops/insights?m=2026-10', '/ops/business', 'view=finance'], ['/ops/insights?f=90', '/ops/campaigns', 'part=insights'], ['/ops/business?f=90', '/ops/campaigns', 'part=insights'], ['/ops/payroll', '/ops/business', 'view=payroll'], ['/ops/payroll?month=2026-10', '/ops/business', 'view=payroll'],
    ['/ops/social/team', '/ops/settings', 'view=team'], ['/ops/social/rules', '/ops/settings', 'view=templates'], ['/ops/email/reminders', '/ops/settings', 'view=templates']]) {
    const res = await get(u), loc = res.headers.get('location') || '', g = loc ? new URL(loc, B) : null;
    t(`${u} redirects once to ${to}`, res.status === 307 && g && g.pathname === to && loc.includes(q), `${res.status} ${loc}`);
    if (g) { for (const [k, v] of new URLSearchParams(u.split('?')[1] || '')) t(`${u} keeps ?${k}=`, g.searchParams.get(k) === v, loc); const fin = await get(g.pathname + g.search); t(`${u} lands on a page that loads`, fin.status === 200, String(fin.status)); }
  }
  for (const v of ['', '?view=finance', '?view=finance&m=2026-10', '?view=forecast', '?view=payroll', '?view=payroll&month=2026-10']) { const r = await get('/ops/business' + v); t(`/ops/business${v} loads`, r.status === 200, String(r.status)); }
  for (const [u, want] of [['/ops/business?view=audience', {}], ['/ops/business?view=audience&f=365', { f: '365' }]]) {   // the funnel's old Business address: the view name changes (audience → insights), everything else is kept
    const res = await get(u), loc = res.headers.get('location') || '', g = loc ? new URL(loc, B) : null;
    t(`${u} redirects once to Ads › Audience insights`, res.status === 307 && g && g.pathname === '/ops/campaigns' && g.searchParams.get('view') === 'works' && g.searchParams.get('part') === 'insights' && Object.entries(want).every(([k, v]) => g.searchParams.get(k) === v), `${res.status} ${loc}`);
    if (g) t(`${u} lands on a page that loads`, (await get(g.pathname + g.search)).status === 200);
  }
  for (const v of ['&part=insights', '&part=insights&f=90', '&part=insights&f=365']) { const r = await get('/ops/campaigns?view=works' + v); t(`What works${v} loads (the quiz funnel, in Ad Campaigns › What works since Dec 2026)`, r.status === 200, String(r.status)); }
  // /ops/settings stays: its older ?t=<table> and ?view= addresses open on the right group and section (no redirect, no second hop)
  for (const v of ['', '?t=templates', '?t=team', '?t=links', '?t=funnel', '?t=circlegroups', '?t=sreadings', '?t=mpolls', '?view=tables', '?view=tables&t=resources', '?view=team', '?view=social-rules', '?view=reminders', '?view=team&s=signoffs', '?view=templates&s=social-rules', '?view=templates&s=reminders', '?view=website&s=stats',
    '?view=connections', '?view=connections&s=funnel', '?view=connections&s=circlegroups', '?view=team&s=resources']) { const r = await get('/ops/settings' + v); t(`/ops/settings${v} loads`, r.status === 200, String(r.status)); }
  for (const [u, want] of [['/ops/settings?t=funnel', 'aria-label="Connections and jobs sections"'], ['/ops/settings?t=links', 'aria-label="Website copy sections"'], ['/ops/settings?t=team', 'aria-label="Team and roles sections"'], ['/ops/settings?view=social-rules', 'aria-label="Templates sections"'], ['/ops/settings?view=reminders', 'aria-label="Templates sections"']]) {
    t(`${u} opens the group it belongs to`, (await (await get(u)).text()).includes(want));
  }
  t('/ops/settings?t=funnel marks Funnel steps as the current section', /aria-current="page"[^>]*>Funnel steps/.test(await (await get('/ops/settings?t=funnel')).text()));
  t('/ops/settings?view=reminders marks Student reminders as the current section', /aria-current="page"[^>]*>Student reminders/.test(await (await get('/ops/settings?view=reminders')).text()));
  for (const [u, want] of [['/ops/admin?t=funnel', '/ops/settings?view=connections&s=funnel'], ['/ops/content?tab=website&t=stats', '/ops/settings?view=website&s=stats']]) {
    const r = await get(u), loc = r.headers.get('location') || '';
    t(`${u} goes straight to its section`, r.status === 307 && loc === want, loc);
  }
  t('Payroll is for directors and the Payroll role: Stephanie (Payroll role) opens it', (await get('/ops/business?view=payroll', cookie('stephanie@example.com'))).status === 200);
  { const h = await (await get('/ops/business', cookie('stephanie@example.com'))).text();
    t('the Payroll role opens Business on Payroll with no Finance or Audience tab', /<h1>Payroll<\/h1>/.test(h) && !/aria-label="business views"/.test(h)); }
  t('the Payroll role asking for the old Audience address is not given the funnel (Ads is not hers) and does not land on Business', (await get('/ops/business?view=audience', cookie('stephanie@example.com'))).headers.get('location')?.includes('part=insights') && (await get('/ops/campaigns?panel=works&part=insights', cookie('stephanie@example.com'))).status !== 200);
  t('Business is not reachable for a teacher', [307, 403].includes((await get('/ops/business', cookie('abha@example.com'))).status));
  t('Settings is not reachable for a teacher', (await get('/ops/settings', cookie('abha@example.com'))).status === 307);
  for (const u of ['/ops/ads', '/ops/campaigns?view=live', '/ops/campaigns?view=works']) { const r = await get(u); t(`${u} loads`, r.status === 200, String(r.status)); }
  console.log('-- the older stubs');
  for (const [u, to] of [['/ops/content?tab=email', '/ops/emails'], ['/ops/content?tab=media', '/ops/programs'], ['/ops/content?tab=review', '/ops/teachers'], ['/ops/content', '/ops/publish'], ['/ops/content?tab=social&s=review', '/ops/publish'], ['/ops/content?tab=website', '/ops/settings'], ['/ops/admin', '/ops'], ['/ops/admin?t=links', '/ops/settings'], ['/ops/content?tab=social&s=rules', '/ops/settings']]) {
    let res = await get(u); const loc = res.headers.get('location'); t(`${u} → ${to}`, res.status === 307 && loc && new URL(loc, B).pathname === to, `${res.status} ${loc}`);
  }
  console.log('-- the sidebar for each role');
  const places = h => [...h.matchAll(/class="ops-nav[^"]*"[^>]*>([\s\S]*?)<\/nav>/g)].flatMap(m => [...m[1].matchAll(/href="(\/ops[^"]*)"/g)].map(x => x[1]));
  const roles = [['director', DIRECTOR, ['/ops', '/ops/handbook', '/ops/programs', '/ops/teachers', '/ops/mentorship', '/ops/campaigns', '/ops/quiz', '/ops/ads', '/ops/publish', '/ops/youtube', '/ops/scaffolding', '/ops/tarka', '/ops/helpdesk', '/ops/fixes', '/ops/staff', '/ops/business', '/ops/settings']],
    ['Ads role (Rebecka): Ads, but not Business or Settings', cookie('rebecka@example.com'), ['/ops', '/ops/handbook', '/ops/programs', '/ops/teachers', '/ops/mentorship', '/ops/campaigns', '/ops/quiz', '/ops/ads', '/ops/publish', '/ops/youtube', '/ops/scaffolding', '/ops/helpdesk', '/ops/fixes']],
    ['interim lead (Matt: manager + Ads): no Business', cookie('matt@example.com'), ['/ops', '/ops/handbook', '/ops/programs', '/ops/teachers', '/ops/mentorship', '/ops/campaigns', '/ops/quiz', '/ops/ads', '/ops/publish', '/ops/scaffolding', '/ops/helpdesk', '/ops/fixes', '/ops/staff', '/ops/settings']],
    ['events staff (Irene)', cookie('irene@example.com'), ['/ops', '/ops/handbook', '/ops/programs', '/ops/teachers', '/ops/mentorship', '/ops/campaigns', '/ops/publish', '/ops/scaffolding', '/ops/helpdesk', '/ops/fixes', '/ops/staff', '/ops/settings']],
    ['events staff (Floss)', cookie('floss@example.com'), ['/ops', '/ops/handbook', '/ops/programs', '/ops/teachers', '/ops/mentorship', '/ops/campaigns', '/ops/publish', '/ops/scaffolding', '/ops/helpdesk', '/ops/fixes', '/ops/settings']],
    ['support (Ichha)', cookie('ichha@example.com'), ['/ops', '/ops/handbook', '/ops/programs', '/ops/teachers', '/ops/mentorship', '/ops/campaigns', '/ops/publish', '/ops/scaffolding', '/ops/helpdesk', '/ops/fixes']],
    ['social role (Carolyn)', cookie('carolyn@example.com'), ['/ops', '/ops/handbook', '/ops/programs', '/ops/teachers', '/ops/mentorship', '/ops/campaigns', '/ops/publish', '/ops/scaffolding', '/ops/helpdesk', '/ops/fixes']],
    ['Payroll role (Stephanie)', cookie('stephanie@example.com'), ['/ops', '/ops/handbook', '/ops/programs', '/ops/teachers', '/ops/mentorship', '/ops/campaigns', '/ops/publish', '/ops/scaffolding', '/ops/helpdesk', '/ops/fixes', '/ops/business']],
    ['teacher (a teacher still to onboard is sent to /teach from Today, so look from Programs)', cookie('abha@example.com'), ['/ops', '/ops/programs'], '/ops/programs']];
  for (const [name, ck, want, from] of roles) {
    const res = await get(from || '/ops', ck), html = await res.text(), got = places(html);
    t(`${name} sees ${want.length} places`, JSON.stringify(got) === JSON.stringify(want), `got ${got.join(' ')}`);
  }
  // views are role-checked too: Ichha sees Support but not CE credits or Payroll; a teacher can't open Publish
  const ichha = cookie('ichha@example.com'), pub = await get('/ops/helpdesk?view=ce', ichha), html = await pub.text();
  t('a view the role may not see falls back to the first allowed one', pub.status === 200 && !/CE credits/.test((html.match(/aria-label="students views"[\s\S]*?<\/nav>/) || [''])[0]));
  t('a teacher is sent away from Publish', (await get('/ops/publish', cookie('abha@example.com'))).status === 307);
  t('Ads is not reachable for Floss, Irene, Ichha, Carolyn, Stephanie or a teacher', (await Promise.all(['floss', 'irene', 'ichha', 'carolyn', 'stephanie', 'abha'].map(n => get('/ops/ads', cookie(n + '@example.com'))))).every(r => r.status === 307));
  t('Business is not reachable for Floss', [307, 403].includes((await get('/ops/business', cookie('floss@example.com'))).status));
  { // the interim lead (Matt): what he can and can't reach (piece 1 of the leave handoff)
    const m = cookie('matt@example.com'), st = async u => (await get(u, m)).status;
    const reach = ['/ops/programs', '/ops/teachers', '/ops?view=tasks', '/ops/staff', '/ops/publish', '/ops/helpdesk?view=support', '/ops/campaigns?view=live', '/ops/campaigns?view=rules&part=safety', '/ops/settings?view=team&s=duties'];
    for (const u of reach) t(`Matt can open ${u}`, (await st(u)) === 200, await st(u));
    for (const u of ['/ops/business', '/ops/business?view=finance', '/ops/business?view=payroll']) t(`Matt can’t open ${u} (Finance and Payroll stay with directors)`, (await st(u)) === 403, await st(u));
    const sec = h => [...h.matchAll(/class="ops-setitem">(?:<span class="g">[^<]*<\/span>)?<a href="[^"]*"[^>]*>([^<]*)/g)].map(x => x[1]);
    const team = sec(await (await get('/ops/settings?view=team', m)).text()), conn = sec(await (await get('/ops/settings?view=connections', m)).text());
    t('Settings › Team and roles for Matt: sign-offs and Standing duties only', team.join() === 'Social roles and sign-offs,Standing duties', team.join());
    t('Settings › Connections is not his (it falls back to Website copy)', !conn.includes('Ads safety net') && !conn.includes('Systems and jobs'), conn.join());
    t('Hours for the whole team are not his; his own are', (await get('/ops/staff?view=hours', m)).status === 307);
  }
  console.log('-- addresses the code writes into emails, digests and pages');
  const found = new Set();
  for (const dir of ['lib', 'app']) (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { if (!/node_modules|\.next/.test(p)) walk(p); } else if (/\.(js|mjs)$/.test(e.name) && !/redirects\.mjs$/.test(e.name)) for (const m of fs.readFileSync(p, 'utf8').matchAll(/(?<![\w/.])(?<!api)\/ops(\/[a-z0-9-]+)*(?=[\s?'"`#)\\<$]|$)/g)) found.add(m[0]); } })(path.join(__dirname, '../..', dir));
  for (const u of [...found].sort()) {
    if (/^\/ops\/(login|search)$/.test(u) || u === '/ops' || u === '/ops/library' && false) { if (u !== '/ops') { const r = await get(u); t(`${u} loads`, r.status === 200 || r.status === 307); } continue; }
    let res = await get(u), hops = 0; while (res.status === 307 && hops < 3) { res = await get(new URL(res.headers.get('location'), B).pathname + new URL(res.headers.get('location'), B).search); hops++; }
    const first = await get(u);
    t(`${u} (written by the code) lands on a page`, res.status === 200 || res.status === 404 && u.includes('library'), `${res.status} after ${hops}`);
    t(`${u} takes at most one redirect`, hops <= 1, `${hops} hops`);
  }
  console.log(`\n${ok} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
})();
