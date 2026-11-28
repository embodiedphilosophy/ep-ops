// Ads › Quiz in node (no server): lib/ops/reportdata.js quizPicture and lib/ops/quizsay.js against the SYNTHETIC quiz in an in-process Postgres (PGlite), the same way the quiz's database is read in
// production (a read-only login that can read only the safe view and the events). Four made-up populations (REPORT_TEST_SET): rich (300 finished + 140 who only started, every column), basic (the
// same people on the first view only: what Jake has today), tiny (12 people) and empty (nobody). The expected numbers are in quiz-expected.json, worked out by quiz-expected.py: a separate port of
// the same formulas in another language, so the code is not checked against itself. Run: node scripts/ops-test/ads-quiz.mjs (no server needed).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

process.removeAllListeners('warning');
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '../..');
const X = JSON.parse(fs.readFileSync(path.join(here, 'quiz-expected.json'), 'utf8'));
let bad = 0; const ck = (n, c, x = '') => { if (c) console.log('ok  ', n); else { bad++; console.log('FAIL', n, String(x).slice(0, 600)); } };
const PERSON = /Synthetic Person|synthetic\.person|synthetic-sid|ghost-sid|example\.invalid|@/i;
const NAMES = { shringara: 'The Longing Seeker', hasya: 'The Playful Skeptic', karuna: 'The Heavy Heart', raudra: 'The Inner Fighter', vira: 'The Restless Mind', bhayanaka: 'The Guarded One', bibhatsa: 'The Resistant One', adbhuta: 'The Disenchanted Seeker' };
const byBiggest = (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]);
const load = async (set, tag) => { process.env.REPORT_TEST_DB = 'pglite'; if (set) process.env.REPORT_TEST_SET = set; else delete process.env.REPORT_TEST_SET; return import(`../../lib/ops/reportdata.js?${tag}`); };

// ---- not connected
delete process.env.REPORT_DATABASE_URL; delete process.env.REPORT_TEST_DB; delete process.env.REPORT_TEST_SET;
{
  const R0 = await import('../../lib/ops/reportdata.js?off');
  const p = await R0.quizPicture('90');
  ck('not connected: {connected:false} with what to do, and nothing throws', p.connected === false && /isn’t connected yet/.test(p.reason) && /REPORT_DATABASE_URL/.test(p.todo) && /report_stats/.test(p.todo), JSON.stringify(p));
  ck('not connected: the optional-columns check says the same', (await R0.quizOptionalColumns()).connected === false);
}

