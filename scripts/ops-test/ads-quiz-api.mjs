// Ads › Quiz at API level (needs the app on :3100 started by ads-quiz.sh with MOCK_QUIZ=<phase>). `source env.sh`, then: node ads-quiz-api.mjs <phase>
//   off     the Practice Report not connected      rich   300 finished + 140 who only started, every column     basic  the same people on the first view only
//   tiny    12 people                              empty  nobody                                                broken a connection string that goes nowhere (loopback), with a made-up password
// Everything here goes through the app's own API and pages as different people, and checks the answers against quiz-expected.json (see ads-quiz.mjs). Nothing real is contacted.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PHASE = process.argv[2] || 'off';
const B = 'http://localhost:3100';
const here = path.dirname(fileURLToPath(import.meta.url));
const cookie = who => execFileSync('node', [path.join(here, 'cookie.mjs'), who]).toString().trim();
const DIR = fs.readFileSync(path.join(here, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
const X = JSON.parse(fs.readFileSync(path.join(here, 'quiz-expected.json'), 'utf8'));
let bad = 0; const ck = (n, c, x = '') => { if (c) console.log('ok  ', n); else { bad++; console.log('FAIL', n, String(x).slice(0, 500)); } };
const call = async (url, c = DIR) => { const r = await fetch(B + url, { redirect: 'manual', headers: { Cookie: `ep_ops=${c}` } }); const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch {} return { status: r.status, text, j, type: r.headers.get('content-type') || '' }; };
const PERSON = /Synthetic Person|synthetic\.person|synthetic-sid|ghost-sid|example\.invalid/;
const appLog = () => { try { return fs.readFileSync(path.join(here, 'out/next.log'), 'utf8'); } catch { return ''; } };

(async () => {
  console.log('-- who may read the quiz');
  for (const [who, email, want] of [['director (Jacob)', null, 200], ['Rebecka (Ads role)', 'rebecka@example.com', 200], ['Floss', 'floss@example.com', 403], ['Irene', 'irene@example.com', 403], ['Ichha', 'ichha@example.com', 403], ['a teacher', 'abha@example.com', 403]]) {
    const c = email ? cookie(email) : DIR, a = await call('/api/ops/ads-quiz?f=90', c), pg = await call('/ops/ads?view=quiz', c);
    ck(`${who}: the quiz API answers ${want}, as JSON`, a.status === want && /json/.test(a.type) && a.j !== null, `${a.status} ${a.type}`);
    ck(`${who}: the Quiz tab ${want === 200 ? 'opens' : 'is not shown'}`, want === 200 ? pg.status === 200 && />Quiz<\/a>/.test(pg.text) : pg.status !== 200 || !/>Quiz<\/a>/.test(pg.text));
  }
  ck('signed out, the API answers 403 and no page', (await fetch(B + '/api/ops/ads-quiz')).status === 403);
  const tabs = (await call('/ops/ads?view=quiz')).text; const order = ['Campaigns', 'Creative results', 'Audience library', 'Safety net', 'Audience insights', 'Quiz', 'What we’ve learned'].map(n => tabs.indexOf(`>${n}</a>`));
  ck('the Ads tabs: Campaigns, Creative results, Audience library, Safety net, Audience insights, Quiz, What we’ve learned, in that order', order.every((p, i) => p > 0 && (!i || p > order[i - 1])), order.join());
  const rb = cookie('rebecka@example.com');
  ck('Rebecka still cannot open Business', (await call('/ops/business', rb)).status !== 200);

  const q = async f => (await call(`/api/ops/ads-quiz?f=${f}`)).j;
  if (PHASE === 'off') {
    const j = await q('90');
    ck('not connected: the API says so with what to do, and the page does not break', j.connected === false && /isn’t connected yet/.test(j.reason) && /REPORT_DATABASE_URL/.test(j.todo));
    const ins = await call('/ops/ads?view=insights');
    ck('the Audience insights page has no Quiz link when the quiz is not connected', ins.status === 200 && !/See the whole picture on the Quiz tab/.test(ins.text));
  }
  if (PHASE === 'broken') {
    const r = await call('/api/ops/ads-quiz?f=90');
    ck('a database that cannot be reached: still JSON, ok:false, a plain reason', r.status === 200 && /json/.test(r.type) && r.j.connected === true && r.j.ok === false && /couldn’t be read|took too long/.test(r.j.error), r.text);
    const chk = await call('/api/ops/report-check');
    ck('the report-check page fails the same way: JSON, a plain problem, no address and no password', chk.status === 200 && chk.j && chk.j.ok === false && typeof chk.j.problem === 'string' && !/made-up-password-xyz|127\.0\.0\.1|postgresql:\/\//.test(chk.text), chk.text);
    ck('and the answer, the page and the app’s own log never contain the address or the password', ![r.text, (await call('/ops/ads?view=quiz')).text, appLog()].some(t => /made-up-password-xyz|127\.0\.0\.1:1|postgresql:\/\//.test(t)));
  }
  if (PHASE === 'rich' || PHASE === 'basic') {
    const j = await q('90'), E = X['90'];
    ck('90 days: 200 people, 70 before; the top result is vira with 50 (14 before)', j.ok && j.people.now === E.total[0] && j.people.prev === E.total[1] && j.rasas[0].key === 'vira' && j.rasas[0].now === 50 && j.rasas[0].prev === 14);
    ck('the same answer over HTTP as in node: 8 results ranked, 6 statements, weeks 12, months 6', j.rasas.length === 8 && j.statements.length === 6 && j.weeks.length === 12 && j.months.length === 6);
    for (const f of ['30', '365', 'all']) { const k = await q(f); ck(`?f=${f}: ${X[f].total[0]} people`, k.ok && k.people.now === X[f].total[0] && k.f === f); }
    ck('a period it does not know is read as 90', (await q('bogus')).f === '90');
    ck('a second read in a row is served from memory', (await q('90')).cached === true);
    ck('the questions: ' + (PHASE === 'rich' ? 'sixteen with the optional step run' : 'six without it, the ten missing named'), PHASE === 'rich' ? j.questions.length === 16 && j.columns.missing.length === 0 : j.questions.length === 6 && j.columns.missing.length === 10 && j.from.ref === null);
    const any = [JSON.stringify(j), (await call('/ops/ads?view=quiz')).text];
    ck('no name, email or visitor id in the answer or the page', !any.some(t => PERSON.test(t)) && !/@\w/.test(JSON.stringify(j)));
    const ins = await call('/ops/ads?view=insights');
    ck('the Audience insights page links to the Quiz tab', /See the whole picture on the Quiz tab/.test(ins.text) && /href="\/ops\/ads\?view=quiz"/.test(ins.text));
    const chk = await call('/api/ops/report-check');
    ck('report-check is for directors and answers JSON; with no real database it says so plainly and prints no address', chk.status === 200 && chk.j && !/postgres/i.test(chk.text), chk.text);
    ck('report-check is closed to Rebecka', (await call('/api/ops/report-check', rb)).status === 401);
  }
  if (PHASE === 'tiny') {
    const j = await q('90');
    ck('12 people: ok, early, no statements, a note', j.ok && j.people.now === 12 && j.early && j.statements.length === 0 && /Not enough people yet/.test(j.statementsNote));
    ck('and not one cell of any two-way table is shown', j.questions.every(x => x.cross.rows.every(r => r.cells.every(c => c.count === null))) && j.months.every(m => m.cells.every(c => c.count === null)) && j.from.mix.rows.every(r => r.cells.every(c => c.count === null)));
  }
  if (PHASE === 'empty') {
    const j = await q('90'); ck('nobody: ok, zero, a note, the page still opens', j.ok && j.people.now === 0 && j.statements.length === 0 && (await call('/ops/ads?view=quiz')).status === 200);
  }
  console.log(bad ? `\n${bad} failed` : '\nall passed'); process.exit(bad ? 1 : 0);
})();
