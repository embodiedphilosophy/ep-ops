// Errors & Fixes ↔ the feedback sheet, the pure rules (no network): node scripts/ops-test/fixes-sheet.mjs
// which row becomes which fix, which system it is, the words, the urgency, what the sheet row should say, ticked boxes, a form row from Ops.
import { FEEDBACK_TABS, rowToReport, sheetLine, formRowFor, guessSystem, isTicked, cell, headerFor, toFix } from '../../lib/ops/fixmath.js';
let bad = 0; const t = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + JSON.stringify(x).slice(0, 500)}`); if (!ok) bad++; };
const [FORM, LIST] = FEEDBACK_TABS;

const elena = { 'resolved? @Jacob': 'FALSE', Report: '', 'date seen': 'Nov 10', type: 'refinement', criticality: 'high',
  detail: 'screen jumps when making a selection (this happens on several places across whole platform)', location: 'Daily practice', url: 'https://ss.embodiedphilosophy.com/c/daily-practice' };
const r = rowToReport(LIST, elena, 9);
t('an Elena row becomes a Circle fix, this week, from Elena, with its source', r.system === 'circle' && r.urgency === 'week' && r.reported_by === 'Elena (UX review)' && r.source === 'List - Elena!9', r);
t('the title is short and the description keeps everything', r.title.length <= 90 && /screen jumps/.test(r.title) && /Where: Daily practice/.test(r.description) && /Importance: high/.test(r.description), r);
t('the page link is kept; "Nov 10" is a date', r.page_url === elena.url && /^2026-11-10/.test(r.reported_at), r);
t('a low one is "when there’s time"', rowToReport(LIST, { ...elena, criticality: 'low' }, 3).urgency === 'later');
t('a row with no words is skipped', rowToReport(LIST, { ...elena, detail: '  ' }, 4) === null);
t('a row with a name keeps it', rowToReport(LIST, { ...elena, Report: 'Floss' }, 2).reported_by === 'Floss');

const form = { Timestamp: '12/14/2026 10:02:11', "What's the problem, bug or suggestion?": 'The Join button on Meditation Mondays goes to last week. Students wrote in.',
  'Where in the platform or website did this happen?': 'Circle, Meditation Pass hub', 'Screenshot or screen recording (link)': 'https://drive.google.com/file/d/x', 'Your name and/or email': 'Ichha' };
const f = rowToReport(FORM, form, 2);
t('a form answer is matched even with a straight apostrophe in its question', !!f && f.reported_by === 'Ichha' && f.screenshot === 'https://drive.google.com/file/d/x' && f.system === 'circle', f);
t('the title stops at the first sentence', f.title === 'The Join button on Meditation Mondays goes to last week.', f.title);

t('systems from links and places', guessSystem('https://www.embodiedphilosophy.com/events', 'WEBSITE') === 'website' && guessSystem('', 'Calnedar') === 'circle'
  && guessSystem('https://ops.embodiedphilosophy.com/ops/fixes', '') === 'ops' && guessSystem('', 'Members space') === 'circle' && guessSystem('', 'Zoom recording') === 'other');
t('ticked boxes in every shape', ['TRUE', 'true', 'Yes', '✓', 'x', 'Fixed'].every(isTicked) && !['FALSE', '', 'no', 'maybe'].some(isTicked));
t('headers match loosely', cell({ 'Resolved? @JACOB ': 'TRUE' }, 'resolved? @Jacob') === 'TRUE' && headerFor(['Ops ID', 'status'], 'Status') === 'status');

const open = sheetLine({ id: 'FX-1', title: 'x', status: 'Working on it', notes: '' });
const done = sheetLine({ id: 'FX-1', title: 'x', status: 'Fixed', notes: 'Lining figures across Circle\npages.', fixed_at: '2026-12-15T12:00:00Z' });
t('the sheet line of an open fix: id and status, not resolved', open['Ops ID'] === 'FX-1' && open.Status === 'Working on it' && !open.resolved && open['Done on'] === '');
t('the sheet line of a fixed one: what was done on one line, the day, resolved', done.resolved && done['Done on'] === '2026-12-15' && done['What was done'] === 'Lining figures across Circle pages.', done);
t('"Needs Jake" is not resolved; "Not needed" is', !sheetLine({ id: 'a', status: 'Needs Jake' }).resolved && sheetLine({ id: 'a', status: 'Not needed', fixed_at: '2026-12-01' }).resolved);
const fr = formRowFor(toFix({ id: 'FX-9', title: 'Checkout button does nothing', description: 'On the Winter page.', system: 'website', page_url: 'https://embodiedphilosophy.com/lp/winter', reported_by: 'Floss Harry', reported_at: '2026-12-15T11:00:00Z' }));
t('a fix reported in Ops becomes a form row the team can read', /Checkout button does nothing/.test(fr[FORM.text]) && /The website/.test(fr[FORM.where]) && fr[FORM.by] === 'Floss Harry (in Ops)' && fr[FORM.when] === '2026-12-15 11:00', fr);
t('toFix keeps the source', toFix({ id: 'a', title: 'b', source: 'List - Elena!5' }).source === 'List - Elena!5');
console.log(bad ? `\n${bad} failed` : '\nall passed'); process.exit(bad ? 1 : 0);