// ---- rich
const R = await load('rich', 'rich');
const P = {}; for (const f of ['30', '90', '365', 'all']) P[f] = await R.quizPicture(f);
const keyOf = rows => Object.fromEntries(rows.map(r => [r.key, r]));
console.log('-- the results, every period, against the expected numbers');
for (const f of ['30', '90', '365', 'all']) {
  const p = P[f], E = X[f], [n, v] = E.total;
  ck(`[${f}] connected and ok, nothing failed to read`, p.connected && p.ok && p.problems.length === 0, JSON.stringify(p.problems));
  ck(`[${f}] people who finished: ${n} now, ${f === 'all' ? 'no comparison' : v + ' before'}`, p.people.now === n && p.people.prev === (f === 'all' ? 0 : v) && p.hasPrev === (f !== 'all'));
  const want = Object.entries(E.rasa[0]).sort(byBiggest);
  ck(`[${f}] all the results ranked biggest first, ties by name (${want.slice(0, 3).map(w => w.join(' ')).join(', ')}…)`, p.rasas.map(r => r.key + ':' + r.now).join() === want.map(w => w.join(':')).join(), p.rasas.map(r => r.key + ':' + r.now).join());
  ck(`[${f}] each result’s count before`, p.rasas.every(r => r.prev === (f === 'all' ? 0 : (E.rasa[1][r.key] || 0))) && p.rasas.every(r => r.name === NAMES[r.key]));
  const s2 = Object.fromEntries(p.second.second.map(r => [r.key, r.now]));
  ck(`[${f}] the second result’s mix`, JSON.stringify(Object.entries(s2).sort()) === JSON.stringify(Object.entries(E.second[0]).sort()) && p.second.people.now === n);
  const pairs = Object.entries(E.pairs).filter(([, c]) => c >= 5).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 10);
  ck(`[${f}] the pairs: only those with 5 or more people, biggest first`, p.second.pairs.map(x => `${x.first}>${x.second}:${x.count}`).join() === pairs.map(([k, c]) => `${k}:${c}`).join(), p.second.pairs.map(x => `${x.first}>${x.second}:${x.count}`).join());
  ck(`[${f}] pairs under 5 are counted as hidden, never listed`, p.second.hiddenPairs === Object.values(E.pairs).filter(c => c < 5).length);
}
{
  const p = P['90'];
  ck('[90] vira 50 (25%), shringara 40, karuna and raudra 30 each (karuna first), hasya 20, then the three at 10 in name order', p.rasas.map(r => r.key).join() === 'vira,shringara,karuna,raudra,hasya,adbhuta,bhayanaka,bibhatsa' && p.rasas[0].now === 50 && p.rasas[0].prev === 14);
  ck('[30] shringara and vira tie at 20: shringara first', P['30'].rasas[0].key === 'shringara' && P['30'].rasas[1].key === 'vira' && P['30'].rasas[0].now === 20);
  ck('[90] pairs worked out by hand: vira then karuna 30, shringara then vira 30, karuna then shringara 30, vira then shringara 20, raudra then vira 20', p.second.pairs.slice(0, 5).map(x => `${x.first}>${x.second}:${x.count}`).sort().join() === 'karuna>shringara:30,raudra>vira:20,shringara>vira:30,vira>karuna:30,vira>shringara:20');
  ck('[365] nobody in the year before, so every “before” is 0 and there is nothing to compare', P['365'].people.prev === 0 && P['365'].rasas.every(r => r.prev === 0) && P['365'].hasPrev === true);
  ck('[all] everyone: 300, and the period says so', P.all.people.now === 300 && P.all.period === 'Everything so far' && P.all.prevPeriod === '');
  ck('[90] the period text names both periods', /to/.test(p.period) && /to/.test(p.prevPeriod) && p.prevLabel === 'the 90 days before' && P['365'].prevLabel === 'the year before' && P['365'].thisLabel === 'the last year');
  ck('an unknown period is read as 90', (await R.quizPicture('banana')).f === '90' && (await R.quizPicture(undefined)).f === '90');
}

