// Ads outside research, the checking and the keeping, in node (`source scripts/ops-test/env.sh`, `bash scripts/ops-test/run.sh` first). The library runs in this process against an in-process
// Postgres (PGlite) and the Anthropic stand-in in mock.mjs (:4555), which answers in the documented web search shape: a good answer, a bad one (one of every kind the code must drop), an empty
// one, a search error, a failure and a pause. Nothing real is contacted.
import crypto from 'node:crypto';
process.removeAllListeners('warning');
const MOCK = 'http://localhost:4555';
if (process.env.ADS_TEST_DB !== 'pglite' || process.env.ANTHROPIC_BASE !== `${MOCK}/anthropic`) { console.log('FAIL: run `source scripts/ops-test/env.sh` first'); process.exit(1); }
const R = await import('../../lib/ops/adsresearch.js'), S = await import('../../lib/ops/adsstore.js'), G = await import('../../lib/ops/adssuggest.js');
let bad = 0; const ck = (n, c, x = '') => { if (c) console.log('ok  ', n); else { bad++; console.log('FAIL', n, x); } };
const mode = (m) => fetch(`${MOCK}/__research?mode=${m}`).then(r => r.json());
const reqs = async () => (await (await fetch(`${MOCK}/__anthropic-log`)).json()).map(x => JSON.parse(x)).filter(b => (b.tools || []).length);
const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const today0 = new Date().toISOString().slice(0, 10), monday = addDays(today0, -((new Date(`${today0}T12:00:00Z`).getUTCDay() + 6) % 7));   // this week's Monday (the pages in the stand-in are dated from the real today)
const sayBlocks = async (m) => { await mode(m); const r = await fetch(`${MOCK}/anthropic/v1/messages`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'x', tools: [{ type: 'web_search_20250305', name: 'web_search' }], messages: [{ role: 'user', content: 'q' }] }) }); return (await r.json()).content; };

console.log('-- checking one statement (the pieces the bad answer is made of)');
const results = new Map([['https://www.facebook.com/business/help/a', { title: 'A' }], ['https://example-blog.invalid/x', { title: 'B' }], ['https://evilfacebook.com/x', { title: 'C' }], ['javascript:alert(1)', { title: 'D' }], ['ftp://www.facebook.com/x', { title: 'E' }]]);
const snip = 'From 14 March 2026, ads for online courses will show the course provider’s name in the ad. Average cost per click was $1.72, up 12.5% on last year.';
const cite = (url, snippet = snip) => [{ url, title: 't', snippet }], good = 'https://www.facebook.com/business/help/a';
const c = (text, cites = cite(good)) => R.checkStatement(text, cites, results);
ck('a plain statement that the source says is kept', c('Meta says that from 14 March 2026 ads for online courses show the course provider’s name.') === '');
ck('a quoted dollar amount and a percentage that are in the source are kept', c('Meta reports an average cost per click of $1.72, up 12.5% on last year, for ads for online courses.') === '');
ck('a statement with no source is dropped', c('Meta says that from 14 March 2026 ads for online courses show the course provider’s name.', []) !== '');
ck('an address the search never returned is dropped', c('Meta says that from 14 March 2026 ads for online courses show the course provider’s name.', cite('https://www.facebook.com/business/never')) !== '');
ck('one good source and one never returned: dropped', c('Meta says that from 14 March 2026 ads for online courses show the course provider’s name.', [...cite(good), ...cite('https://www.facebook.com/business/never')]) !== '');
ck('a site not on the list is dropped even if the search returned it', /list of sites/.test(c('Meta says that from 14 March 2026 ads for online courses show the course provider’s name.', cite('https://example-blog.invalid/x'))));
ck('a look-alike address (evilfacebook.com) is not facebook.com', c('Meta says that from 14 March 2026 ads for online courses show the course provider’s name.', cite('https://evilfacebook.com/x')) !== '');
ck('javascript: and ftp: addresses are dropped', c('Meta says that from 14 March 2026 ads for online courses show the course provider’s name.', cite('javascript:alert(1)')) !== '' && c('Meta says that from 14 March 2026 ads for online courses show the course provider’s name.', cite('ftp://www.facebook.com/x')) !== '');
ck('a source with no text is dropped', c('Meta says that from 14 March 2026 ads for online courses show the course provider’s name.', cite(good, '')) !== '');
ck('a number not in the source is dropped ($4.80; 13%; a year)', c('Meta reports an average cost per click of $4.80 for ads for online courses.') !== '' && c('Meta reports clicks up 13% on last year for ads for online courses.') !== '' && c('Meta says that from 14 March 2027 ads for online courses show the course provider’s name.') !== '');
ck('a number is matched exactly, not rounded (12 for 12.5%, $1.7 for $1.72)', c('Meta reports clicks up 12% on last year for ads for online courses.') !== '' && c('Meta reports an average cost per click of $1.7 for ads for online courses.') !== '');
ck('a number in words, “k” numbers and a month the source lacks are dropped', c('Meta says that from 14 March 2026 ads for online courses show the course provider’s name to five advertisers.') !== '' && c('Meta reports clicks of 2k for ads for online courses.') !== '' && c('Meta says that from 14 April 2026 ads for online courses show the course provider’s name.') !== '');
ck('“May” the word is not a month, but “14 May” is', c('Meta says ads for online courses may show the course provider’s name in the ad from 14 March 2026.') === '' && c('Meta says that from 14 May 2026 ads for online courses show the course provider’s name.') !== '');
ck('advice and reasons are dropped (should, must, because, so, likely, recommend, consider)', ['Meta says advertisers should add the course provider’s name to every online course ad.', 'Meta says online course ads show the course provider’s name because trust matters in the ad.', 'Meta says ads for online courses are likely to show the course provider’s name in the ad.', 'Meta says ads for online courses must show the course provider’s name in the ad.', 'We recommend that ads for online courses show the course provider’s name in the ad.'].every(t => c(t) !== ''));
ck('words that are not in the source are dropped', c('Meta announced a brand new way to schedule reels for creators.') !== '');
ck('too short and too long are dropped', c('Meta ads.') !== '' && c('Meta says that from 14 March 2026 ads for online courses show the course provider’s name. '.repeat(8)) !== '');

ck('a statement that stops at a comma, a colon or mid-word is dropped (it was cut off), a whole sentence is kept', ['Meta says that from 14 March 2026 ads for online courses show the course provider’s name,', 'Meta says that from 14 March 2026 ads for online courses show the course provider’s name:', 'Meta says that from 14 March 2026 ads for online courses show the course provider’s'].every(t => /part-way/.test(c(t))) && c('Meta says that from 14 March 2026 ads for online courses show the course provider’s name!') === '' && c('Does Meta say that from 14 March 2026 ads for online courses show the course provider’s name?') === '');
ck('a very short statement is dropped', /length/.test(c('Meta ads are new.')));

