// lib/ops/promoimages.js: a program's promo pictures, found for a teacher's offering by the program's name (Media › Promo and Designs, and
// Ad creative marked for its campaign); plain artwork, other programs and a shared word ("meditation") are left out. Pure:
// node --import ./scripts/ce-test/register.mjs scripts/ops-test/promoimages.mjs
import { promoFor, nameKey, groupsFor, parseSets } from '../../lib/ops/promoimages.js';
let fails = 0; const t = (n, ok, x = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${n}${ok ? '' : '  ' + JSON.stringify(x)}`); if (!ok) fails++; };
const id = n => `1AbCdEfGhIjKlMnOpQrStUvWxYz${n}`;
const lib = [
  { image_id: 'IMG-1', file_name: 'MR27_Countdown_5.jpg', program: 'Meditation Resolution', tags: 'Meditation Resolution 2027', has_text: 'TRUE', drive_file_id: id(1) },
  { image_id: 'IMG-2', file_name: 'MR27_Countdown_4.jpg', program: '', tags: 'uploaded by Jacob Kyle, Meditation Resolution 2027', has_text: 'TRUE', drive_file_id: id(2) },
  { image_id: 'IMG-3', file_name: 'Lotus.jpg', program: 'Meditation Resolution', tags: '', has_text: 'FALSE', drive_file_id: id(3) },   // plain art
  { image_id: 'IMG-4', file_name: 'Hidden.jpg', program: 'Meditation Resolution', has_text: 'TRUE', hidden: 'TRUE', drive_file_id: id(4) },
  { image_id: 'IMG-5', file_name: 'WS.jpg', program: 'Wisdom School', tags: 'meditation', has_text: 'TRUE', drive_file_id: id(5) },
  { image_id: 'IMG-6', file_name: 'MR27_Card.png', program: 'Meditation Resolution', type: 'Design', has_text: 'FALSE', drive_file_id: id(6) },
];
const ads = [{ id: 'a1', kind: 'image', status: 'new', for_campaign: 'Meditation Resolution (MR27)', name: 'MR ad', url: 'https://x.public.blob.vercel-storage.com/ads-creative/a.jpg' },
  { id: 'a2', kind: 'image', status: 'set_aside', for_campaign: 'Meditation Resolution (MR27)', name: 'Set aside', url: 'https://x/b.jpg' },
  { id: 'a3', kind: 'video', status: 'new', for_campaign: 'Meditation Resolution (MR27)', name: 'Video', url: 'https://x/c.mp4' }];
const edwin = { whole: 'Meditation Resolution 2027', programName: 'Meditation Resolution', title: 'Meditation Resolution 2027: Lecture: Patañjali’s map of the mind' };
t('names lose years and codes', nameKey('Meditation Resolution (MR27)') === 'meditation resolution' && nameKey('Meditation Resolution 2027') === 'meditation resolution');
const got = promoFor(edwin, lib, ads).map(x => x.id).sort();
t('Edwin gets the program’s promo pictures, its design and its ad creative', JSON.stringify(got) === JSON.stringify(['IMG-1', 'IMG-2', 'IMG-6', 'ad:a1']), got);
const one = promoFor(edwin, lib, ads).find(x => x.id === 'IMG-1');
t('a library picture is shown and downloaded through Ops’ promo route', one.url === `/api/teach/promo?id=${id(1)}` && one.download === `/api/teach/promo?id=${id(1)}&download=1`, one);
t('a picture sent on to Ad creative isn’t offered twice', !promoFor(edwin, [{ ...lib[0], category: 'Ad creative' }], []).length);
t('another program’s, sharing only the word “meditation”, gets nothing of these', promoFor({ title: 'Meditation Mondays' }, lib, ads).length === 0, promoFor({ title: 'Meditation Mondays' }, lib, ads));
t('an offering with no promo gets none', promoFor({ title: 'Living Room Lecture: Recognition' }, lib, ads).length === 0);
// Groups: as saved in Ops, else one group of the program's Promo pictures
const found = promoFor(edwin, lib, ads);
const d = groupsFor(found, null);
t('nothing saved: one group of the Media library’s Promo pictures, Ad creative left to add', d.length === 1 && !d[0].title && d[0].items.every(x => x.source === 'Media library') && d[0].items.length === 3, d);
const sets = parseSets(JSON.stringify([{ title: 'Countdown posts', text: 'One a day.', ids: ['IMG-1', 'IMG-2', 'gone'] }, { title: 'Ads', text: '', ids: ['ad:a1'] }, { title: 'Empty', ids: [] }]));
const g = groupsFor(found, sets);
t('saved groups keep their heading, description and order; a missing picture and an empty group drop out', g.length === 2 && g[0].title === 'Countdown posts' && g[0].text === 'One a day.' && g[0].items.map(x => x.id).join() === 'IMG-1,IMG-2' && g[1].items[0].id === 'ad:a1', g);
t('unreadable saved groups count as none saved', parseSets('not json') === null);
console.log(fails ? `${fails} failed` : 'all passed'); process.exit(fails ? 1 : 0);
