// Teachers phase 5: the Directory's cards (who is teaching what, their state, invitations, set-up) as pure functions. No server needed.
import { teacherCards, counts, rangeOf, initials } from '../../lib/ops/teacherdir.js';
let bad = 0; const t = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + x}`); if (!ok) bad++; };
const ev = (id, date, o = {}) => ({ sched_id: id, date, end_date: date, status: 'Confirmed', title: 'Meditation Mondays: Dec', series: '', track: 'MM', teacher_host_emails: '', teachers: '', ...o });
const today = '2026-12-10';
const profiles = [{ email: 'mary@x.co', name: 'Mary Reilly Nichols', bio: 'b', photo_url: 'p', onboarded_on: '2026-09-01', role: 'Teacher' }, { email: 'tova@x.co', name: 'Tova Olsson', bio: '', photo_url: '' },
  { email: 'floss@x.co', name: 'Floss Harry' }, { email: 'test@x.co', name: 'Test Teacher' }, { email: 'gone@x.co', name: 'Hidden One', hidden: 'TRUE' }];
const cal = [ev('E1', '2026-12-14', { teacher_host_emails: 'mary@x.co' }), ev('E2', '2026-12-21', { teacher_host_emails: 'tova@x.co' }), ev('E3', '2026-12-01', { teacher_host_emails: 'floss@x.co' })];
const invites = [{ id: 'I1', email: 'mary@x.co', status: 'accepted', offering: 'event:E1', offering_title: 'Dec MM', created_at: '2026-10-01', responded_at: '2026-10-02' }, { id: 'I2', email: 'tova@x.co', status: 'sent', offering: 'event:E2', created_at: '2026-12-02' }];
const c = teacherCards(cal, { invites, profiles, signed: new Set(['mary@x.co']), today }), by = n => c.find(x => x.name === n);
t('test and hidden profiles are left out', !by('Test Teacher') && !by('Hidden One'));
t('Mary: all set (said yes, signed, bio and headshot)', by('Mary Reilly Nichols').group === 'set', by('Mary Reilly Nichols').group);
t('Tova: follow-up due (added by hand, no bio, not signed)', by('Tova Olsson').group === 'follow');
t('Floss: only a past session, so nothing scheduled', by('Floss Harry').group === 'none' && by('Floss Harry').next === 'Nothing scheduled');
t('people with sessions come before people without', c[c.length - 1].name === 'Floss Harry');
t('invitation text names the date', by('Mary Reilly Nichols').invites[0].text === 'Said yes on 2 Oct', by('Mary Reilly Nichols').invites[0].text);
t('set-up checklist', by('Tova Olsson').setup.find(s => s.label === 'Bio & headshot').text === 'Missing' && by('Mary Reilly Nichols').setup.every(s => s.done));
t('counts', JSON.stringify(counts(c)) === JSON.stringify({ all: 3, follow: 1, waiting: 0, set: 1 }), JSON.stringify(counts(c)));
t('ranges and initials', rangeOf('2026-12-03', '2026-12-10') === '3–10 Dec' && rangeOf('2026-12-07', '2026-12-07') === '7 Dec' && initials('Mary Reilly Nichols') === 'MR' && initials('Abba [Surname]') === 'A');
console.log(bad ? `\n${bad} FAILED` : '\nall passed'); process.exit(bad ? 1 : 0);