console.log('-- every question: the answers, before, and how each result answered');
const QKEYS = { base: ['stage', 'draw', 'edge', 'fam', 'roles', 'heard'] };
{
  const p = P['90'], E = X['90'];
  const keys = p.questions.map(q => q.key);
  ck('[90] six questions from the first view, then the optional ones in the quiz’s order: stage draw edge fam roles heard p time when q streak rasa create address write door', keys.join() === 'stage,draw,edge,fam,roles,heard,p,time,when,q,streak,rasa,create,address,write,door', keys.join());
  ck('[90] no optional question is listed as missing', p.columns.missing.length === 0 && p.columns.present.length === 10);
  for (const k of ['stage', 'draw', 'edge', 'fam', 'roles', 'heard', 'p']) {
    const q = p.questions.find(x => x.key === k), now = E[k][0], was = E[k][1];
    ck(`[90] ${k}: people who answered ${E[k + '_n'][0]} (before ${E[k + '_n'][1]}), each answer’s count now and before`, q.total.now === E[k + '_n'][0] && q.total.prev === E[k + '_n'][1] && q.answers.every(a => a.now === (now[a.key] || 0) && a.prev === (was[a.key] || 0)) && q.answers.filter(a => a.now > 0).length === Object.keys(now).length, `${k} ${JSON.stringify(q.answers.map(a => [a.key, a.now, a.prev]))}`);
    ck(`[90] ${k}: biggest first, a tie in name order`, q.answers.every((a, i, l) => !i || l[i - 1].now > a.now || (l[i - 1].now === a.now && l[i - 1].key < a.key)));
  }
  ck('[90] a several-choice question counts a person once per value: draw adds up to more than the 200 who answered, stage to exactly 200', p.questions.find(q => q.key === 'draw').answers.reduce((n, a) => n + a.now, 0) > 200 && p.questions.find(q => q.key === 'stage').answers.reduce((n, a) => n + a.now, 0) === 200);
  ck('[90] roles: the 10% who skipped it are not counted as answering (180 of 200), and a repeated “seeker” counts once', p.questions.find(q => q.key === 'roles').total.now === 180 && p.questions.find(q => q.key === 'roles').answers.find(a => a.key === 'seeker').now === E.roles[0].seeker);
  console.log('-- how each result answered: the numbers, and nothing under 5');
  for (const k of ['stage', 'edge', 'roles', 'draw']) {
    const q = p.questions.find(x => x.key === k), want = E['x_' + k]; let cells = 0, shown = 0, hidden = 0, wrong = [];
    for (const row of q.cross.rows) for (const c of row.cells) {
      cells++; const n = (want[row.key] || {})[c.key] || 0;
      if (n >= 5) { shown++; if (c.count !== n || Math.abs(c.pct - (n / row.base) * 100) > 1e-9) wrong.push(`${row.key}/${c.key}`); } else { hidden++; if (c.count !== null || c.pct !== null) wrong.push(`${row.key}/${c.key} leaks ${n}`); }
    }
    ck(`[90] ${k}: ${cells} cells, ${shown} shown with the right count and share, ${hidden} hidden (under 5)`, wrong.length === 0 && shown > 0 && hidden > 0, wrong.join(' '));
    ck(`[90] ${k}: each row’s base is the people of that result who answered it, in the order of the ranking`, q.cross.rows.every(r => r.base === (X['90']['base_' + k][r.key] || 0)) && q.cross.rows.map(r => r.key).join() === p.rasas.filter(r => (X['90']['base_' + k][r.key] || 0) > 0).map(r => r.key).join(), JSON.stringify(q.cross.rows.map(r => [r.key, r.base])));
  }
  const edge = p.questions.find(q => q.key === 'edge'), vira = edge.cross.rows.find(r => r.key === 'vira'), rest = vira.cells.find(c => c.key === 'restlessness');
  ck('[90] by hand: of the 50 Restless Minds, 35 are stuck on “Body or mind will not settle” (70%); everyone else is under 5 in that column except where 5 or more', vira.base === 50 && rest.count === 35 && Math.round(rest.pct) === 70 && edge.answers[0].key === 'restlessness' && edge.answers[0].now === 57);
  ck('[90] a result with a cell under 5 hides that one cell and keeps the row’s total (the Disenchanted Seeker, 10 people)', (() => { const r = edge.cross.rows.find(x => x.key === 'adbhuta'); return r.base === 10 && r.cells.some(c => c.count === null); })());
  const swallow = JSON.stringify(P);
  const smalls = []; (function walk(o, path) { if (Array.isArray(o)) o.forEach((x, i) => walk(x, path + '/' + i)); else if (o && typeof o === 'object') { if ('count' in o && 'pct' in o && typeof o.count === 'number' && o.count < 5) smalls.push(path); for (const [k, v] of Object.entries(o)) walk(v, path + '/' + k); } })(P, '');
  ck('in every period, no cell of any two-way table (rasa × answer, source × rasa, month × rasa) has a number under 5', smalls.length === 0, smalls.slice(0, 3).join(' '));
  ck('no pair in the list has fewer than 5 people', Object.values(P).every(q => q.second.pairs.every(x => x.count >= 5)));
  void swallow;
}

