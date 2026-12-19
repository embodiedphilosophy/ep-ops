// No network: the Course Library's categories, kinds and topics of Dec 19 2026 (lib/ops/library.js). Old names read as the new ones,
// the re-sort suggestions (category, kind, topics from the old names, title and description), and cleanChanges keeping only today's
// names. Run: node scripts/ops-test/library-resort.mjs
import { PROGRAMMES, KINDS, TOPICS, inNewNames, suggestSorting, programmeKey, kindName, topicNames, programmeForTrack } from '../../lib/ops/library.js';
import { SITE_PROGRAMME } from '../../lib/ops/librarymove.js';

let bad = 0; const t = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
t('eight categories in Jake’s order', PROGRAMMES.map(p => p[1]).join('|') === 'Meditation Pass|Wisdom School|Sādhana School|Seasonal Sādhanas|Learning Pathways|Specialization|Special Events|On Demand Courses');
t('six kinds', KINDS.join('|') === 'Live Online|Workshop|Course|Thematic Sādhanas|Seasonal Deep Dives|Certificate Programs');
t('the ten new topics are all there', ['Buddhism', 'Western Philosophy', 'Divine Feminine', 'Somatic Approaches', 'Tantra', 'Yoga Philosophy', 'Meditation', 'Breathwork', 'Skills for Yoga Teachers', 'Sanskrit & Mantra'].every(x => TOPICS.includes(x)));
t('every category has a website name', PROGRAMMES.every(([k, l]) => SITE_PROGRAMME[k] === l));
t('old keys read as new', programmeKey('meditation_mondays') === 'meditation_pass' && programmeKey('seasonal') === 'seasonal' && programmeKey('nope') === '');
t('old kinds read as new', kindName('Live practice') === 'Live Online' && kindName('Certificate') === 'Certificate Programs' && kindName('Season') === 'Thematic Sādhanas' && kindName('Seasonal Sādhanas') === 'Seasonal Deep Dives' && kindName('workshop') === 'Workshop');
t('old topics fold together', JSON.stringify(topicNames(['Mantra', 'Sanskrit', 'Yoga philosophy'])) === JSON.stringify(['Sanskrit & Mantra', 'Yoga Philosophy']));
t('new tracks map to new keys', programmeForTrack('MM') === 'meditation_pass' && programmeForTrack('SEASON') === 'seasonal' && programmeForTrack('WS') === 'wisdom_school');
const n = inNewNames({ programme: 'meditation_mondays', kind: 'Live practice', topics: ['Meditation'] });
t('an old entry is flagged as legacy', n.legacy && n.programme === 'meditation_pass' && n.kind === 'Live Online');
t('a sorted entry is not', !inNewNames({ programme: 'wisdom_school', kind: 'Course', topics: ['Tantra'] }).legacy);

const s = o => suggestSorting({ offering_id: 'x', title: '', topics: [], ...o });
const cert = s({ title: 'Awakened Body Certificate', programme: 'learning_pathways', kind: 'Certificate' });
t('a certificate goes to Specialization, Certificate Programs', cert.programme === 'specialization' && cert.kind === 'Certificate Programs', JSON.stringify(cert));
t('…with Somatic Approaches from its words', cert.topics.includes('Somatic Approaches'));
const swan = s({ title: 'Summer Swan Song: a 21-Day Haṃsa Sādhana', programme: 'on_demand', kind: 'Course' });
t('the 21-day haṃsa sādhana too', swan.programme === 'seasonal' && swan.kind === 'Seasonal Deep Dives', JSON.stringify(swan));
const term = s({ title: 'The Heart of Recognition', card_label: 'Fall 2026', programme: 'sadhana_school', kind: 'Season' });
t('a Sādhana School term (old kind Season) is a Thematic Sādhana', term.kind === 'Thematic Sādhanas' && term.programme === 'sadhana_school', JSON.stringify(term));
const term24 = s({ title: 'Sādhana School Spring 2024: The Body of Sound', programme: 'on_demand', kind: 'Course' });
t('…and so is a past term named as one', term24.kind === 'Thematic Sādhanas', JSON.stringify(term24));
const chakra = s({ title: '30-Day Chakra Sādhanā', programme: 'on_demand', kind: 'Course' });
t('another multi-day sādhana stays a Course', chakra.kind === 'Course', JSON.stringify(chakra));
const kept = s({ title: 'Śiva Sūtras', programme: 'on_demand', kind: 'Thematic Sādhanas' });
t('a kind staff already chose is kept', kept.kind === 'Thematic Sādhanas', JSON.stringify(kept));
const devi = s({ title: 'Devī Gītā: Song of the Goddess', description: 'Nine nights of Navarātri sādhana with mantra.', programme: 'seasonal', kind: 'Course', topics: ['Mantra'] });
t('a Navarātri sādhana is in Seasonal Sādhanas as a Seasonal Deep Dive, Divine Feminine, Sanskrit & Mantra', devi.programme === 'seasonal' && devi.kind === 'Seasonal Deep Dives' && devi.topics.includes('Divine Feminine') && devi.topics.includes('Sanskrit & Mantra'), JSON.stringify(devi));
const mm = s({ title: 'Meditation Mondays', programme: 'meditation_mondays', kind: 'Live practice', topics: ['Meditation'] });
t('Meditation Mondays → Meditation Pass, Live Online', mm.programme === 'meditation_pass' && mm.kind === 'Live Online' && mm.changed);
const bud = s({ title: 'Buddhist Psychology', description: 'Abhidharma and the Tibetan bardo teachings', programme: 'on_demand', kind: 'Course' });
t('Buddhism found from the words', bud.topics.includes('Buddhism') && bud.programme === 'on_demand' && bud.kind === 'Course', JSON.stringify(bud));
const ytt = s({ title: 'The Yoga Teacher’s Toolkit', description: 'Sequencing and cueing workshops', programme: 'on_demand', kind: 'Course' });
t('teacher skills found; workshops kind', ytt.topics.includes('Skills for Yoga Teachers') && ytt.kind === 'Workshop', JSON.stringify(ytt));
const retreat = s({ title: 'Way of the Waves', description: 'A surf and yoga retreat in Costa Rica', programme: 'on_demand', kind: 'Immersion / retreat' });
t('a retreat goes to Special Events', retreat.programme === 'special_events', JSON.stringify(retreat));
const done = s({ title: 'Tantra I', programme: 'wisdom_school', kind: 'Course', topics: ['Tantra'] });
t('an entry already sorted shows no change', !done.changed, JSON.stringify(done));
t('topics come in the list’s order', JSON.stringify(devi.topics) === JSON.stringify(TOPICS.filter(x => devi.topics.includes(x))));

const { cleanChanges } = await import('../../lib/ops/libraryactions.js').catch(e => ({ e }));
if (cleanChanges) {
  const c = cleanChanges({ programme: 'seasonal', kind: 'Live practice', topics: ['Mantra', 'Buddhism'] });
  t('saving keeps only today’s names', c.programme === '' && c.kind === '' && JSON.stringify(c.topics) === '["Buddhism"]');
} else console.log('skip cleanChanges (needs the app’s path aliases)');
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
