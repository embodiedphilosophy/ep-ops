// Programs › Year (lib/ops/programyear.js), no network: lanes, bars vs dots vs one-offs, names that never overlap, the busy row.
// node --import ./scripts/ce-test/register.mjs scripts/ops-test/programs-year.mjs
import { yearTimeline } from '../../lib/ops/programyear.js';
const ev = (d, t) => ({ date: d, title: t });
const mondays = []; for (let t = Date.parse('2026-12-07'); t < Date.parse('2027-12-01'); t += 7*864e5) mondays.push(new Date(t).toISOString().slice(0,10));
const rows = [
 { key:'P-k', title:'Winter Term: The Many Faces of Kālī', date:'2027-01-27', end_date:'2027-03-17', program:'k', group:'sadhana', allSessions:8 },
 { key:'P-s', title:'Spring Term', date:'2027-04-21', end_date:'2027-06-09', program:'s', group:'sadhana', allSessions:8 },
 { key:'P-h', title:'Fall Term: The Heart of Recognition', date:'2026-10-01', end_date:'2026-12-16', program:'h', group:'sadhana', allSessions:10 },
 { key:'P-a', title:'The Attention Project', date:'2027-01-05', end_date:'2027-12-07', program:'a', group:'wisdom', allSessions:12 },
 { key:'P-c', title:'Christian Mysticism: A Learning Pathway', date:'2027-02-02', end_date:'2027-05-04', program:'c', group:'wisdom', allSessions:4 },
 ...Array.from({length:12},(_,i)=>({ key:'MM-'+i, title:'Meditation Monday: x (4 sessions)', date:mondays[i*4], end_date:mondays[i*4+3], group:'meditation', events: mondays.slice(i*4,i*4+4).map(d=>ev(d,'Meditation Monday: Stillness')) })),
 { key:'E1', title:'Meditation Resolution 2027', date:'2027-01-01', end_date:'2027-01-05', program:'mr', group:'special', allSessions:10 },
 { key:'E2', title:'Vasanta Navarātri', date:'2027-03-08', end_date:'2027-03-16', program:'vn', group:'special' },
 { key:'E3', title:'Way of the Waves retreat', date:'2027-03-27', end_date:'2027-04-02', group:'special', events:[ev('2027-03-27','x')] },
 { key:'L1', title:'Living Room Lecture: Bhakti', date:'2027-01-14', group:'lrl', events:[ev('2027-01-14','Living Room Lecture: Bhakti')] },
 { key:'L2', title:'Living Room Lecture: Rasa', date:'2027-02-11', group:'lrl', events:[ev('2027-02-11','Living Room Lecture: Rasa')] },
 { key:'L3', title:'Living Room Lecture: Tantra', date:'2027-03-11', group:'lrl', events:[ev('2027-03-11','Living Room Lecture: Tantra')] },
 ...['2027-01-12','2027-02-02','2027-03-02','2027-04-06'].map((d,i)=>({ key:'W'+i, title:'Lecture '+i, date:d, track:'WSML', group:'wisdom', events:[{date:d,title:'Lecture title '+i,track:'WSML'}] })),
 { key:'O1', title:'SLBT Orientation', date:'2027-01-09', group:'sahridaya', events:[ev('2027-01-09','SLBT Orientation')] },
];
const t = yearTimeline(rows, '2026-12-15', { href: r => '/x/' + r.key });
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
const lane = k => t.lanes.find(l => l.key === k);
ck('the year runs Dec 2026 to Nov 2027', t.from === '2026-12-01' && t.to === '2027-11-30' && t.months.length === 12);
ck('today sits near the start', t.today > 3 && t.today < 5);
ck('the weekly Mondays are one row of dots, not twelve bars', lane('meditation').items.length === 1 && lane('meditation').items[0].kind === 'dots' && lane('meditation').items[0].dates.length === 48);
ck('three lectures under one name are dots', lane('lrl').items[0].kind === 'dots');
ck('a one-day orientation is a one-off', lane('sahridaya').items[0].kind === 'one');
ck('a long program carries its name inside', lane('wisdom').items.find(i => /Attention/.test(i.name)).inside);
ck('no two things on a row overlap, names included', t.lanes.every(l => l.items.every(a => l.items.every(b => a === b || a.line !== b.line || a.occ[1] <= b.occ[0] || b.occ[1] <= a.occ[0]))));
ck('every name stays inside the year', t.lanes.every(l => l.items.every(i => i.occ[0] >= -0.01 && i.occ[1] <= 100.01)));
ck('the busiest week counts the overlap', t.busiest >= 4, String(t.busiest));
ck('monthly lectures with their own titles share one row of dots', lane('wisdom').items.some(i => i.kind === 'dots' && i.name === 'Monthly lecture' && i.dates.length === 4 && i.dates[0].title === 'Lecture title 0'));
ck('campaigns are left out', yearTimeline([{ campaign: true, title: 'x', date: '2027-01-01', group: 'other' }], '2026-12-15').lanes.length === 0);
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
