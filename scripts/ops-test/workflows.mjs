// Tasks & Workflows → Workflows, the pure rules (lib/ops/workflows.js). node scripts/ops-test/workflows.mjs
import { groupWorkflows, checkStep, whenLabel, phaseOf, doneLabel, nameOf, suggestionsFor, checkPbStep, pbWhen, pbOrdered, PLAYBOOK_FOR, reachOf } from '../../lib/ops/workflows.js';
let bad = 0; const t = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + JSON.stringify(x)}`); if (!ok) bad++; };
// Steps as lib/ops/workflowstab.js reads them off the Workflows tab
const rows = [
  { row: 5, track: 'ALL', task: 'Send bio and headshot', assign_to: 'Teacher', offset_days: '-28', active: true, goes_to: 'Dashboard + calendar' },
  { row: 6, track: 'WSML', task: 'Send slides as a PDF (if any)', assign_to: 'Teacher', offset_days: '1', active: true, goes_to: 'Dashboard + calendar' },
  { row: 7, track: 'WSML', task: 'Members email #1', assign_to: 'Jacob + Rebecka', offset_days: '-10', active: true, goes_to: 'Dashboard + calendar' },
  { row: 8, track: 'wsml', task: 'Confirm lecture title and 2–3 sentence description', assign_to: 'Teacher', offset_days: '-21', active: true, goes_to: 'Dashboard + calendar' },
  { row: 9, track: 'WSML', task: 'Invite lecturer and confirm date', assign_to: 'Jacob', offset_days: '-120', active: false, goes_to: 'Off', source: 'Suggested' },
  { row: 10, track: '', task: '' },
];
const g = groupWorkflows(rows, { tracks: ['WSML', 'MM'], defaults: { MM: 'ignored: named in code' } });
t('every kind is listed, Every program first, empty kinds too', g.map(k => k.track).join() === 'ALL,WSML,MM' && g[2].steps.length === 0, g.map(k => k.track));
t('steps are in date order, off ones too, and lower-case tracks count', g[1].steps.map(s => s.row).join() === '9,8,7,6', g[1].steps.map(s => s.row));
t('where a step goes reads plainly', reachOf(rows[1]) === 'Makes tasks' && reachOf(rows[4]) === 'Off' && reachOf({ active: true, goes_to: 'Calendar only' }) === 'Calendar only');
t('kinds read in staff words', g[1].name === 'Wisdom School monthly lecture' && nameOf('XYZ', { XYZ: 'From the sheet' }) === 'From the sheet' && nameOf('QQ') === 'QQ');
t('when reads plainly', whenLabel('-10') === '10 days before' && whenLabel('1') === '1 day after' && whenLabel('0') === 'On the day');
t('phases', phaseOf(-42) === 'Five weeks or more before' && phaseOf(-21) === 'Five to three weeks before' && phaseOf(-7) === 'The fortnight before' && phaseOf(-1) === 'The day before and the day' && phaseOf(2) === 'After');
t('ticks off: from the wording', doneLabel({ task: 'Members email #1' }).startsWith('An email carrying') && doneLabel({ task: 'Check the Zoom link' }).startsWith('The saved Zoom link') && doneLabel({ task: 'x' }) === 'Someone ticks it');
const ok = checkStep({ track: 'wsml', task: '  Check the   Zoom link ', assign_to: 'Course Host', offset_days: '-3' }, { tracks: ['WSML'], others: rows.filter(r => String(r.track).toUpperCase() === 'WSML') });
t('a good step is tidied, counted from each session and on by default', ok.values && ok.values.task === 'Check the Zoom link' && ok.values.track === 'WSML' && ok.values.offset_days === -3 && ok.values.anchor === 'Each event' && ok.values.active === true, ok);
t('a step can be saved off, with a phase and an anchor', (r => r.values?.active === false && r.values.phase === 'Plan' && r.values.anchor === 'Term start')(checkStep({ track: 'SS', task: 'x', assign_to: 'Jacob', offset_days: '-90', active: false, phase: 'Plan', anchor: 'Term start' }, { tracks: ['SS'] })));
const dup = checkStep({ track: 'WSML', task: 'members EMAIL #1', assign_to: 'Marketing', offset_days: '-9' }, { tracks: ['WSML'], others: [rows[2]] });
t('a second step with the same name is refused (tasks are matched by name)', dup.errors?.task, dup);
const badOnes = checkStep({ track: 'NOPE', task: '', assign_to: '', offset_days: 'soon', phase: 'Party', anchor: 'Whenever' }, { tracks: ['WSML'] });
t('every bad field gets a plain reason', ['track', 'task', 'assign_to', 'offset_days', 'phase', 'anchor'].every(k => badOnes.errors?.[k]), badOnes);
t('more than a year is refused', checkStep({ track: 'ALL', task: 'x', assign_to: 'Teacher', offset_days: '-400' }).errors?.offset_days);
const sug = suggestionsFor({ track: 'WSML', steps: [{ task: 'Check the Zoom link' }] });
t('suggestions leave out steps the kind already has', sug.length === 4 && !sug.some(x => x.task === 'Check the Zoom link'), sug.map(x => x.task));
t('no suggestions for Every program or launches', !suggestionsFor({ track: 'ALL', steps: [] }).length && !suggestionsFor({ track: 'LAUNCH', steps: [] }).length);
t('every suggestion passes the step check', sug.every(x => checkStep({ track: 'WSML', ...x }, { tracks: ['WSML'] }).values));
// Launch run-ups (Playbooks)
const pb = { anchors: [['open', 'Doors open'], ['close', 'Doors close'], ['term', 'Term starts']],
  steps: [{ type: 'email', step: 'Welcome', anchor: 'term', days: -1, time: '09:00', audience: 'enrolled' }, { type: 'email', step: 'Doors open', anchor: 'open', days: 0 }, { type: 'page', step: 'Landing page is live', anchor: 'open', days: -14 }, { type: 'email', step: 'Last day', anchor: 'close', days: 0 }] };
t('run-up steps run by key date, then by days', pbOrdered(pb).map(x => x.step).join('|') === 'Landing page is live|Doors open|Last day|Welcome', pbOrdered(pb).map(x => x.step));
t('run-up timing reads plainly', pbWhen(pb, pb.steps[2]) === '14 days before doors open' && pbWhen(pb, pb.steps[1]) === 'On doors open' && pbWhen(pb, pb.steps[0]) === '1 day before term starts');
const good = checkPbStep({ step: ' One week  left ', type: 'email', anchor: 'close', days: '-7', time: '', audience: 'x', i: 3 }, pb);
t('a good run-up step is tidied, keeps its other settings, and an email gets 09:00', good.value && good.value.step === 'One week left' && good.value.days === -7 && good.value.time === '09:00' && good.value.audience === 'x' && !('i' in good.value), good);
const badPb = checkPbStep({ step: '', type: 'fax', anchor: 'event', days: 'soon', time: '25:00' }, pb);
t('every bad run-up field gets a reason', ['step', 'type', 'anchor', 'days', 'time'].every(k => badPb.errors?.[k]), badPb);
t('each kind with a launch has its usual run-up', PLAYBOOK_FOR.EVENT === 'PB-course' && PLAYBOOK_FOR.SS === 'PB-ss-term' && !PLAYBOOK_FOR.MM);
console.log(bad ? `\n${bad} FAILED` : '\nall passed'); process.exit(bad ? 1 : 0);
