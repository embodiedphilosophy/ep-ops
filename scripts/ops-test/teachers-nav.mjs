// Teachers & Programs phase 1: the sidebar, Helpdesk / Staff / Teachers, who gets a 403, and the old addresses.
// Needs run.sh running (app on :3100, OPS_SECRET from env.sh). node scripts/ops-test/teachers-nav.mjs
import crypto from 'node:crypto';
import fs from 'node:fs';
const B = 'http://localhost:3100', secret = fs.readFileSync(new URL('./out/ops_secret', import.meta.url), 'utf8').trim();
const ck = email => { const b = Buffer.from(JSON.stringify({ email, exp: Date.now() + 864e5 })).toString('base64url'); return `${b}.${crypto.createHmac('sha256', secret).update(b).digest('base64url')}`; };
const get = (u, who = 'jacob@embodiedphilosophy.com') => fetch(B + u, { redirect: 'manual', headers: { Cookie: `ep_ops=${ck(who)}` } });
// Refused: a 403, or (because /ops streams its Loading frame before the page decides) a 200 carrying Next's 403 fallback and none of the page
const allowed = async r => r.status === 200 && !/NEXT_HTTP_ERROR_FALLBACK;403/.test(await r.text());
const refused = async r => r.status === 403 || (r.status === 200 && /NEXT_HTTP_ERROR_FALLBACK;403/.test(await r.text()));
let bad = 0; const t = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + x}`); if (!ok) bad++; };
const links = html => [...html.matchAll(/<nav class="ops-nav[^"]*"[^>]*>(.*?)<\/nav>/gs)].map(m => [...m[1].matchAll(/<a [^>]*href="([^"]+)"[^>]*>([^<]*)/g)].map(x => x[2].trim()));
const J = 'jacob@embodiedphilosophy.com', IRENE = 'irene@example.com', FLOSS = 'floss@example.com';

const jh = await (await get('/ops')).text(), [jm, jmore] = links(jh);
// Dec 17 2026 (lib/ops/nav.js): Today and EP A–Z, then the groups in this order: Content, Programming, Marketing, Website, Support. Checked by the
// first place of each group, so a place renamed or added inside a group doesn't break it; Helpdesk is Customer Service, no Students or People
const firsts = ['Social Media', 'Calendar', 'Campaigns', 'Course Library', 'Customer Service'].map(l => jm.indexOf(l));
t('director sidebar: Today, EP A–Z, then Content, Programming, Marketing, Website, Support', jm[0] === 'Today' && jm[1] === 'EP A–Z' && firsts.every((x, k) => x > 1 && (k === 0 || x > firsts[k - 1])) && ['Program Design', 'Teacher Outreach', 'Mentorship'].every(l => jm.includes(l)) && !jm.includes('Students') && !jm.includes('People'), jm.join(','));
t('under the line: Staff, Business, Settings', JSON.stringify(jmore) === JSON.stringify(['Staff', 'Business', 'Settings']), jmore.join(','));
const ih = await (await get('/ops', IRENE)).text(), [, imore] = links(ih);
t('the GM sees Staff under the line', (imore || []).includes('Staff'), (imore || []).join(','));
const fh = await (await get('/ops', FLOSS)).text(), [fm, fmore] = links(fh);
t('a project manager does not see Staff', !(fmore || []).includes('Staff') && !fm.includes('Staff'), `${fm} | ${fmore}`);

t('/ops/staff: open for the director', await allowed(await get('/ops/staff')));
t('/ops/staff: open for the GM', await allowed(await get('/ops/staff', IRENE)));
t('/ops/staff: refused (403) for everyone else', await refused(await get('/ops/staff', FLOSS)));
t('/ops/staff/<someone else>: refused (403) for a non-director', await refused(await get(`/ops/staff/${J}`, FLOSS)));
t('/ops/staff/<self>: open (own hours)', await allowed(await get(`/ops/staff/${FLOSS}`, FLOSS)));
const h = await get('/ops/hours', FLOSS); t('/ops/hours sends staff to their own record', h.status === 307 && h.headers.get('location').includes(`/ops/staff/${encodeURIComponent(FLOSS)}`), h.headers.get('location'));
t('/ops/business: refused (403) without the right', await refused(await get('/ops/business', FLOSS)));
t('/ops/business: open for the director', await allowed(await get('/ops/business')));

for (const [old, want] of [['/ops/students', '/ops/helpdesk'], ['/ops/students?view=support', '/ops/helpdesk?view=support'], ['/ops/people', '/ops/staff'],
  ['/ops/people?view=invitations', '/ops/teachers?view=invitations'], ['/ops/people?view=review', '/ops/teachers?view=review'], ['/ops/people?tab=onboarding', '/ops/teachers'], ['/ops/people/a@b.co', '/ops/staff/a@b.co']]) {
  const r = await get(old), loc = r.headers.get('location') || ''; t(`${old} → ${want}`, r.status === 307 && loc.startsWith(want), `${r.status} ${loc}`);
}
for (const u of ['/ops/helpdesk', '/ops/teachers', '/ops/teachers?view=sessions', '/ops/teachers?view=directory', '/ops/teachers?view=directory&f=follow&q=a', '/ops/teachers?view=sessions&open=1', '/ops/teachers?view=invitations', '/ops/teachers?view=onboarding', '/ops/teachers?view=review', '/ops/teachers?view=planning', '/ops/teachers?view=reminders', '/ops/teachers?view=match', '/ops/teachers?view=invitations&new=1', '/ops/staff?view=hours', '/ops/staff?needs=profile']) t(`${u} loads`, (await get(u)).status === 200);
const tb = await (await get('/ops/teachers')).text();
// Board A (Teacher Inbox portal): one window, no tab row; a stage strip of count cards; quiet links under it
t('Teachers has no tab row', !/aria-label="teachers views"/.test(tb));
// Dec 18 2026 (later): the stages and the quieter folders are one dropdown with counts at the head of the conversation list, not a line in the card
const folderSel = tb.match(/<section class="ib-list"[\s\S]*?<select[^>]*>([\s\S]*?)<\/select>/)?.[1] || '';
const folders = [...folderSel.matchAll(/<option value="([^"]*)"[^>]*>([^<]*)<\/option>/g)].map(m => [m[1], m[2].replace(/<!-- -->/g, '')]);
t('the folder dropdown: Everyone, the stages, then Declined, Held back, Sent, Archived, each with a count', folders.map(f => f[0]).join() === 'inbox,needs,waiting,confirmed,behind,drafts,declined,held,sent,archived' && folders.every(f => /· \d+$/.test(f[1])), folders.map(f => f[1]).join(' | '));
t('no stage line in the card any more', !/ib-fill-stages/.test(tb));
t('the Sessions to fill card is at the top', /<section class="ib-fill" aria-label="Sessions to fill">/.test(tb) && !/class="ib-strip"/.test(tb));
const more = tb.match(/<p class="ib-more"[^>]*>(.*?)<\/p>/s)?.[1] || '';
for (const [label, href] of [['Address book', 'view=invitations&(amp;)?ab=1'], ['Teacher reminders', 'view=invitations&(amp;)?rem=1']]) t(`quiet link: ${label}`, new RegExp(`href="/ops/teachers\\?${href}"[^>]*>${label}<`).test(more), more.slice(0, 200));
t('Sessions to fill opens from the card, not a quiet link', /class="ib-fill"[\s\S]*?href="\/ops\/teachers\?view=invitations&(amp;)?gaps=1"/.test(tb) && !/>Sessions to fill</.test(more));
t('Declined, Sent and Archived moved into the folder dropdown', !/folder=(declined|sent|archived)/.test(more));
// The address book (Dec 18 2026): a pop-up over the inbox; the older ?view=directory opens it too, a person's record inside it
for (const u of ['/ops/teachers?view=invitations&ab=1', '/ops/teachers?view=directory']) {
  const a = await (await get(u)).text();
  t(`${u}: the address book pops up over the inbox`, /class="ib-pop wide"/.test(a) && /<h2>Address book<\/h2>/.test(a) && /class="ib-grid"/.test(a) && /class="td-list"/.test(a));
}
const abp = await (await get('/ops/teachers?view=invitations&ab=1')).text();
const person = [...abp.matchAll(/<ul class="td-list"[\s\S]*?href="([^"]*at=[^"]*)"/g)][0]?.[1];
t('choosing a person keeps the address book open', !!person && /ab=1/.test(person), person);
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
t('Programs’ teacher line links to Sessions to fill', /aria-label="Teachers, next 90 days"/.test(pp) ? /href="\/ops\/teachers\?view=invitations&(amp;)?gaps=1/.test(pp) : true);
// Sessions to fill (Dec 18 2026): a wide pop-up over the inbox, with the program toggle; its Write to someone opens the composer over the
// inbox, and closing that composer comes back to Sessions to fill on the same program. The older ?view=sessions opens the same pop-up.
for (const u of ['/ops/teachers?view=invitations&gaps=1', '/ops/teachers?view=sessions']) {
  const g = await (await get(u)).text();
  t(`${u}: Sessions to fill pops up over the inbox`, /class="ib-pop wide"/.test(g) && /<h2>Sessions to fill<\/h2>/.test(g) && /class="ib-grid"/.test(g));
}
const gpage = await (await get('/ops/teachers?view=invitations&gaps=1')).text();
t('Sessions to fill: no count cards, no "next open session" button, one list by date', /class="gp-list"/.test(gpage) && !/class="sf-tiles/.test(gpage) && !/Invite for the next open session/.test(gpage) && !/class="sf-card"/.test(gpage));
t('...with no second Meditation Resolution', !/>Meditation Resolution<\/a>/.test(gpage));
const progSel = gpage.match(/<div class="gp-bar">[\s\S]*?<select[^>]*>([\s\S]*?)<\/select>/)?.[1] || '';
const progOpts = [...progSel.matchAll(/<option value="([^"]*)"[^>]*>([^<]*)<\/option>/g)].map(m => m[1]);
t('the program is a dropdown: All programs, then each program', progOpts[0] === '' && progOpts.length > 2, progOpts.join(','));
const prog = progOpts[1] ? [null, `/ops/teachers?view=invitations&gaps=1&gp=${encodeURIComponent(progOpts[1].replace(/&amp;/g, '&'))}`, progOpts[1]] : null;
if (prog) {
  const one = await (await get(prog[1].replace(/&amp;/g, '&'))).text();
  const progs = [...new Set([...one.matchAll(/<span class="gp-prog"><i[^>]*><\/i>([^<]+)<\/span>/g)].map(m => m[1]))];
  t('choosing a program shows only its sessions', progs.length <= 1 && (!progs.length || progs[0] === prog[2].replace(/&amp;/g, '&')), progs.join(','));
}
const wr = [...gpage.matchAll(/href="([^"]*from=gaps[^"]*)"[^>]*>(Write to someone|Invite formally)</g)][0];
t('Write to someone opens the composer over the inbox', !!wr && /view=invitations/.test(wr[1]) && /for=/.test(wr[1]) && !/gaps=1/.test(wr[1]), wr?.[1]);
if (wr) {
  const cp = await (await get(wr[1].replace(/&amp;/g, '&'))).text();
  t('...the composer pop-up is open, and closing it comes back to Sessions to fill', /class="ib-pop"/.test(cp) && /Write to a teacher/.test(cp) && !/<h2>Sessions to fill<\/h2>/.test(cp));
}
const st = await get('/ops/staff?view=invitations'); t('/ops/staff?view=invitations is sent to Teachers', st.status === 307 && st.headers.get('location').includes('/ops/teachers'));
console.log(bad ? `\n${bad} FAILED` : '\nall passed'); process.exit(bad ? 1 : 0);
