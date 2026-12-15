// Teachers & Programs phase 1: the sidebar, Helpdesk / Staff / Teachers, who gets a 403, and the old addresses.
// Needs run.sh running (app on :3100, OPS_SECRET from env.sh). node scripts/ops-test/teachers-nav.mjs
import crypto from 'node:crypto';
import fs from 'node:fs';
const B = 'http://localhost:3100', secret = fs.readFileSync(new URL('./out/ops_secret', import.meta.url), 'utf8').trim();
const ck = email => { const b = Buffer.from(JSON.stringify({ email, exp: Date.now() + 864e5 })).toString('base64url'); return `${b}.${crypto.createHmac('sha256', secret).update(b).digest('base64url')}`; };
const get = (u, who = 'jacob@embodiedphilosophy.com') => fetch(B + u, { redirect: 'manual', headers: { Cookie: `ep_ops=${ck(who)}` } });
let bad = 0; const t = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + x}`); if (!ok) bad++; };
const links = html => [...html.matchAll(/<nav class="ops-nav[^"]*"[^>]*>(.*?)<\/nav>/gs)].map(m => [...m[1].matchAll(/<a [^>]*href="([^"]+)"[^>]*>([^<]*)/g)].map(x => x[2].trim()));
const J = 'jacob@embodiedphilosophy.com', IRENE = 'irene@example.com', FLOSS = 'floss@example.com';

const jh = await (await get('/ops')).text(), [jm, jmore] = links(jh);
// Dec 15 2026: grouped into Programs, Marketing, Content and Support; Helpdesk is Customer Service
t('director sidebar: Today, EP A–Z, then Program Design, Teacher Outreach, Mentorship, Campaigns…; Customer Service', ['Today', 'EP A–Z', 'Program Design', 'Teacher Outreach', 'Mentorship', 'Campaigns'].every((l, i) => jm[i] === l) && jm.includes('Customer Service') && !jm.includes('Students') && !jm.includes('People'), jm.join(','));
t('under the line: Staff, Business, Settings', JSON.stringify(jmore) === JSON.stringify(['Staff', 'Business', 'Settings']), jmore.join(','));
const ih = await (await get('/ops', IRENE)).text(), [, imore] = links(ih);
t('the GM sees Staff under the line', (imore || []).includes('Staff'), (imore || []).join(','));
const fh = await (await get('/ops', FLOSS)).text(), [fm, fmore] = links(fh);
t('a project manager does not see Staff', !(fmore || []).includes('Staff') && !fm.includes('Staff'), `${fm} | ${fmore}`);

t('/ops/staff: 200 for the director', (await get('/ops/staff')).status === 200);
t('/ops/staff: 200 for the GM', (await get('/ops/staff', IRENE)).status === 200);
t('/ops/staff: 403 for everyone else', (await get('/ops/staff', FLOSS)).status === 403);
t('/ops/staff/<someone else>: 403 for a non-director', (await get(`/ops/staff/${J}`, FLOSS)).status === 403);
t('/ops/staff/<self>: 200 (own hours)', (await get(`/ops/staff/${FLOSS}`, FLOSS)).status === 200);
const h = await get('/ops/hours', FLOSS); t('/ops/hours sends staff to their own record', h.status === 307 && h.headers.get('location').includes(`/ops/staff/${encodeURIComponent(FLOSS)}`), h.headers.get('location'));
const bz = await get('/ops/business', FLOSS); t('/ops/business: 403 without the right', bz.status === 403, bz.status);
t('/ops/business: 200 for the director', (await get('/ops/business')).status === 200);

for (const [old, want] of [['/ops/students', '/ops/helpdesk'], ['/ops/students?view=support', '/ops/helpdesk?view=support'], ['/ops/people', '/ops/staff'],
  ['/ops/people?view=invitations', '/ops/teachers?view=invitations'], ['/ops/people?view=review', '/ops/teachers?view=review'], ['/ops/people?tab=onboarding', '/ops/teachers'], ['/ops/people/a@b.co', '/ops/staff/a@b.co']]) {
  const r = await get(old), loc = r.headers.get('location') || ''; t(`${old} → ${want}`, r.status === 307 && loc.startsWith(want), `${r.status} ${loc}`);
}
for (const u of ['/ops/helpdesk', '/ops/teachers', '/ops/teachers?view=sessions', '/ops/teachers?view=directory', '/ops/teachers?view=directory&f=follow&q=a', '/ops/teachers?view=sessions&open=1', '/ops/teachers?view=invitations', '/ops/teachers?view=onboarding', '/ops/teachers?view=review', '/ops/teachers?view=planning', '/ops/teachers?view=reminders', '/ops/teachers?view=match', '/ops/teachers?view=invitations&new=1', '/ops/staff?view=hours', '/ops/staff?needs=profile']) t(`${u} loads`, (await get(u)).status === 200);
const tb = await (await get('/ops/teachers')).text();
const tabs = [...(tb.match(/<nav class="ops-filters" aria-label="teachers views">(.*?)<\/nav>/s)?.[1] || '').matchAll(/<a [^>]*>([^<]*)<\/a>/g)].map(m => m[1]);
t('Teachers tabs: Inbox, Gaps, People and nothing else', JSON.stringify(tabs) === JSON.stringify(['Inbox', 'Gaps', 'People']), tabs.join(','));
t('no Invitations under Programs', !/Invitations/.test(await (await get('/ops/programs')).text().then(x => x.replace(/<nav class="ops-nav[\s\S]*?<\/nav>/g, ''))));
for (const [u, lit] of [['/ops/teachers?view=planning', 'Inbox'], ['/ops/teachers?view=review', 'People'], ['/ops/teachers?view=reminders', 'People'], ['/ops/teachers?view=match', 'People'], ['/ops/teachers?view=onboarding', 'People'], ['/ops/teachers?view=sessions', 'Gaps']]) {
  const h = await (await get(u)).text(), on = h.match(/<nav class="ops-filters" aria-label="teachers views">.*?<a [^>]*aria-current="page"[^>]*>([^<]*)<\/a>/s)?.[1];
  t(`${u} lights ${lit}`, on === lit, on);
}
const nw = await (await get('/ops/teachers?view=invitations&new=1')).text();
t('a new invitation opens in a drawer over the inbox', /class="ops-drawer ib-drawer"/.test(nw) && /class="ib-grid"/.test(nw));
const pp = await (await get('/ops/programs')).text();
t('Programs’ teacher line links to Gaps', /aria-label="Teachers, next 90 days"/.test(pp) ? /href="\/ops\/teachers\?view=sessions/.test(pp) : true);
const st = await get('/ops/staff?view=invitations'); t('/ops/staff?view=invitations is sent to Teachers', st.status === 307 && st.headers.get('location').includes('/ops/teachers'));
console.log(bad ? `\n${bad} FAILED` : '\nall passed'); process.exit(bad ? 1 : 0);