console.log('-- is the source recent? (questions a, c, d are about what is new; b, the benchmarks, may be older)');
const NOW = '2026-11-28', U = 'https://www.facebook.com/business/help/a', ST = 'Meta says that from 12 November 2026 ads for online courses show the course provider’s name.', ST0 = 'Meta says ads for online courses show the course provider’s name in the ad.';
const SN = 'From 12 November 2026, ads for online courses will show the course provider’s name in the ad.', SN0 = 'Ads for online courses will show the course provider’s name in the ad.';
const rc = (st, age, snippet, topic) => R.checkStatement(st, [{ url: U, title: 't', snippet }], new Map([[U, { title: 'A', page_age: age }]]), topic, NOW);
ck('a page dated within 90 days passes for d, e and f (what is new) and for a, b and c (what is working now)', ['a', 'b', 'c', 'd', 'e', 'f'].every(q => rc(ST, 'November 16, 2026', SN, q) === ''));
ck('89 days old passes, 91 days old is dropped (with a page_age the cited text is not asked)', rc(ST0, 'August 31, 2026', SN0, 'd') === '' && /recent/.test(rc(ST0, 'August 29, 2026', SN0, 'd')) && /recent/.test(rc(ST0, 'August 1, 2026', SN0, 'e')));
ck('a page_age that is only a month is read (September 2026 passes, March 2026 is dropped)', rc(ST0, 'September 2026', SN0, 'f') === '' && /recent/.test(rc(ST0, 'March 2026', SN0, 'f')));
ck('an old page_age is not rescued by a recent date in the cited text (the page’s own date wins)', /recent/.test(rc(ST, 'January 3, 2026', SN, 'd')));
ck('with NO page_age: a date in the last year in the cited text passes', rc(ST, '', SN, 'd') === '' && rc(ST, '', 'On 2 September 2026, the notice said: ' + SN, 'e') === '');
ck('with no page_age and no date in the cited text it is dropped (standing policy; nothing is guessed)', /recent/.test(rc(ST0, '', SN0, 'd')) && /recent/.test(rc(ST0, '', SN0, 'e')) && /recent/.test(rc(ST0, '', SN0, 'f')) && /recent/.test(rc(ST0, '', SN0, 'a')) && /recent/.test(rc(ST0, '', SN0, 'c')));
ck('with no page_age, a date older than a year, or only a bare year, is dropped', /recent/.test(rc(ST0, '', 'In March 2025, ads for online courses will show the course provider’s name in the ad.', 'd')) && /recent/.test(rc(ST0, '', 'In 2026, ads for online courses will show the course provider’s name in the ad.', 'd')));
ck('a page_age we cannot read (“3 days ago”) is treated as absent, not guessed', rc(ST, '3 days ago', SN, 'd') === '' && /recent/.test(rc(ST0, '3 days ago', SN0, 'd')));
ck('a source that is not recent fails the statement even if another source is', /recent/.test(R.checkStatement(ST, [{ url: U, title: 't', snippet: SN }, { url: 'https://www.facebook.com/business/help/old', title: 't', snippet: SN0 }], new Map([[U, { page_age: 'November 16, 2026' }], ['https://www.facebook.com/business/help/old', { page_age: 'January 1, 2025' }]]), 'd', NOW)));
ck('the questions about what is working now (a, b, c) accept a page up to a year old and not older (348 days passes, 373 days and a 2024 page are dropped), where d, e and f stay at 90 days', rc(ST0, 'December 15, 2025', SN0, 'c') === '' && rc(ST0, 'January 2026', SN0, 'b') === '' && /recent/.test(rc(ST0, 'November 20, 2025', SN0, 'a')) && /recent/.test(rc(ST0, 'January 2024', SN0, 'b')) && /recent/.test(rc(ST0, 'December 15, 2025', SN0, 'e')));
ck('with no page_age they also accept this year or last year named in the cited text (a bare year: this is only for a, b and c, never for d, e or f)', rc(ST0, '', 'In 2026, ads for online courses will show the course provider’s name in the ad.', 'a') === '' && /recent/.test(rc(ST0, '', 'In 2024, ads for online courses will show the course provider’s name in the ad.', 'a')) && /recent/.test(rc(ST0, '', 'In 2026, ads for online courses will show the course provider’s name in the ad.', 'e')));
ck('a statement with no topic given is not asked about recency (as before)', rc(ST0, '', SN0, '') === '');
ck('the source’s own date is shown in plain form, only when the result gives one we can read', R.publishedText('November 16, 2026') === '16 Nov 2026' && R.publishedText('March 2026') === 'Mar 2026' && R.publishedText('') === '' && R.publishedText('3 days ago') === '');

