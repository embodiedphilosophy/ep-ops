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
// Board A (Teacher Inbox portal): one window, no tab row; a stage strip of count cards; quiet links under it
t('Teachers has no tab row', !/aria-label="teachers views"/.test(tb));
const strip = (tb.match(/<nav class="ib-strip" aria-label="Stages">(.*?)<\/nav>/s)?.[1] || ''), cards = [...strip.matchAll(/<a [^>]*>.*?<span>([^<]*)<\/span><\/a>/gs)].map(m => m[1]);
t('the stage strip: Needs our reply, Waiting on them, Said yes, Onboarding behind, Drafts, Everyone', JSON.stringify(cards) === JSON.stringify(['Needs our reply', 'Waiting on them', 'Said yes', 'Onboarding behind', 'Drafts', 'Everyone']), cards.join(','));
t('every card shows a count', [...strip.matchAll(/<b>(\d+)<\/b>/g)].length === 6);
const more = tb.match(/<p class="ib-more"[^>]*>(.*?)<\/p>/s)?.[1] || '';
for (const [label, href] of [['Address book', 'view=directory'], ['Sessions to fill', 'view=sessions'], ['Teacher reminders', 'view=reminders']]) t(`quiet link: ${label}`, new RegExp(`href="/ops/teachers\\?${href}"[^>]*>${label}<`).test(more), more.slice(0, 200));
for (const l of ['Declined', 'Sent', 'Archived']) t(`quiet link: ${l}`, new RegExp(`folder=${l.toLowerCase()}`).test(more));
t('the old folder chips are gone', !/aria-label="Folders"/.test(tb));
t('no "Where this stands" box in the rail', !/<aside[^>]*>[\s\S]*Where this stands<\/h4>/.test(tb));
// Polish: a list row never says the same thing twice (pill + hint); one Program Design link in the rail; the eyebrow stays on one line
// seed one series invitation without an agreement and have it accepted (the mock records the writes); the list read is cached up to a minute
const post = (u, body) => fetch(B + u, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: `ep_ops=${ck('jacob@embodiedphilosophy.com')}` }, body: JSON.stringify(body) }).then(r => r.json()).catch(() => ({}));
const series = [...tb.matchAll(/value="(series:[^"]+)"/g)].map(m => m[1])[0] || [...(await (await get('/ops/teachers?view=invitations&new=1')).text()).matchAll(/value="(series:[^"]+)"/g)].map(m => m[1])[0];
const made = await post('/api/ops/faculty', { action: 'create', name: 'Polish Test', email: 'polish.nav@example.com', kind: 'Lecture', offering: series, fee: '250', fee_unit: 'session', template: '', message: 'Dear Polish, would you teach with us?' });
const acc = made.link ? await post('/api/invite', { token: made.link.split('/invite/')[1], action: 'accept' }) : {};
t('a series invitation without an agreement is made and accepted', made.ok && acc.status === 'accepted', [made.ok, acc]);
let yes = '';
for (let k = 0; k < 8; k++) { yes = await (await get('/ops/teachers?view=invitations&folder=confirmed')).text(); if (/Polish Test/.test(yes)) break; await new Promise(r => setTimeout(r, 10000)); }
const pt = await (await get(`/ops/teachers?view=invitations&folder=confirmed&t=${encodeURIComponent(`inv:${made.id || made.invite?.id}`)}`)).text();
t('its rail has one Program Design link', (pt.match(/<a class="ib-person"[^>]*>[^<]*Program Design →</g) || []).length === 1, (pt.match(/<a class="ib-person"[^>]*>[^<]*Program Design →</g) || []));
t('a "Said yes" row shows it once (pill, no hint)', /ib-pill ok">Said yes</.test(yes) && !/<em[^>]*>Said yes<\/em>/.test(yes));
t('the rail has no "Set up in Program Design" link (the box has it)', !/Set up in Program Design/.test(tb + yes + pt));
t('the header eyebrow truncates to one line', /\.ib-eyebrow\s*\{[^}]*white-space:\s*nowrap[^}]*text-overflow:\s*ellipsis/.test(fs.readFileSync(new URL('../../app/ops/ops.css', import.meta.url), 'utf8')));
t('?folder=behind loads', (await get('/ops/teachers?view=invitations&folder=behind')).status === 200);
// the other Teacher Outreach pages open from those links, show no tab row, and offer the way back
for (const u of ['/ops/teachers?view=planning', '/ops/teachers?view=review', '/ops/teachers?view=reminders', '/ops/teachers?view=match', '/ops/teachers?view=onboarding', '/ops/teachers?view=sessions', '/ops/teachers?view=directory']) {
  const h = await (await get(u)).text();
  t(`${u} has no tab row and links back to the Inbox`, !/aria-label="teachers views"/.test(h) && /class="ops-back"[^>]*><a href="\/ops\/teachers">← (<!-- -->)?Inbox</.test(h));
}
const nw = await (await get('/ops/teachers?view=invitations&new=1')).text();
t('a new invitation opens in a pop-up over the inbox', /class="ib-pop"/.test(nw) && /class="ib-grid"/.test(nw));
const pp = await (await get('/ops/programs')).text();
t('Programs’ teacher line links to Gaps', /aria-label="Teachers, next 90 days"/.test(pp) ? /href="\/ops\/teachers\?view=sessions/.test(pp) : true);
const st = await get('/ops/staff?view=invitations'); t('/ops/staff?view=invitations is sent to Teachers', st.status === 307 && st.headers.get('location').includes('/ops/teachers'));
console.log(bad ? `\n${bad} FAILED` : '\nall passed'); process.exit(bad ? 1 : 0);
