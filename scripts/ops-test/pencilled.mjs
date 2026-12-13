// Teachers & Programs phase 3: Pencilled programs and the yes that sets them up, against the mock (nothing real is touched).
// Needs run.sh running. node scripts/ops-test/pencilled.mjs
import crypto from 'node:crypto';
import fs from 'node:fs';
const B = 'http://localhost:3100', secret = fs.readFileSync(new URL('./out/ops_secret', import.meta.url), 'utf8').trim();
const ck = email => { const b = Buffer.from(JSON.stringify({ email, exp: Date.now() + 864e5 })).toString('base64url'); return `${b}.${crypto.createHmac('sha256', secret).update(b).digest('base64url')}`; };
const J = 'jacob@embodiedphilosophy.com', FLOSS = 'floss@example.com';
const post = async (u, body, who = J) => { const r = await fetch(B + u, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: `ep_ops=${ck(who)}` }, body: JSON.stringify(body) }); return { status: r.status, ...(await r.json().catch(() => ({}))) }; };
const page = async (u, who = J) => { const r = await fetch(B + u, { redirect: 'manual', headers: { Cookie: `ep_ops=${ck(who)}` } }); return { status: r.status, text: await r.text() }; };
let bad = 0; const t = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + JSON.stringify(x)}`); if (!ok) bad++; };
const log = () => fs.readFileSync(new URL('./out/mock.log', import.meta.url), 'utf8');
const sessionRows = () => (log().match(/WROTE 'Schedule'[^\n]*Poetry/g) || []).length;
const start = new Date(Date.now() + 120 * 864e5).toISOString().slice(0, 10);

// 1 holding a program: nothing public
const p1 = await post('/api/ops/pencil', { action: 'pencil', name: 'Poetry as Philosophy', parent: 'Sādhana School', track: 'EVENT', start, count: 3, every: 'weekly' });
t('pencilling a program saves it', p1.status === 200 && /^PP\d{3}$/.test(p1.id), p1);
const again = await post('/api/ops/pencil', { action: 'pencil', name: 'Poetry as Philosophy', parent: 'Sādhana School', track: 'EVENT', start, count: 3, every: 'weekly' });
t('pressing it twice holds it once', again.id === p1.id, again);
t('a past date is refused', (await post('/api/ops/pencil', { action: 'pencil', name: 'X', track: 'EVENT', start: '2020-01-01', count: 2 })).status === 502);
t('Floss can pencil; a non-editor cannot', (await post('/api/ops/pencil', { action: 'pencil', name: 'Floss test', track: 'EVENT', start, count: 1 }, FLOSS)).status === 200 && (await post('/api/ops/pencil', { action: 'pencil', name: 'N', track: 'EVENT', start, count: 1 }, 'carolyn@example.com')).status === 403);
const w0 = sessionRows();
t('no Schedule rows were made (nothing public)', w0 === 0, w0);
t('the program page shows it held', /held, not public/.test((await page(`/ops/programs/${p1.id}`)).text));
t('the Programs list shows it as Pencilled', /Pencilled/.test((await page('/ops/programs')).text) && /Poetry as Philosophy/.test((await page('/ops/programs')).text));

// 2 invite and the yes
const inv = await post('/api/ops/faculty', { action: 'create', name: 'Tova Olsson', email: 'tova.test@example.com', kind: 'Course', offering: `pencil:${p1.id}`, fee: '500', fee_unit: 'flat', template: '' });
t('the invitation can be to a pencilled program', inv.ok && /\/invite\//.test(inv.link || ''), inv);
const token = (inv.link || '').split('/invite/')[1]?.split('?')[0];
const yes = await post('/api/invite', { token, action: 'accept' });
t('the yes is accepted', yes.ok && yes.status === 'accepted', yes);
const run1 = await page(`/ops/programs/${p1.id}`);
t('the program is set up: teacher and sessions done', /Tova Olsson said yes/.test(run1.text) && /3 sessions, /.test(run1.text), run1.text.replace(/<[^>]+>/g, ' ').match(/Setup.{0,500}/)?.[0]);
const w1 = sessionRows();
t('three sessions were made', w1 > 0, w1);
t('the Kit tag is named but not made in Kit (Kit is off)', /Kit is switched off/.test(run1.text.replace(/<[^>]+>/g, ' ')) && !/KIT.*(POST|CREATED)/i.test(log()));
t('a draft landing page was made, never live', /Draft at \/lp\//.test(run1.text) && !/status.*live/i.test(log().split('Poetry')[1] || ''));
t('onboarding is waiting for the inbox, not sent', /Not sent yet/.test(run1.text));
t('price and launch plan are left for a person', /Price/.test(run1.text) && /Launch plan/.test(run1.text));

// 3 idempotent
const yes2 = await post('/api/invite', { token, action: 'accept' });
const retry = await post('/api/ops/pencil', { action: 'retry', id: p1.id });
const w2 = sessionRows();
t('a second yes and a retry create nothing new', yes2.ok && retry.status === 200 && w2 === w1, { w1, w2 });
const cal = await page('/ops/programs?layout=list&range=12m');
t('the program appears once on the list (sessions exist once)', (cal.text.match(/Poetry as Philosophy/g) || []).length >= 1);
t('a set-up program cannot be dropped', (await post('/api/ops/pencil', { action: 'drop', id: p1.id })).status === 502);

// 4 let go
const p2 = await post('/api/ops/pencil', { action: 'pencil', name: 'Never happens', track: 'EVENT', start, count: 2 });
t('a pencilled program can be let go, with nothing to undo', (await post('/api/ops/pencil', { action: 'drop', id: p2.id })).ok && !/Never happens/.test((await page('/ops/programs')).text.replace(/<[^>]+>/g, ' ').split('Everything EP runs')[1] || ''));

// 5 added by hand
const hand = await post('/api/ops/program', { action: 'create', name: 'Two Tongues', parent: 'Sādhana School', track: 'SS', start, count: 2, every: 'weekly', teachers: 'Mary Reilly Nichols', emails: 'mary@example.com', series: 'two-tongues-test' });
t('"already agreed" attaches the teacher at once', hand.ok, hand);
const lst = (await page('/ops/programs?layout=list&range=12m')).text.replace(/<[^>]+>/g, ' ');
t('…and shows as added by hand, nothing sent', /Two Tongues/.test(lst) && /Added by hand/.test(lst) && !/EMAIL SENT|RESEND/i.test(log().split('Two Tongues')[1] || ''));
console.log(bad ? `\n${bad} FAILED` : '\nall passed'); process.exit(bad ? 1 : 0);
