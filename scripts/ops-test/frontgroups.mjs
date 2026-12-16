// Program Design's front page as a short list (lib/ops/frontgroups.js). node --import ./scripts/ce-test/register.mjs scripts/ops-test/frontgroups.mjs
import { groupRows } from '../../lib/ops/frontgroups.js';
let bad = 0; const t = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + JSON.stringify(x)}`); if (!ok) bad++; };
const row = (key, title, extra = {}) => ({ key, series: extra.series ?? key, title, group: 'other', stages: ['d', '', '', '', '', '', '', ''], next: '', launch: '', date: '2027-01-01', ...extra });
const label = id => ({ special: 'Special Events', 'c-llr': 'Living Room Lectures', wisdom: 'Wisdom School' })[id] || '';
const rows = [
  row('ws', 'Wisdom School', { container: true, parts: [row('mp', 'Meditation Pass')] }),
  row('nav', 'Navaratri', { group: 'special', date: '2027-03-01' }), row('s21', '21-day Sādhana', { group: 'special', date: '2027-02-01' }),
  row('one', 'Open mic night', { series: '' }), row('two', 'Book launch', { series: '' }),
  row('solo', 'The Heart of Recognition'), row('pen', 'Held with teacher', { tentative: true, series: '' }),
  row('wsl', 'Monthly lecture', { group: 'wisdom' }),
];
const out = groupRows({ rows, label });
const g = k => out.find(x => x.key === k);
t('programs made of parts stay as they are', out.some(r => r.key === 'ws' && r.parts.length === 1));
t('standalone programs of one kind fold into one row', g('group:cat-special')?.parts.map(p => p.key).join() === 'nav,s21' && g('group:cat-special').title === 'Special Events', out.map(r => r.key));
t('with its count and earliest date', g('group:cat-special').sub === '2 programs' && g('group:cat-special').date === '2027-02-01');
t('single events fold into one row', g('group:singles')?.parts.length === 2 && g('group:singles').sub === '2 events');
t('a standalone program with no category stays', out.some(r => r.key === 'solo'));
t('a held (tentative) item stays', out.some(r => r.key === 'pen'));
t('a kind named like a program that exists is not folded again', !g('group:cat-wisdom') && out.some(r => r.key === 'wsl'));
t('the list is short', out.length === 6, out.map(r => r.key));
t('rolled-up bar: done only when every member is done', g('group:cat-special').stages[0] === 'd');
process.exitCode = bad ? 1 : 0;