console.log('-- whole sentences and the question letter, read from the answer');
{
  const sr = ['https://www.facebook.com/business/help/a'], blocksFor = (...mid) => [{ type: 'web_search_tool_result', content: [{ type: 'web_search_result', url: sr[0], title: 'T', page_age: 'November 16, 2026' }] }, ...mid];
  const cite = { type: 'web_search_result_location', url: sr[0], title: 'T', cited_text: SN };
  let r1 = R.checkAnswer(R.readAnswer(blocksFor({ type: 'text', text: '(d) Meta says that from 12 November 2026 ads for online courses show the course provider’s name', citations: [cite] }, { type: 'text', text: '. More words that have no source.' })), NOW);
  ck('the full stop written just after the cited words ends the sentence (kept, without the later uncited words)', r1.kept.length === 1 && /name\.$/.test(r1.kept[0].statement) && r1.kept[0].topic === 'd', JSON.stringify(r1));
  r1 = R.checkAnswer(R.readAnswer(blocksFor({ type: 'text', text: '\n\n(d) ' }, { type: 'text', text: 'Meta says that from 12 November 2026 ads for online courses show the course provider’s name.', citations: [cite] })), NOW);
  ck('the letter on its own just before the cited words still belongs to the statement', r1.kept.length === 1 && r1.kept[0].topic === 'd' && !/^\(/.test(r1.kept[0].statement), JSON.stringify(r1));
  r1 = R.checkAnswer(R.readAnswer(blocksFor({ type: 'text', text: 'Meta says that from 12 November 2026 ads for online courses show the course provider’s name.', citations: [cite] })), NOW);
  ck('a statement that does not say which question it answers is dropped', r1.kept.length === 0 && /which question/.test(r1.dropped[0]));
  r1 = R.checkAnswer(R.readAnswer(blocksFor({ type: 'text', text: '(d) Meta says that from 12 November 2026 ads for online courses show the course provider’s name,', citations: [cite] })), NOW);
  ck('a cut-off statement (“…name,”) is dropped, never repaired', r1.kept.length === 0 && /part-way/.test(r1.dropped[0]));
}

console.log('-- our own figures, beside the outside ones');
const figs = R.ourFigures({ spend_cents: 36000, impressions: 20000, clicks: 300, purchases: 3, leads: 12 });
ck('cost per 1,000 views, per click and per lead are worked out in code; purchases are left out when there are fewer than 5', figs.map(f => `${f.key}:${f.v.toFixed(2)}`).join() === 'cpm:18.00,cpc:1.20,cpl:30.00');
ck('too few views, clicks or results show nothing', R.ourFigures({ spend_cents: 100, impressions: 999, clicks: 29, purchases: 4, leads: 4 }).length === 0 && R.ourFigures(null).length === 0);
const cmp = R.compareFor('WordStream reports an average cost per click of $0.90 for education advertisers on Meta in 2026.', figs);
ck('an outside cost per click is set beside ours: two numbers, no verdict', cmp && cmp.ours === '$1.20' && cmp.outside === '$0.90' && cmp.per === 'per click' && !/higher|lower|better|worse|more|less/.test(JSON.stringify(cmp)), JSON.stringify(cmp));
ck('and not when the statement names two kinds of cost, two figures, or a kind we have no figure for', R.compareFor('It reports a cost per click of $0.90 and a cost per lead of $12.00 in 2026.', figs) === null && R.compareFor('It reports a cost per click of $0.90 to $2.10 in 2026.', figs) === null && R.compareFor('It reports a cost per purchase of $40.00 in 2026.', figs) === null && R.compareFor('It reports that CPMs rose 18% in the week of Black Friday.', figs) === null);

console.log('-- the web search answer: reading and checking');
await mode('good');
const MK = await mode('bad');   // the stand-in tells us the dates it wrote into its pages
let read = R.readAnswer(await sayBlocks('bad'));
ck('the search shape is read: searches, the returned results (four), the cited statements', read.searches === 1 && read.results.size === 12 && read.cited.length >= 22, `${read.searches} ${read.results.size} ${read.cited.length}`);
const out = R.checkAnswer(read, today0);
ck('the bad answer keeps exactly the eight sourced, recent statements across the six questions, with the question letter taken off', out.kept.length === 8 && out.kept.map(k => k.topic).join() === 'a,a,b,c,d,d,e,f' && out.kept[0].statement.startsWith('Thinkific reports') && out.kept[7].statement.startsWith(`Meta says that from ${MK.d14}`) && /\$1\.72/.test(out.kept[4].statement) && /Black Friday/.test(out.kept[5].statement) && out.kept.every(k => /^[A-Z]/.test(k.statement)), JSON.stringify(out.kept.map(k => k.statement)));
const tally = Object.entries(out.dropped.reduce((a, d) => (a[d] = (a[d] || 0) + 1, a), {})).map(([d, n]) => `${n} ${d}`).sort().join('|');
ck('and drops each bad kind, with its own reason: a duplicate, an address never returned, two bad numbers or dates, advice and a reason, words not in the source, a site off the list, no text, no source at all, no question letter, a cut-off sentence, an old page and undated standing policy', tally === ['1 It said the same thing as a statement already kept.', '1 It did not say which question it answers.', '1 It had no source.', '1 It stopped part-way, not as a whole sentence.', '3 Its source was not recent enough for a question about what is new.', '1 Its source gave no text to check it against.', '1 Its source was not on the list of sites we accept.', '1 Its source was not one the search returned.', '1 Its words did not match the text of its source.', '2 A number or date in it was not in the text of its source.', '2 It gave advice or a reason, instead of only saying what the page says.'].sort().join('|'), tally);
ck('the reasons are all plain sentences (no code words)', out.dropped.every(d => /^[A-Z].*\.$/.test(d) && !/undefined|\[object/.test(d)));
ck('every kept statement’s sources are results that really came back (url, title and the cited words)', out.kept.every(k => k.sources.every(s => read.results.has(s.url) && s.title && s.snippet && /^https:\/\//.test(s.url))));
ck('the title comes from the search result, not from the model', out.kept[7].sources[0].title === 'About ad policy updates for education advertisers' && /^[A-Z][a-z]+ \d+, \d{4}$/.test(out.kept[7].sources[0].page_age));
const empty = R.checkAnswer(R.readAnswer(await sayBlocks('empty')));
ck('an empty answer (NOTHING_FOUND) keeps nothing and drops nothing', empty.kept.length === 0 && empty.dropped.length === 0);
const errd = R.readAnswer(await sayBlocks('searcherror'));
ck('a search error is noticed (no results, an error code)', errd.results.size === 0 && errd.searchError === 'unavailable');

console.log('-- a look: the request, the keeping, the week');
await fetch(`${MOCK}/__anthropic-log?reset=1`);
const D1 = monday, D2 = addDays(D1, 7), D3 = addDays(D1, 14), D4 = addDays(D1, 21), D5 = addDays(D1, 28), D6 = addDays(D1, 35);   // Mondays
await mode('bad');
let r = await R.runResearch({ today: D1 });
ck('the look keeps eight and drops fifteen, in the first week', r.state === 'ok' && r.kept === 8 && r.dropped === 15 && r.searches === 1 && r.week_start === D1, JSON.stringify(r));
const sent = await reqs();
ck('one request, with the search tool (web_search_20250305, up to five searches, the sites on the list)', sent.length === 1 && sent[0].tools.length === 1 && sent[0].tools[0].type === 'web_search_20250305' && sent[0].tools[0].name === 'web_search' && sent[0].tools[0].max_uses === 8 && sent[0].tools[0].allowed_domains.join() === R.ALLOWED_DOMAINS.join() && sent[0].tools[0].allowed_domains.includes('facebook.com'));
const want = `Today's date: ${D1}.\nThe business: ${R.BUSINESS}.\nThe questions:\n${R.QUESTIONS.map((q, i) => `(${String.fromCharCode(97 + i)}) ${q}`).join('\n')}`;
ck('the model is told only today’s date, the questions and the one line about the business (the message is exactly that)', sent[0].messages.length === 1 && sent[0].messages[0].content === want && Object.keys(sent[0]).sort().join() === 'max_tokens,messages,model,system,tools', Object.keys(sent[0]).join());
ck('and there is no address, no dollar figure and no EP name in the whole request', !/@/.test(JSON.stringify(sent[0])) && !/\$\d/.test(JSON.stringify(sent[0])) && !/Marker|example\.invalid|Kali|Synthetic/i.test(JSON.stringify(sent[0])));
ck('the key went in the header, and never into the body', !/mock-anthropic-key/.test(JSON.stringify(sent[0])));
let rows = await S.listRows('outside_notes');
const notes = rows.filter(x => x.kind === 'note'), runs = rows.filter(x => x.kind === 'run');
ck('eight notes and one run row are kept, all under that Monday', notes.length === 8 && runs.length === 1 && rows.every(x => x.week_start === D1));
ck('each note has its statement, status New, the day it was read, and sources with address, title and snippet', notes.every(n => n.status === 'New' && n.read_at && n.sources.length >= 1 && n.sources.every(s => s.url && s.title && s.snippet)));
ck('the run row says what happened: searches, results, asked, kept, and why each was left out', runs[0].info.searches === 1 && runs[0].info.results === 12 && runs[0].info.kept === 8 && runs[0].info.dropped.length === 15 && runs[0].info.qv === R.QV);
r = await R.runResearch({ today: D1 });
ck('looking again in the same week replaces that week, never doubles it', (await S.listRows('outside_notes')).filter(x => x.week_start === D1).length === 9);
await mode('empty');
r = await R.runResearch({ today: D1 });
ck('a second look that finds nothing leaves the week’s statements alone', r.state === 'unchanged' && (await S.listRows('outside_notes')).filter(x => x.kind === 'note').length === 8 && (await S.listRows('outside_notes')).find(x => x.kind === 'run').info.later_empty_at, JSON.stringify(r));
await mode('bad');
r = await R.runResearch({ today: D2 });
rows = await S.listRows('outside_notes');
ck('the next Monday: the same eight are “Seen before”, and last week’s stay New', r.kept === 8 && rows.filter(x => x.week_start === D2 && x.kind === 'note').every(n => n.status === 'Seen before') && rows.filter(x => x.week_start === D1 && x.kind === 'note').every(n => n.status === 'New'));
const v = await R.researchView({});
ck('the view shows the latest week first, past weeks, and the notes with their sources', v.exists && v.ai && v.week.week_start === D2 && v.weeks.length === 2 && v.notes.length === 8 && v.week.dropped === 15 && v.questions.length === 6, JSON.stringify(v.week));
ck('the page data shows each source’s own date in plain form (“16 Nov 2026”), and nothing when the result gave none', v.notes.every(n => n.sources.every(x => /^\d{1,2} \w{3,4} \d{4}$|^\w{3,4} \d{4}$/.test(x.published))) && !JSON.stringify(v).includes('page says'));
ck('with no results synced yet “Your numbers” has nothing to show (too few), and says so by having no figures', v.ours.days === 30 && v.ours.figures.length === 0);
ck('a past week can be asked for; its look was followed by one that found nothing, so its statements are shown as from an earlier look, never as current', (await R.researchView({ week: D1 })).week.week_start === D1 && (await R.researchView({ week: D1 })).notes.length === 0 && (await R.researchView({ week: D1 })).earlier.notes.length === 8 && (await R.researchView({ week: D1 })).earlier.notes.every(n => n.status === 'New'));
await mode('fail');
const before = (await S.listRows('outside_notes')).length;
r = await R.runResearch({ today: D3 });
ck('a failed call says so and keeps nothing', r.state === 'failed' && (await S.listRows('outside_notes')).length === before);
await mode('searcherror');
r = await R.runResearch({ today: D3 });
ck('the search tool reporting an error is a failed look too, and nothing is kept', r.state === 'failed' && (await S.listRows('outside_notes')).length === before);
await mode('empty');
r = await R.runResearch({ today: D4 });
rows = await S.listRows('outside_notes');
ck('an empty week is kept as a run with nothing, and says nothing new', r.state === 'empty' && rows.some(x => x.week_start === D4 && x.kind === 'run' && x.info.state === 'empty') && !rows.some(x => x.week_start === D4 && x.kind === 'note'));
const ve = await R.researchView({});
ck('the page data for it: no notes, state empty', ve.week.week_start === D4 && ve.week.state === 'empty' && ve.notes.length === 0 && ve.current === false && ve.last_look.why === 'nothing' && ve.earlier.week_start === D2 && ve.earlier.notes.length === 8 && ve.suggestions.items.length === 0);
await mode('pause');
await fetch(`${MOCK}/__anthropic-log?reset=1`);
r = await R.runResearch({ today: D5 });
ck('a search that pauses part-way is sent back once and finishes (two requests, eight kept)', r.state === 'ok' && r.kept === 8 && (await reqs()).length === 2, JSON.stringify(r));
ck('and the second request carries the first answer back, still with no EP data', (await reqs())[1].messages.length === 2 && !/Marker|@|Kali/.test(JSON.stringify((await reqs())[1].messages[0])));
await mode('good');
console.log('-- “Your numbers” (from our synced Meta results), and that none of it reaches the search');
const dEt = n => addDays(new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' }), n);
await S.upsertResults([
  { date: dEt(-3), campaign_id: 'cmp_x', adset_id: 'ads_x', ad_id: '', spend_cents: 36000, impressions: 20000, clicks: 300, leads: 12, purchases: 0, revenue_cents: 0 },
  { date: dEt(-3), campaign_id: 'cmp_x', adset_id: 'ads_x', ad_id: 'ad_x', spend_cents: 36000, impressions: 20000, clicks: 300, leads: 12, purchases: 0, revenue_cents: 0 },   // the ad's own row: never counted twice
  { date: dEt(-45), campaign_id: 'cmp_x', adset_id: 'ads_x', ad_id: '', spend_cents: 999900, impressions: 900000, clicks: 9000, leads: 900, purchases: 0, revenue_cents: 0 },   // too old for the last 30 days
]);
const vo = await R.researchView({ week: D3 });
ck('with results in the last 30 days: cost per 1,000 views, per click and per lead, each with what it rests on (ad rows and old days not counted)', vo.ours.figures.map(f => `${f.key} ${f.value} ${f.per} (${f.basis})`).join('|') === 'cpm $18.00 per 1,000 views (20,000 views)|cpc $1.20 per click (300 clicks)|cpl $30.00 per lead (12 leads)', JSON.stringify(vo.ours));
await fetch(`${MOCK}/__anthropic-log?reset=1`);
await mode('good');
r = await R.runResearch({ today: addDays(D5, 3) });
const vb = (await R.researchView({})).notes.find(n => /cost per click/.test(n.statement));
ck('the outside cost per click is shown beside ours: “Ours $1.20 per click. Outside $1.72 per click”, both computed in code', vb && vb.compare && vb.compare.ours === '$1.20' && vb.compare.outside === '$1.72' && vb.compare.per === 'per click', JSON.stringify(vb));
ck('the other statements (a policy, a CPM rise in percent) are shown with no comparison', (await R.researchView({})).notes.filter(n => n.compare).length === 1);
const sentNow = await reqs(), bodyNow = JSON.stringify(sentNow);
ck('the request that went out after the figures were saved has none of them: no $18.00, $1.20, $30.00, 36000, 20,000, 300 clicks, no campaign or ad set id', sentNow.length >= 1 && !/18\.00|1\.20|30\.00|36000|20,?000|300 clicks|cmp_x|ads_x|ad_x/.test(bodyNow) && !/\$\d/.test(bodyNow) && sentNow.every(b => b.messages[0].content === `Today's date: ${addDays(D5, 3)}.\nThe business: ${R.BUSINESS}.\nThe questions:\n${R.QUESTIONS.map((q, i) => `(${String.fromCharCode(97 + i)}) ${q}`).join('\n')}`));
ck('the instructions ask for whole sentences, the question letter, recent sources and no health, weight-loss, diet, mental-health or financial-product content', /complete plain sentence/.test(sentNow[0].system) && /Never stop part-way/.test(sentNow[0].system) && /last 60 to 90 days/.test(sentNow[0].system) && /up to 14 findings/.test(sentNow[0].system) && /health, weight loss, diet, mental health or financial products/.test(sentNow[0].system) && /letter of the question/.test(sentNow[0].system));
ck('the six questions: (a) ad approaches working now, (b) course topics in demand, (c) pricing and offers, (d) this season’s costs, (e) what Meta changed in 60 days, (f) policy changes in 60 days (not standing policy)', R.QUESTIONS.length === 6 && /working now \(2026\)/.test(R.QUESTIONS[0]) && /free-class funnels/.test(R.QUESTIONS[0]) && /quiz funnels/.test(R.QUESTIONS[0]) && /email follow-up/.test(R.QUESTIONS[0]) && /contemplative, philosophy, mythology, meditation and yoga-teacher/.test(R.QUESTIONS[1]) && /pay-what-you-choose, payment plans, bundles, cohorts/.test(R.QUESTIONS[2]) && /Black Friday/.test(R.QUESTIONS[3]) && /last 60 days/.test(R.QUESTIONS[4]) && /delivery, attribution or targeting/.test(R.QUESTIONS[4]) && /last 60 days/.test(R.QUESTIONS[5]) && /Leave out standing policy/.test(R.QUESTIONS[5]) && Object.keys(R.TOPIC_NAMES).join('') === 'abcdef');
ck('and none of the questions is about health, wellness, dieting, weight loss or mental health', R.QUESTIONS.every(q => !/health|wellness|diet|weight|mental|anxiety|depress|financ|loan|credit/i.test(q)));
ck('the list of sites keeps Meta’s and now has the industry ones on ad costs', ['facebook.com', 'transparency.meta.com', 'developers.facebook.com', 'about.fb.com', 'meta.com', 'wordstream.com', 'hubspot.com', 'socialmediaexaminer.com', 'searchenginejournal.com', 'adweek.com', 'marketingland.com', 'searchengineland.com', 'emarketer.com', 'sproutsocial.com', 'hootsuite.com', 'adespresso.com', 'tinuiti.com', 'databox.com', 'thinkific.com', 'kajabi.com', 'teachable.com', 'podia.com', 'mightynetworks.com', 'circle.so', 'kit.com', 'convertkit.com', 'mailchimp.com', 'shopify.com', 'thinkwithgoogle.com', 'trends.google.com', 'statista.com', 'pewresearch.org', 'mckinsey.com', 'hbr.org', 'forbes.com', 'techcrunch.com', 'nngroup.com', 'yogaalliance.org', 'mindbodyonline.com', 'headspace.com', 'calm.com'].every(d => R.ALLOWED_DOMAINS.includes(d)));
await mode('good');
const KEY = process.env.ANTHROPIC_API_KEY; delete process.env.ANTHROPIC_API_KEY;
await fetch(`${MOCK}/__anthropic-log?reset=1`);
r = await R.runResearch({ today: D6 });
ck('with no key it says so, asks nothing and keeps nothing', r.state === 'no_key' && (await reqs()).length === 0 && !(await S.listRows('outside_notes')).some(x => x.week_start === D6));
ck('and a preview asks nothing either, and says whether the key is set', (await R.runResearch({ preview: true })).key === false && (await reqs()).length === 0);
process.env.ANTHROPIC_API_KEY = KEY;
const pv = await R.runResearch({ preview: true });
ck('a preview with the key says how many searches and questions, and asks nothing', pv.preview === true && pv.key === true && pv.searches_allowed === 8 && pv.questions === 6 && (await reqs()).length === 0);
ck('the questions are about outside things only (no EP account words)', R.QUESTIONS.every(q => !/campaign|spend|customer|our |Kali|\$\d/i.test(q)) && R.QUESTIONS.length <= R.MAX_SEARCHES);

// ======================================================================================================================================================================
console.log('-- stale statements: only the latest look that found something, under today’s questions, is current');
{
  const W0 = addDays(D1, -14), W9 = addDays(D1, 70), W10 = addDays(D1, 84);
  await S.createRow('outside_notes', { week_start: W9, kind: 'note', topic: 'b', statement: 'WordStream reports an average cost per click of $0.90 for education advertisers on Meta in 2025.', sources: [{ url: 'https://www.wordstream.com/x', title: 'An old one', snippet: 'x', page_age: '' }], status: 'New', read_at: new Date().toISOString(), norm: 'old q one', source_key: 'old q one' });
  await S.createRow('outside_notes', { week_start: W9, kind: 'run', read_at: new Date().toISOString(), info: { state: 'ok', searches: 1, results: 3, asked: 4, kept: 1, dropped: [] } });   // saved by the first four questions: no version marker
  let vs = await R.researchView({});
  ck('a look saved by the OLD questions (no version marker) is never shown as current, even when it is the latest', vs.week.week_start === W9 && vs.current === false && vs.notes.length === 0 && vs.last_look.why === 'old_questions', JSON.stringify(vs.last_look));
  ck('its statements are offered only as “from an earlier look”, marked as coming from the earlier questions', vs.earlier && vs.earlier.week_start === W9 && vs.earlier.old_questions === true && vs.earlier.notes.length === 1);
  ck('and no suggestions are shown for it, and it says so plainly', vs.suggestions.items.length === 0 && vs.suggestions.state === 'no_current' && /no checked outside statements from a current look/.test(vs.suggestions.message));
  for (const r of await S.listRows('outside_notes', { week_start: W9 })) await S.deleteRow('outside_notes', r.id);
  vs = await R.researchView({});
  await mode('empty');
  await R.runResearch({ today: W10 });
  vs = await R.researchView({});
  ck('a newer look that found nothing: nothing is current, and the last look’s day and “found nothing” are given', vs.week.week_start === W10 && vs.current === false && vs.last_look.why === 'nothing' && vs.last_look.found === 0 && !!vs.last_look.at);
  ck('the earlier look’s statements are there, dated, collapsed under “earlier”, from the most recent look that produced any', vs.earlier && vs.earlier.week_start !== W10 && vs.earlier.notes.length >= 1 && vs.earlier.read_at && vs.earlier.old_questions === false);
  for (const r of await S.listRows('outside_notes', { week_start: W10 })) await S.deleteRow('outside_notes', r.id);
  void W0;
  await mode('good');
}

console.log('-- confidence is decided by code, never by the model');
{
  const u = (...l) => l.map(x => ({ url: `https://${x}/page` }));
  ck('one outside source and none of our own numbers: early', G.confidenceOf(u('www.thinkific.com'), 0) === 'early');
  ck('one source plus one of our numbers, or two independent sources: some support', G.confidenceOf(u('www.thinkific.com'), 1) === 'some support' && G.confidenceOf(u('www.thinkific.com', 'kajabi.com'), 0) === 'some support');
  ck('three independent sources and our own numbers: well supported; three without ours is only some support', G.confidenceOf(u('www.thinkific.com', 'kajabi.com', 'podia.com'), 1) === 'well supported' && G.confidenceOf(u('www.thinkific.com', 'kajabi.com', 'podia.com'), 0) === 'some support');
  ck('the same site twice is one source, and Meta’s own sites (facebook.com, meta.com, transparency.meta.com) count as one', G.confidenceOf(u('www.thinkific.com', 'thinkific.com', 'blog.thinkific.com'), 2) === 'some support' && G.confidenceOf(u('www.facebook.com', 'developers.facebook.com', 'transparency.meta.com'), 2) === 'some support' && G.confidenceOf(u('www.facebook.com', 'developers.facebook.com', 'transparency.meta.com', 'kajabi.com', 'podia.com'), 1) === 'well supported');
  ck('every level has a one-line explanation', ['early', 'some support', 'well supported'].every(k => /^[A-Z][a-z ]+: .+\.$/.test(G.CONFIDENCE_TEXT[k])));
}

console.log('-- checking one suggestion');
const SS = new Map([['s1', { id: 's1', topic_name: 'Ad approaches that are working', title: 'Free class funnels', statement: 'Thinkific reports that 24% of people who attended a free class bought a course within a week in 2026.' }], ['s2', { id: 's2', topic_name: 'Pricing and offers', title: 'Payment plans', statement: 'Podia reports that creators offering payment plans saw 22% higher course sales in 2026.' }]]);
const EE = new Map([['e1', { id: 'e1', label: 'Share of customers whose first purchase was “Meditation Pass 2026”', value: 40, unit: 'pct', text: '40%', source: 'Customer value' }], ['e2', { id: 'e2', label: 'Customers who bought again', value: 12, unit: 'count', text: '12', source: 'Customer value' }]]);
const okS = { headline: 'Try a free class before the next course opens', kind: 'ad angle', why: 'Thinkific reports that 24% of people who attended a free class bought a course within a week in 2026.', try: 'Offer one free class to the email list and note how many attendees sign up.', outside_ids: ['s1'], ep_ids: [] };
const cs = o => G.checkSuggestion({ ...okS, ...o }, SS, EE);
ck('a plain suggestion that restates its statement stands', cs({}) === '', cs({}));
ck('our own numbers may be cited and quoted (40%, and a name with a year in it)', cs({ headline: 'Worth a free class for the “Meditation Pass 2026” buyers', why: 'Thinkific reports that 24% of people who attended a free class bought a course in 2026. Our share of customers whose first purchase was “Meditation Pass 2026” is 40%.', ep_ids: ['e1'] }) === '', cs({ headline: 'Worth a free class for the “Meditation Pass 2026” buyers', why: 'Thinkific reports that 24% of people who attended a free class bought a course in 2026. Our share of customers whose first purchase was “Meditation Pass 2026” is 40%.', ep_ids: ['e1'] }));
ck('an id that does not exist is dropped (outside or ours)', /does not exist/.test(cs({ outside_ids: ['s9'] })) && /does not exist/.test(cs({ ep_ids: ['e9'] })));
ck('no outside statement cited is dropped (even when ours is)', /no outside statement/.test(cs({ outside_ids: [], ep_ids: ['e1'] })) && /no outside statement/.test(cs({ outside_ids: undefined })));
ck('a number in none of the cited items is dropped, in the headline, the reason or the test (45%, $9, 2027, 73% of ours, “three”)', [{ why: 'Thinkific reports that 45% of people who attended a free class bought a course within a week in 2026.' }, { headline: 'Try a free class priced at $9 before the next course' }, { try: 'Offer one free class to the email list in 2027 and note the sign-ups.' }, { try: 'Offer three free classes to the email list and note the sign-ups.' }, { why: 'Thinkific reports that 24% of people who attended a free class bought a course. Of ours, 73% did.', ep_ids: ['e1'] }].every(o => /number in it/.test(cs(o))), JSON.stringify([cs({ try: 'Offer three free classes to the email list and note the sign-ups.' }), cs({ why: 'Thinkific reports that 24% of people who attended a free class bought a course. Of ours, 73% did.', ep_ids: ['e1'] })]));
ck('a number is accepted only for the item that has it: 12 is ours (a count), not a percentage', cs({ why: 'Thinkific reports that 24% of people who attended a free class bought a course in 2026. Our 12 customers bought again.', ep_ids: ['e2'] }) === '' && /number in it/.test(cs({ why: 'Thinkific reports that 12% of people who attended a free class bought a course in 2026.', ep_ids: ['e2'] })), cs({ why: 'Thinkific reports that 24% of people who attended a free class bought a course in 2026. Our 12 customers bought again.', ep_ids: ['e2'] }));
ck('an outside claim that none of the cited statements make is dropped, even beside a true sentence', /none of the statements/.test(cs({ why: 'Thinkific reports that 24% of people who attended a free class bought a course in 2026. Hootsuite found that influencer takeovers attract younger viewers on reels.' })) && /none of the statements/.test(cs({ why: 'Instagram stories attract younger viewers during lunch breaks across several countries.' })));
ck('a promise or a guarantee is dropped (will, guarantee, double, 10x, certain, proven)', ['Try a free class that will bring more sign-ups', 'Try a free class and double your sign-ups', 'Try a free class for 10x sign-ups', 'Try a free class, a guaranteed success', 'Try a free class, certainly better'].every(h => /promised/.test(cs({ headline: h }))));
ck('it must be worded as a suggestion: a verb, “Worth …”, “Consider …”, or the word suggest or worth (a bare statement is dropped, and so is a test that does not start with a verb)', /suggestion/.test(cs({ headline: 'Free classes bring attendees to the course' })) && /suggestion/.test(cs({ try: 'A free class for the email list and a count of the sign-ups.' })) && cs({ headline: 'Consider a free class before the next course opens' }) === '' && cs({ headline: 'A free class is worth trying before the next course' }) === '');
ck('it may not speak about us (our, we, EP, one of our product names) without citing one of our numbers', /none of our numbers/.test(cs({ headline: 'Try a free class for our students before the next course' })) && /none of our numbers/.test(cs({ headline: 'Try a free class for the Meditation Pass 2026 list' })));
ck('an address, a link or a phone number is dropped', ['Try a free class and email sam@example.com for sign-ups', 'Try a free class at https://example.com/class', 'Try a free class and call 555-123-4567 to sign up'].every(h => /address, a link or a phone/.test(cs({ headline: h }))));
ck('the wrong length, an unknown kind or a long reason is dropped', /length/.test(cs({ headline: 'Try it' })) && /length/.test(cs({ why: 'Thinkific reports a number. Podia reports another. A third sentence follows here too.' })) && /kind/.test(cs({ kind: 'prophecy' })));

console.log('-- our own numbers: aggregate only, nothing about a person, no group under five');
const PERSON = 'Marker Person <marker.person@example.invalid>', AD_COPY = 'RAW AD COPY: Join Sam Marker for a life-changing class';
const loaders = {
  quiz: async () => ({ total: 120, archetypes: [{ archetype: 'Kali', count: 50 }, { archetype: 'Tara', count: 40 }, { archetype: 'Rare', count: 3 }], breakdowns: [{ label: 'What draws you', total: 100, answers: [{ answer: 'Study', count: 40 }] }, { label: 'Small question', total: 10, answers: [{ answer: 'Few', count: 6 }] }] }),
  customers: async () => ({ coverage: { customers: 100 }, groups: { product: [
    { label: 'Meditation Pass', suppressed: false, customers: 40, name: PERSON, email: 'marker.buyer@example.invalid', repeat: { status: 'ok', eligible: 30, rate: 40 } },
    { label: 'Tiny Course', suppressed: false, customers: 4, repeat: { status: 'ok', eligible: 4, rate: 50 } },
    { label: 'Hidden Course', suppressed: true, text: 'fewer than 5 people' },
    { label: 'Spanda Intensive', suppressed: false, customers: 20, repeat: { status: 'early', text: 'too early' } }] } }),
  retention: async () => ({ next: [{ first: 'Meditation Pass', customers: 30, rows: [{ kind: 'product', name: 'Spanda Intensive', few: false, customers: 12, share: 40 }, { kind: 'product', name: 'Rare Thing', few: true, text: 'fewer than 5' }, { kind: 'none', name: 'Nothing yet', few: false, customers: 10, share: 33 }] }, { first: 'Small First', customers: 3, rows: [{ kind: 'product', name: 'Anything', few: false, customers: 3, share: 100 }] }] }),
  history: async () => ({ exists: true, working: [{ label: 'Video ads', reliability: 'enough', text: AD_COPY, metrics: [{ label: 'Video ads: return on ad spend', value: 2.4, unit: 'ratio' }, { label: 'Video ads: ad spend', value: 900, unit: 'usd' }] }], not_working: [{ label: 'Image ads', reliability: 'early', text: AD_COPY, metrics: [{ label: 'Image ads: cost per sign-up', value: 14.5, unit: 'usd' }, { label: 'Cost per sign-up across all sign-up ads', value: 10, unit: 'usd' }] }, { label: 'Too few', reliability: 'few', metrics: [{ label: 'Too few: return on ad spend', value: 9, unit: 'ratio' }] }] }),
};
const ep = await G.buildEpContext({ today: today0, ...loaders });
const epText = JSON.stringify(ep);
ck('ids are e1, e2 … in order; each item has an id, a label, a value, a unit, a text and a source, and nothing else', ep.length >= 9 && ep.every((e, i) => e.id === `e${i + 1}` && Object.keys(e).sort().join() === 'id,label,source,text,unit,value'), epText);
ck('the quiz: shares of the people who took it (50 of 120 → 42%), only for results with five or more people, and only the top answer of a question with enough answers', ep.some(e => /“Kali”/.test(e.label) && e.text === '42%' && e.source === 'The quiz') && !/Rare|Small question/.test(epText) && ep.some(e => /“Study”/.test(e.label) && e.text === '40%'), epText);
ck('products: the share of customers each first-purchase product has, and the repeat share where it is known; a group under five (Tiny Course), a hidden group and “too early” add nothing', ep.some(e => /first purchase was “Meditation Pass”/.test(e.label) && e.text === '40%') && ep.some(e => /first bought “Meditation Pass” and bought again within 90 days/.test(e.label) && e.text === '40%') && ep.some(e => /“Spanda Intensive”/.test(e.label) && e.text === '20%') && !/Tiny Course|Hidden Course/.test(epText) && !ep.some(e => /Spanda Intensive” and bought again/.test(e.label)), epText);
ck('repeat buying: what people buy next (12 of the 30 → 40%), never a row under five, nor “nothing yet”, nor a first product with under five customers', ep.some(e => /first bought “Meditation Pass” and next bought “Spanda Intensive”/.test(e.label) && e.text === '40%') && !/Rare Thing|Small First|Anything|Nothing yet/.test(epText));
ck('ads: which kinds did better or worse, as a number with its label (2.4×, $14.50), only where the history calls it enough or early; the ad words are never taken', ep.some(e => /Video ads: return on ad spend \(did better than the other ads\)/.test(e.label) && e.text === '2.4×') && ep.some(e => /Image ads: cost per sign-up \(did worse than the other ads\)/.test(e.label) && e.text === '$14.50') && !/Too few|across all/.test(epText) && !epText.includes('RAW AD COPY'), epText);
ck('nothing about a person: no name, no address, no marker anywhere in what was built', !/Marker|@|example\.invalid|Sam/.test(epText));
ck('a loader that fails or has nothing adds nothing and breaks nothing', (await G.buildEpContext({ today: today0, quiz: async () => { throw new Error('down'); }, customers: async () => null, retention: async () => ({}), history: async () => ({ exists: false }) })).length === 0);

console.log('-- the suggestions step of a look');
const sugLog = async () => (await (await fetch(`${MOCK}/__anthropic-log`)).json()).map(x => JSON.parse(x)).filter(b => !(b.tools || []).length && /outside_suggestions/.test(JSON.stringify(b.messages)));
const sug = m => fetch(`${MOCK}/__research?sug=${m}`).then(x => x.json());
// (the pages in the stand-in are dated from the real today, so these looks are made on the real today: first the earlier weeks are cleared, and one suggestion from the week before is put back so “Seen before” can be seen)
for (const e of ['outside_notes', 'outside_suggestions']) for (const x of await S.listRows(e, {}, { limit: 2000 })) await S.deleteRow(e, x.id);
await S.createRow('outside_suggestions', { week_start: addDays(D1, -7), headline: 'Offer a payment plan on the next course', kind: 'offer', why: 'x', try_small: 'x', confidence: 'early', norm: 'offer a payment plan on the next course', status: 'New', read_at: new Date().toISOString() });
const D7 = today0, D8 = today0, D9 = today0;
await fetch(`${MOCK}/__anthropic-log?reset=1`); await mode('good'); await sug('good');
r = await R.runResearch({ today: D7, loaders });
ck('a good look keeps eight statements and four suggestions, none left out', r.state === 'ok' && r.kept === 8 && r.suggestions.state === 'ok' && r.suggestions.kept === 4 && r.suggestions.dropped === 0, JSON.stringify(r));
const req2 = await sugLog(), b2 = req2[0] || {}, pay = JSON.parse(b2.messages?.[0]?.content || '{}');
ck('exactly one second request, with NO web tool, to the same model', req2.length === 1 && !b2.tools && b2.model === 'claude-sonnet-5-5' && b2.messages.length === 1);
ck('it is sent only the checked statements (id, topic name, source title, the statement) and our aggregate numbers (id, label, text, value, unit, source)', Object.keys(pay).sort().join() === 'kind,ours,statements' && pay.statements.length === 8 && pay.statements.every((x, i) => x.id === `s${i + 1}` && Object.keys(x).sort().join() === 'id,source,text,topic') && pay.ours.length === ep.length && pay.ours.every(e => Object.keys(e).sort().join() === 'id,label,source,text,unit,value'), Object.keys(pay).join());
ck('it holds the statements’ topic names (not the letters) and their source titles', pay.statements[0].topic === 'Ad approaches that are working' && pay.statements[0].source === 'Free class funnels for course creators' && pay.statements.every(x => !/^[a-f]$/.test(x.topic)));
const body2 = JSON.stringify(b2);
ck('nothing else went with it: no person, no address, no marker name, no group under five, no ad words, no key, no link', !/Marker|@|example\.invalid|Sam|RAW AD COPY|Tiny Course|Hidden Course|Rare Thing|Small First|Anything|Nothing yet|mock-anthropic-key/.test(body2) && !/"url"|https?:/.test(JSON.stringify(pay)));
let sv = await R.researchView({});
const items = sv.suggestions.items;
ck('four suggestions are shown, each with a headline, a kind, a reason, a small test, a confidence and its one-line meaning', sv.current && sv.suggestions.state === 'ok' && items.length === 4 && items.every(x => x.headline && x.kind && x.why && x.try_small && x.confidence && x.confidence_text && ['New', 'Seen before'].includes(x.status)), JSON.stringify(items.map(x => [x.headline, x.confidence])));
ck('the confidence is decided by code (strongest first): three independent sources and one of ours is well supported, two sources some support, one source and ours some support, one alone early', items.map(x => `${x.kind}:${x.confidence}`).join() === 'timing:well supported,ad angle:some support,offer:some support,course idea:early', items.map(x => `${x.kind}:${x.confidence}`).join());
const it1 = items.find(x => x.kind === 'ad angle'), it2 = items.find(x => x.kind === 'timing');
ck('each shows its sources as links (title, site and the day it was published) resolved from the statements it cites, https only', it2.outside.length === 3 && it2.outside.every(o => /^https:\/\//.test(o.url) && o.title && o.host && o.published) && it2.outside.map(o => o.host).sort().join() === 'developers.facebook.com,searchengineland.com,wordstream.com', JSON.stringify(it2.outside));
ck('and our own numbers it rests on, as plain facts', it1.ep.length === 1 && it1.ep[0].id === 'e1' && /took the quiz/.test(it1.ep[0].label) && it1.ep[0].text === '42%' && it2.ep.length === 1, JSON.stringify(it1.ep));
ck('a course idea or an offer can be sent to Programs; strategies, ad angles and timing cannot', items.filter(x => x.can_send).map(x => x.kind).sort().join() === 'course idea,offer' && it1.can_send === false);
const stored = (await S.listRows('outside_suggestions')).filter(x => x.week_start === D1);
ck('they are kept in their own table, one row each, with the week, sources and our numbers, and no address or name of a person', stored.length === 4 && stored.every(x => x.week_start === D1 && x.outside.length >= 1 && x.try_small && !/@|Marker/.test(JSON.stringify(x))));

console.log('-- bad suggestions are dropped, counted, never repaired');
await sug('bad'); await fetch(`${MOCK}/__anthropic-log?reset=1`);
r = await R.runResearch({ today: D8, loaders });
ck('the same four stand, seven are dropped', r.suggestions.state === 'ok' && r.suggestions.kept === 4 && r.suggestions.dropped === 7, JSON.stringify(r.suggestions));
const runRow = (await S.listRows('outside_notes', { week_start: D1, kind: 'run' }))[0], why = Object.entries(runRow.info.suggest.dropped.reduce((a, d) => (a[d] = (a[d] || 0) + 1, a), {})).map(([d, n]) => `${n} ${d}`).sort().join('|');
ck('each kind, with its reason: an unknown id, a number in none of its sources (two), an outside claim in none of them, a promise, no outside statement, a duplicate', why === ['1 It cited something that does not exist.', '2 A number in it was not in anything it cited.', '1 Its reason said something that none of the statements or numbers it cited say.', '1 It promised a result.', '1 It cited no outside statement.', '1 It said the same thing as a suggestion already kept.'].sort().join('|'), why);
sv = await R.researchView({});
ck('the page data says how many were left out, and shows only the four good ones', sv.suggestions.items.length === 4 && sv.suggestions.left_out === 7 && !/45%|73%|influencer|double|s999/.test(JSON.stringify(sv.suggestions.items)));
ck('no bad suggestion was repaired: none has a changed number, a trimmed reason or a different headline', sv.suggestions.items.every(x => ['Try a free-class funnel before the next course opens', 'Worth watching ad costs closely over the holiday weeks', 'Offer a payment plan on the next course', 'Consider a short meditation teacher training intensive'].includes(x.headline)));
ck('a headline seen in an earlier week is “Seen before”, the others are New', sv.suggestions.items.filter(x => x.status === 'Seen before').map(x => x.headline).join() === 'Offer a payment plan on the next course' && sv.suggestions.items.filter(x => x.status === 'New').length === 3, JSON.stringify(sv.suggestions.items.map(x => x.status)));
ck('looking again in the same week replaces that week’s suggestions (four, not eight)', (await S.listRows('outside_suggestions')).filter(x => x.week_start === D1).length === 4);

console.log('-- dismissing');
{
  const one = sv.suggestions.items[0], d1 = await G.dismissSuggestion(one.id, 'Jacob'), row = await S.getRow('outside_suggestions', one.id);
  ck('Dismiss hides one for good: it is stored as Dismissed with who and when', d1.ok && row.status === 'Dismissed' && row.dismissed_by === 'Jacob' && !!row.dismissed_at);
  ck('an unknown suggestion is not found (404)', (await G.dismissSuggestion('sug_nope', 'Jacob')).status === 404);
  await sug('good');
  const offer = (await R.researchView({})).suggestions.items.find(x => x.kind === 'offer'); await S.updateRow('outside_suggestions', offer.id, { idea_id: 'tpc_sent_before' });
  r = await R.runResearch({ today: D8, loaders });
  const again = (await R.researchView({})).suggestions.items;
  ck('looking again keeps it dismissed (it is not suggested again), and the other three are as before', again.length === 4 && again.find(x => x.headline === one.headline).status === 'Dismissed' && again.filter(x => x.status !== 'Dismissed').length === 3 && again.find(x => x.kind === 'offer').idea_id === 'tpc_sent_before', JSON.stringify(again.map(x => x.status)));
}

console.log('-- no suggestion is ever invented');
{
  await fetch(`${MOCK}/__anthropic-log?reset=1`);
  const none = await G.makeSuggestions({ statements: [], ep });
  ck('no checked statements: no suggestions and no request is made', none.state === 'no_statements' && none.items.length === 0 && (await sugLog()).length === 0);
  await sug('fail'); r = await R.runResearch({ today: D9, loaders });
  let vf = await R.researchView({});
  ck('the second request failing: the facts are kept, no suggestions, said plainly', r.state === 'ok' && r.kept === 8 && r.suggestions.state === 'failed' && vf.current && vf.notes.length === 8 && vf.suggestions.items.length === 0 && /couldn’t be made just now/.test(vf.suggestions.message) && (await S.listRows('outside_suggestions')).filter(x => x.week_start === D1).length === 0, JSON.stringify(r));
  await sug('empty'); r = await R.runResearch({ today: D9, loaders }); vf = await R.researchView({});
  ck('an answer with no suggestions in it: none shown, and nothing made up in its place', r.suggestions.state === 'empty' && vf.suggestions.items.length === 0 && /Nothing was made up|none are shown/.test(vf.suggestions.message), JSON.stringify(r.suggestions));
  await sug('good'); await fetch(`${MOCK}/__anthropic-log?reset=1`);
  const KEY2 = process.env.ANTHROPIC_API_KEY; delete process.env.ANTHROPIC_API_KEY;
  const nk = await G.makeSuggestions({ statements: [{ id: 's1', topic: 'a', topic_name: 'x', statement: 'Thinkific reports that 24% of people who attended a free class bought a course within a week in 2026.', sources: [{ url: 'https://www.thinkific.com/x', title: 't' }] }], ep });
  ck('no key: no suggestions, nothing is asked', nk.state === 'no_key' && nk.items.length === 0 && (await sugLog()).length === 0);
  process.env.ANTHROPIC_API_KEY = KEY2;
}

console.log('-- the run deadline');
{
  process.env.ADS_RESEARCH_BUDGET_MS = '5';
  await fetch(`${MOCK}/__anthropic-log?reset=1`);
  const r5 = await R.runResearch({ today: today0, loaders }), v5 = await R.researchView({});
  delete process.env.ADS_RESEARCH_BUDGET_MS;
  ck('past the deadline the facts are saved, no suggestion request is made, and it says it ran out of time', r5.state === 'ok' && r5.kept === 8 && r5.suggestions.state === 'deadline' && (await sugLog()).length === 0 && v5.notes.length === 8 && v5.suggestions.state === 'deadline' && /ran out of time/.test(v5.suggestions.message), JSON.stringify(r5));
  const r6 = await R.runResearch({ today: today0, loaders, budgetMs: 20000 });
  ck('with enough time left (over ten seconds) the suggestions are made', r6.suggestions.state === 'ok' && r6.suggestions.kept === 4, JSON.stringify(r6));
}
console.log(bad ? `${bad} FAILED` : 'all ok'); process.exit(bad ? 1 : 0);
