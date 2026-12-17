// Program Design › Copy, "Fill in from what we already use": the pure part (lib/ops/copyfill.js). No network.
// node --import ./scripts/ce-test/register.mjs scripts/ops-test/copyfill-rules.mjs
import { copyProposal, copyFillChanges, faqOf, themeFor } from '../../lib/ops/copyfill.js';
import { wordsOf, wordsChanges } from '../../lib/ops/words.js';
const ok = (c, m, d = '') => { console.log(c ? 'PASS' : 'FAIL', m, c ? '' : d); if (!c) process.exitCode = 1; };
const themes = [{ year: '2026', title: 'The Inner Life', tagline: 'Old' }, { year: '2027', title: 'The Attention Project', tagline: 'What you attend to, you become.' }];
const theme = themeFor('Wisdom School 2027: The Attention Project', themes);
ok(theme?.year === '2027', 'the theme is the one in the program’s title');
ok(themeFor('Retreat Season', themes) === null && themeFor('Wisdom School 2028: The Attention Project', themes) === null, 'no theme for another program, or the same title in another year');
const long = 'Q'.repeat(90);
const content = { faq: { items: ['Can I come to just one lecture?|Yes, when a lecture has single tickets.', 'What if I can’t make it live?|Every session is recorded.', 'broken line', { q: long, a: 'Long answer' }, { question: 'Can I cancel?', answer: 'Any time.' }] } };
ok(faqOf(content).length === 4 && faqOf({}).length === 0, 'the page’s questions in either form; broken lines skipped');
const emails = [{ id: 'EM017', date: '2027-01-26', subject: 'Who is harvesting your attention?', status: 'Draft' }, { id: 'EM019', date: '2027-01-07', subject: 'Wisdom School has a new home', status: 'Scheduled' }, { id: 'EM9', subject: '(no subject)' }];
const empty = wordsOf({});
const p = copyProposal({ words: empty, theme, page: { name: 'the Wisdom School page', content }, emails });
ok(p.positioning === 'What you attend to, you become.', 'positioning from the theme tagline');
ok(p.add.faq.length === 4 && p.add.faq.every(x => x.status === 'Approved') && p.add.faq[0].label === 'Can I come to just one lecture?', 'four questions, marked Approved, question as the label');
ok(p.add.faq[2].label.length === 80 && p.add.faq[2].text.startsWith(long), 'a question longer than the label keeps all of it in the text');
ok(p.add.subjects.length === 2 && p.add.subjects[0].label === 'EM017 · 26 Jan' && p.add.subjects[0].status === 'Draft' && p.add.subjects[1].status === 'Approved', 'subject lines from the Email Plan; Approved once scheduled; no-subject skipped', JSON.stringify(p.add.subjects));
ok(!p.empty && p.lines.length === 3 && p.add.posts.length === 0 && p.add.ads.length === 0, 'three lines of what would be added; nothing invented for posts or ads');
// Only adds: what is written stays, and what is already there is not proposed again
const have = wordsOf({ positioning: 'Ours', words: { faq: [{ id: 'a', label: 'can i come to just one lecture?', text: 'x', status: 'Draft' }], subjects: [{ id: 'b', label: 'Promo', text: 'Who is harvesting your attention?' }] } });
const q = copyProposal({ words: have, theme, page: { name: 'the page', content }, emails });
ok(q.positioning === '' && q.add.faq.length === 3 && q.add.subjects.length === 1, 'nothing already written is proposed again (positioning, a question, a subject)', JSON.stringify(q.add));
const c = wordsChanges(copyFillChanges(have, q, 'k1'));
ok(!('positioning' in c) && c.words.faq.length === 4 && c.words.faq[0].id === 'a' && c.words.faq[0].status === 'Draft' && c.words.subjects.length === 2, 'saving keeps what was there first and unchanged, then adds', JSON.stringify(c.words.faq.map(x => x.id)));
ok(new Set(c.words.faq.map(x => x.id)).size === 4 && c.words.faq.every(x => x.id.length <= 20), 'new pieces get their own ids');
const none = copyProposal({ words: wordsOf({ positioning: 'x' }), theme: null, page: null, emails: [] });
ok(none.empty && none.sources.length === 0 && Object.keys(copyFillChanges(wordsOf({}), none)).length === 0, 'nothing to go on: an empty proposal that saves nothing');
