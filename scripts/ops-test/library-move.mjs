// No network: the member Library's move onto the Course Library catalog (lib/ops/librarymove.js planMove). What the Library showed
// (staff rows first, then Circle's courses and filed spaces, then published listings; a title once) is kept, every item keeps its
// star key (the heading it had before a topic re-filed it), hidden entries stay out, and anything not on the website becomes a
// Library-only entry. Run: node scripts/ops-test/library-move.mjs
import { planMove, applyMove } from '../../lib/ops/librarymove.js';

let bad = 0; const t = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
const off = (id, title, o = {}) => ({ offering_id: id, title, status: 'published', programme: 'wisdom_school', depth: 'Deepen', kind: 'Course', card_label: '', ...o });
const offerings = [
  off('kali', 'The Many Faces of Kālī', { programme: 'seasonal' }),
  off('mantra', 'Mantra Foundations', { programme: 'on_demand', depth: 'Start here' }),
  off('ss-season', 'Sādhana School Fall', { status: 'draft', circle_course_id: '901' }),
  off('hidden-one', 'Old Workshop'),
  off('plain', 'Untouched Course', { programme: 'learning_pathways' }),
];
const items = [
  { department: 'Tantra', level: 'deepening', label: 'Learning pathway', title: 'Tantra Pathway', teachers: 'A. Teacher, B. Teacher', url: 'https://ss.example.org/c/tantra', access: 'wisdom', publish: '' },
  { department: 'Mantra', level: 'Foundations', label: 'Course', title: 'Mantra Foundations', teachers: '', url: 'https://ss.example.org/c/mantra', access: '', publish: '' },
  { department: 'Gone', level: '', label: '', title: 'Hidden Row', teachers: '', url: '', access: '', publish: 'FALSE' },
];
const topics = [
  { circle_space_id: '', title: 'Mantra Foundations', topic: 'Mantra & Sound', topic_2: 'Practice', format: 'Course', note: '', level: '', show: '' },
  { circle_space_id: '901', title: 'Sādhana School Fall', topic: 'Seasons', topic_2: '', format: 'Season', note: 'For this year’s cohort', level: 'Advanced', show: '' },
  { circle_space_id: '', title: 'The Many Faces of Kālī', topic: 'Goddess', topic_2: '', format: '', note: '', level: '', show: '' },
  { circle_space_id: '', title: 'Old Workshop', topic: 'Anything', topic_2: '', format: '', note: '', level: '', show: 'FALSE' },
];
const spaces = [
  { id: 901, name: 'Sādhana School Fall', space_type: 'basic', space_group_name: 'Programmes', slug: 'ss-fall' },
  { id: 902, name: 'Mantra Foundations', space_type: 'course', space_group_name: 'Courses', url: 'https://ss.example.org/c/mantra' },
  { id: 903, name: 'A Course Nobody Listed', space_type: 'course', space_group_name: 'Courses', url: 'https://ss.example.org/c/new' },
  { id: 904, name: 'Community Chat', space_type: 'basic', space_group_name: 'Community' },
];
const { actions, topics: order } = planMove({ items, topics, offerings, spaces });
const by = title => actions.find(a => a.title === title);

const tp = by('Tantra Pathway');
t('a staff row that is not a course becomes a Library-only entry', tp?.action === 'create' && tp.changes.library === 'only', JSON.stringify(tp));
t('…with its heading as topic and star key, level, badge, link, access and teachers', tp.changes.library_topic === 'Tantra' && tp.changes.library_key === 'Tantra' && tp.changes.library_level === 'Deepening'
  && tp.changes.library_label === 'Learning pathway' && tp.changes.library_url === 'https://ss.example.org/c/tantra' && tp.changes.library_access === 'wisdom' && tp.changes.teachers.length === 2, JSON.stringify(tp.changes));
const mf = by('Mantra Foundations');
t('a staff row matching a published listing sets its Library details (it stays on the website)', mf?.action === 'set' && mf.id === 'mantra' && mf.changes.library === '');
t('…the topics tab re-files it, and the star key stays the staff heading', mf.changes.library_topic === 'Mantra & Sound' && mf.changes.library_topic_2 === 'Practice' && mf.changes.library_key === 'Mantra', JSON.stringify(mf.changes));
t('a title shows once (the staff row wins over the Circle course)', actions.filter(a => a.title === 'Mantra Foundations').length === 1);
t('a hidden staff row moves nothing', !by('Hidden Row'));
const ss = by('Sādhana School Fall');
t('a space the topics tab files, matched to a draft from Circle, becomes Library only', ss?.action === 'library-only' && ss.id === 'ss-season' && ss.changes.library === 'only', JSON.stringify(ss));
t('…filed under its topic, keyed by its Circle group, with the topic’s badge, note and level', ss.changes.library_topic === 'Seasons' && ss.changes.library_key === 'Programmes' && ss.changes.library_label === 'Season'
  && ss.changes.library_note === 'For this year’s cohort' && ss.changes.library_level === 'Advanced' && ss.changes.circle_space_id === '901' && /c\/ss-fall$/.test(ss.changes.library_url), JSON.stringify(ss.changes));
const nc = by('A Course Nobody Listed');
t('a Circle course not in the Course Library becomes a new Library-only entry under its group', nc?.action === 'create' && nc.changes.library_topic === 'Courses' && nc.changes.library_key === 'Courses');
t('a space that is neither a course nor filed is left out', !by('Community Chat'));
const k = by('The Many Faces of Kālī');
t('a published listing nobody listed but the topics tab files gets that topic, keyed by its website programme', k?.action === 'set' && k.changes.library_topic === 'Goddess' && k.changes.library_key === 'Seasonal Sādhanas', JSON.stringify(k));
t('a topic entry with show = FALSE keeps a published listing out of the Library', by('Old Workshop')?.action === 'hide' && by('Old Workshop').changes.library === 'hide');
t('a published listing nobody filed is left as it is (its programme stays its heading)', !by('Untouched Course'));
t('topic order: the topics tab first, then the staff headings, then other headings', order.slice(0, 3).join('|') === 'Mantra & Sound|Seasons|Goddess' && order.includes('Tantra') && order.indexOf('Tantra') > 2 && !order.includes('Anything'), order.join('|'));
const lost = planMove({ items: [], topics: [{ circle_space_id: '999', title: 'Gone Space', topic: 'Somewhere', show: '' }], offerings: [], spaces: [] });
t('a topics row whose space and title match nothing is reported as unmatched', lost.unmatched.join('|') === 'Gone Space' && !lost.actions.length);
t('a matched topics row is not reported', !planMove({ items, topics, offerings, spaces }).unmatched.includes('Sādhana School Fall'));
t('new entries get ids that don’t clash', new Set(actions.map(a => a.id)).size === actions.length);

const made = applyMove(null, tp);
t('applying a new entry makes a published, Library-only entry with blank website fields', made.status === 'published' && made.library === 'only' && made.offering_id === tp.id && made.included.length === 0 && made.title === 'Tantra Pathway');
const hid = applyMove(offerings[3], by('Old Workshop'));
t('applying a hide keeps the listing published, set to website only', hid.status === 'published' && hid.library === 'hide');
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