console.log('-- over time, and where they come from');
{
  const p = P['90'], E = X['90'];
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  const add = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const monday = d => add(d, -((new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7));
  const first = add(monday(today), -77), want = Array.from({ length: 12 }, (_, i) => { const a = add(first, i * 7), b = add(a, 6); return X.days.filter(d => { const day = add(today, -d); return day >= a && day <= b; }).length; });
  ck('12 weeks, Monday to Sunday, oldest first, the last one this week so far', p.weeks.length === 12 && p.weeks[0].start === first && p.weeks[11].current === true && p.weeks.every(w => new Date(w.start + 'T12:00:00Z').getUTCDay() === 1));
  ck('weekly finished counts match the people by day (' + want.join(' ') + ')', p.weeks.map(w => w.count).join() === want.join(), p.weeks.map(w => w.count).join());
  const monthOf = d => add(today, -d).slice(0, 7), months = p.months.map(m => m.month);
  ck('six months, oldest first, each month’s total right', p.months.length === 6 && months.at(-1) === today.slice(0, 7) && p.months.every(m => m.total === X.days.filter(d => monthOf(d) === m.month).length), p.months.map(m => m.month + ':' + m.total).join(' '));
  ck('the monthly mix hides every cell under 5 and shows the others as a share of that month', p.months.every(m => m.cells.every(c => c.count === null ? c.pct === null : c.count >= 5 && Math.abs(c.pct - (c.count / m.total) * 100) < 1e-9)) && p.months.some(m => m.cells.some(c => c.count === null)) && p.months.some(m => m.cells.some(c => c.count !== null)));
  const src = keyOf(p.from.source.rows);
  ck('source: meta 50, newsletter 50, instagram 50, no tag 50 (with last period’s counts)', ['meta', 'newsletter', 'instagram', ''].every(k => src[k].now === E.source[0][k] && src[k].prev === (E.source[1][k] || 0)) && src[''].label === 'No tag (direct or unknown)' && p.from.source.other === null);
  const camp = keyOf(p.from.campaign.rows);
  ck('campaign: the two Meta campaigns, the weekly newsletter, organic and no tag', camp['kali-winter-2027'].now === E.campaign[0]['kali-winter-2027'] && camp['practice-report-lead'].now === E.campaign[0]['practice-report-lead'] && camp.weekly.now === E.campaign[0].weekly && p.from.medium.rows.length === 4);
  const ctry = keyOf(p.from.country.rows);
  ck('country: names, not codes, with the ones who didn’t say as “Not recorded”', ctry.US.label === 'United States' && ctry.US.now === E.country[0].US && ctry.GB.label === 'United Kingdom' && ctry[''].label === 'Not recorded' && ctry[''].now === 200 - Object.values(E.country[0]).reduce((a, b) => a + b, 0), JSON.stringify(p.from.country.rows.map(r => [r.label, r.now])));
  ck('the referring site (optional column): instagram.com and google.com', p.from.ref.rows.some(r => r.key === 'instagram.com' && r.now > 0) && p.from.ref.rows.some(r => r.label === 'No referring site'));
  const mix = p.from.mix, metaRow = mix.rows.find(r => r.key === 'meta');
  ck('source × result: the top five sources, each cell the share of that source’s people; under 5 hidden', mix.rows.length === 4 && metaRow.base === 50 && metaRow.cells.every(c => { const n = (E.x_source.meta || {})[c.key] || 0; return n >= 5 ? c.count === n && Math.abs(c.pct - n * 2) < 1e-9 : c.count === null; }));
  ck('the events: started 300 (before 110), gave an email 200 (70), opened the report, looked at the offer, went to checkout', p.funnel.map(x => x.now).join() === [E.started[0], E.email[0], E.viewed[0], E.pay[0], E.checkout[0]].join() && p.funnel[0].prev === 110 && p.funnel[1].prev === 70 && p.funnel[2].prev === E.viewed[1], JSON.stringify(p.funnel));
  const dev = keyOf(p.device);
  ck('device, from the visit records: phone, computer, tablet counts and labels', dev.mobile.now === E.device[0].mobile && dev.desktop.now === E.device[0].desktop && dev.tablet.now === E.device[0].tablet && dev.mobile.label === 'Phone' && dev.desktop.label === 'Computer' && dev.mobile.prev === E.device[1].mobile);
}

console.log('-- what stands out');
{
  const p = P['90'];
  const want = [
    'The Restless Mind is the most common result: 25% (50 of 200), up from 20% (14 of 70) in the 90 days before.',
    '200 people finished the quiz in the last 90 days, compared with 70 in the 90 days before (up 186%).',
    'Of the 50 people who got The Restless Mind, 70% (35) chose “Body or mind will not settle” for “Where they get stuck”, compared with 28% (57 of 200) of everyone who answered.',
    'For “Where they are in practice”, “Practices on and off” and “No practice yet” are level at 34 people each (17% of the 200 who answered).',
    '300 people started the quiz and 200 (67%) went on to give their email, compared with 64% (70 of 110) in the 90 days before.',
    '4 sources are level as the most common, with 50 people each (25% of 200).',
  ];
  ck('the six statements, word for word, each one only restating counts', JSON.stringify(p.statements) === JSON.stringify(want), JSON.stringify(p.statements, null, 1));
  ck('no statement gives a reason or advice', p.statements.every(s => !/\b(because|since|due to|caused|reason|should|try|recommend|likely|means|suggests)\b/i.test(s)));
  ck('[90] six or fewer statements, and a tie among more than two answers is said as “No single answer stands out” (365: six answers level)', p.statements.length <= 6 && P['365'].statements.some(s => /No single answer stands out for “Where they are in practice”: 6 answers are level at 50 people each/.test(s)), JSON.stringify(P['365'].statements));
  const all = P.all;
  ck('[all] no comparison is made when there is no period before', !all.statements.some(s => /before/.test(s)) && all.statements.length >= 3);
  ck('[365] a period before with nobody in it: no “up from” and no comparison', P['365'].statements.length >= 3 && !P['365'].statements.some(s => /up from|down from|compared with \d+ in|before/.test(s)), JSON.stringify(P['365'].statements));
  ck('[30] 87 people is enough; the previous 61 too: a statement compares the two', P['30'].statements.some(s => /87 people finished the quiz in the last 30 days, compared with 61 in the 30 days before/.test(s)), JSON.stringify(P['30'].statements));
  ck('[30] a tie for first is said as a tie (shringara and vira, 20 each)', /The Longing Seeker and The Restless Mind are level as the most common results, with 20 people each \(23% of 87\)/.test(P['30'].statements[0]), P['30'].statements[0]);
}

console.log('-- few people: nothing over-claimed');
{
  const T = await load('tiny', 'tiny'), p = await T.quizPicture('90');
  ck('12 people: ok, early, the counts are still there', p.ok && p.people.now === 12 && p.early === true && p.rasas.length > 0);
  ck('and there are no statements, only a plain note saying why', p.statements.length === 0 && /^Not enough people yet to say much: 12 people have finished the quiz in the last 90 days/.test(p.statementsNote), p.statementsNote);
  ck('every two-way cell is hidden (12 people spread over eight results), and no pair is listed', p.questions.every(q => q.cross.rows.every(r => r.cells.every(c => c.count === null))) && p.second.pairs.length === 0 && p.second.hiddenPairs > 0);
  ck('a source line or device line is not made from so few', !p.statements.length);
  const E0 = await load('empty', 'empty'), e = await E0.quizPicture('90');
  ck('nobody at all: ok, zero people, no statements, a note, and the tables are empty not broken', e.ok && e.people.now === 0 && e.rasas.length === 0 && e.statements.length === 0 && /0 people have finished/.test(e.statementsNote) && e.weeks.length === 12 && e.weeks.every(w => w.count === 0) && e.problems.length === 0, JSON.stringify(e.problems));
  ck('and the same for “all time”', (await E0.quizPicture('all')).people.now === 0);
}

console.log('-- the optional questions: present, then absent');
{
  const B = await load('basic', 'basic'), p = await B.quizPicture('90'), oc = await B.quizOptionalColumns();
  ck('on the first view only, the six questions it has are shown (stage, draw, edge, fam, roles, heard) and nothing else', p.ok && p.questions.map(q => q.key).join() === 'stage,draw,edge,fam,roles,heard' && p.problems.length === 0, p.questions.map(q => q.key).join());
  ck('and the ten missing ones are named in plain words, for the page to say', p.columns.present.length === 0 && p.columns.missing.length === 10 && p.columns.missing.includes('What they practise now') && p.columns.missing.includes('The doorway they were given'));
  ck('the referring site is absent too, with no error: that card is simply not made', p.from.ref === null && p.from.source !== null);
  ck('the same people give the same numbers for the questions both have', JSON.stringify(p.questions.map(q => q.answers)) === JSON.stringify(P['90'].questions.slice(0, 6).map(q => q.answers)) && JSON.stringify(p.rasas) === JSON.stringify(P['90'].rasas));
  ck('and the same statements', JSON.stringify(p.statements) === JSON.stringify(P['90'].statements));
  ck('quizOptionalColumns (what the report-check page says): none present, ten missing', oc.ok && oc.present.length === 0 && oc.missing.length === 10 && oc.hasRef === false);
  const oc2 = await R.quizOptionalColumns();
  ck('with the optional SQL: ten present, none missing', oc2.ok && oc2.present.length === 10 && oc2.missing.length === 0 && oc2.hasRef === true);
}

console.log('-- reads are cached, and only read');
{
  const C = await load('rich', 'cache'), before = C.reportQueryLog().length;
  const a = await C.quizPicture('30'), mid = C.reportQueryLog().length, b = await C.quizPicture('30'), after = C.reportQueryLog().length;
  ck('the first read of a period asks the database (many plain SELECTs)', a.cached === false && mid - before >= 20, `${mid - before}`);
  ck('the second read within five minutes asks it nothing', b.cached === true && after === mid && JSON.stringify({ ...b, cached: 0 }) === JSON.stringify({ ...a, cached: 0 }));
  const c = await C.quizPicture('90');
  ck('another period is its own read', c.cached === false && c.f === '90');
  const log = C.reportQueryLog();
  console.log('-- privacy: what was asked of the database');
  ck('every query is one plain SELECT', log.length > 40 && log.every(q => /^SELECT /.test(q) && !q.includes(';')));
  ck('every query reads the safe view, the events or the column list, and never the raw reports table or its stored data', log.every(q => (q.match(/public\.("?\w+"?)/g) || []).every(t => ['public.report_stats', 'public."report_stats"', 'public."events"'].includes(t)) && !/public\.reports|"reports"|FROM reports|"data"|\bdata\b->/.test(q)));
  ck('no query names an email, a name, a first name or free text', log.every(q => !/email|first_?name|"name"\s*(,|FROM)|full_?name|phone/i.test(q.replace(/e\."name"/g, '').replace(/information_schema\.columns[^]*/, ''))));
  ck('every query counts: COUNT(*) grouped, or COUNT(DISTINCT …), or the list of column names; none returns a row per person', log.every(q => /GROUP BY/.test(q) || /COUNT\(DISTINCT/.test(q) || /information_schema\.columns/.test(q)), log.filter(q => !/GROUP BY|COUNT\(DISTINCT|information_schema/.test(q)).join('\n'));
  ck('the visitor id is only ever counted (COUNT(DISTINCT …)), never selected on its own', log.every(q => !/"sid"/.test(q) || /COUNT\(DISTINCT t\.s\)/.test(q)));
  ck('no query selects a star or lists a person’s rows (no LIMIT-less detail, no ORDER BY created_at)', log.every(q => !/SELECT \*/.test(q.replace(/COUNT\(\*\)/g, '')) && !/ORDER BY/.test(q)));
  ck('nothing in the answers is a name, an email or a visitor id', !PERSON.test(JSON.stringify([P, a, b, c])));
  const denied = async q => { try { await C.reportTestSelect(q); return false; } catch (e) { return /permission denied/i.test(String(e.message)); } };
  ck('the login really is closed to the raw table (the same login ran every query above)', await denied('SELECT email FROM public.reports') && await denied('SELECT data FROM public.reports'));
  const keep = C.REPORT_SCHEMA.archetype; C.REPORT_SCHEMA.archetype = 'email';
  const refused = await (await load('rich', 'refuse')).quizPicture('90'); C.REPORT_SCHEMA.archetype = keep;
  const D = await load('rich', 'refuse2'); D.REPORT_SCHEMA.archetype = 'email'; const r2 = await D.quizPicture('30'); D.REPORT_SCHEMA.archetype = 'archetype';
  ck('a mapping that points at a personal column is refused, and nothing is read', r2.ok === false && !/@/.test(JSON.stringify(r2)) && refused.ok === true);
}

console.log('-- the optional SQL in the handoff notes is the SQL the tests run');
{
  const F = await import('../../lib/ops/reportfixture.js');
  const docs = fs.readFileSync(path.join(root, 'docs/ops-handoff.md'), 'utf8');
  const norm = t => t.replace(/--.*$/gm, '').replace(/\s+/g, ' ').trim();
  ck('docs/ops-handoff.md contains the optional CREATE OR REPLACE VIEW exactly (comments aside)', norm(docs).includes(norm(F.SAFE_VIEW_PLUS_SQL) + ';'), 'the docs and lib/ops/reportfixture.js SAFE_VIEW_PLUS_SQL differ');
  ck('it sits under “Practice Report: one-time setup” as an optional part 3, which says the dashboard works without it', docs.indexOf('Practice Report: one-time setup') > 0 && docs.indexOf('Part 3 of the one-time setup: OPTIONAL') > docs.indexOf('**Practice Report: one-time setup**') && /works without this step/.test(docs));
  ck('the optional view adds only answers and the referring site: no email, name or free text column', !/email|first.?name|"name"|\bname\b/i.test(F.SAFE_VIEW_PLUS_SQL.replace('data->>', '')) && !/data->>'(firstName|email|name)'/.test(F.SAFE_VIEW_PLUS_SQL));
}
console.log(bad ? `\n${bad} failed` : '\nall passed'); process.exit(bad ? 1 : 0);
