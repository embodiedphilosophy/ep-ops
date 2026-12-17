// The tick-off rules for the Workflows page's new steps (lib/ops/autocomplete.js): teacher, zoom, reminder, and the wording
// that picks them. No network. node --import ./scripts/ce-test/register.mjs scripts/ops-test/workflow-rules.mjs
import { ruleOf, doneBecause } from '../../lib/ops/autocomplete.js';
let bad = 0; const t = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + JSON.stringify(x)}`); if (!ok) bad++; };
t('the wording picks the new rules', ruleOf({ task: 'Invite a teacher' }) === 'teacher' && ruleOf({ task: 'Check the Zoom link' }) === 'zoom'
  && ruleOf({ task: 'Approve the one-hour reminder' }) === 'reminder' && ruleOf({ task: 'Confirm guest and topic' }) === 'manual', [ruleOf({ task: 'Invite a teacher' }), ruleOf({ task: 'Check the Zoom link' }), ruleOf({ task: 'Approve the one-hour reminder' })]);
t('the old rules still read the same', ruleOf({ task: 'Send bio and headshot' }) === 'bio' && ruleOf({ task: 'Members email #1' }) === 'kit_email' && ruleOf({ task: 'Promo email #2' }) === 'kit_email');
t('done_when beats the wording', ruleOf({ task: 'Invite a teacher', done_when: 'manual' }) === 'manual' && ruleOf({ task: 'x', done_when: 'zoom' }) === 'zoom');
const s = { page: () => null, zoomIds: new Set(['84252947892']), kit: { broadcasts: [
  { id: 1, subject: 'We begin in one hour: The Scattered Mind', ids: ['E060'], at: '2027-01-12T23:00:00Z', sent: false, reminder: true },
  { id: 2, subject: '[E061] Members email', ids: ['E061'], at: '2027-01-10T15:00:00Z', sent: false, reminder: false }] } };
const ev = o => ({ sched_id: 'E060', track: 'WSML', teachers: '', zoom: '', zoom_link: '', ...o });
t('teacher: waits until someone is named', doneBecause('teacher', ev(), '', s) === '' && /Abha is named/.test(doneBecause('teacher', ev({ teachers: 'Abha' }), '', s)));
t('zoom: a link on EP’s Zoom ticks it', /meeting 84252947892/.test(doneBecause('zoom', ev({ zoom_link: 'https://us02web.zoom.us/j/84252947892?pwd=x' }), '', s)));
t('zoom: a link Zoom doesn’t have waits for a person', doneBecause('zoom', ev({ zoom_link: 'https://us02web.zoom.us/j/11111111111' }), '', s) === '');
t('zoom: Zoom unreachable, it waits', doneBecause('zoom', ev({ zoom_link: 'https://us02web.zoom.us/j/84252947892' }), '', { ...s, zoomIds: null }) === '');
t('zoom: a session in Circle needs no link', /runs in Circle/.test(doneBecause('zoom', ev({ track: 'SS' }), '', s)) && doneBecause('zoom', ev({ track: 'WSML' }), '', s) === '');
t('reminder: Ops’s reminder in Kit ticks it', /reminder .*scheduled/.test(doneBecause('reminder', ev(), '', s)));
t('reminder: a promo email with the ID doesn’t', doneBecause('reminder', ev({ sched_id: 'E061' }), '', s) === '');
console.log(bad ? `\n${bad} FAILED` : '\nall passed'); process.exit(bad ? 1 : 0);
