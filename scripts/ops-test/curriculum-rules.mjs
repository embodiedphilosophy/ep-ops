// Program Design › Curriculum rows, the pure rules (lib/ops/curriculum.js, lib/ops/planfill.js): old lines shown one row per thing, Wisdom School's
// meditations left to the Meditation Pass, Learning Pathways with their modules, the checks on save, Genre and the summary. No network.
// node --import ./scripts/ce-test/register.mjs scripts/ops-test/curriculum-rules.mjs
import { curriculumOf, isOldCurriculum, curriculumChanges, genreOf, summaryOf, modulesOfCurriculum, kindsFor, isWisdom, linkEvents, isCourseName } from '../../lib/ops/curriculum.js';
import { planProposal } from '../../lib/ops/planfill.js';

const ok = (c, m, d = '') => { console.log(c ? 'PASS' : 'FAIL', m, c ? '' : d); if (!c) process.exitCode = 1; };
const themes = Array.from({ length: 12 }, (_, i) => ({ title: `Theme ${i + 1}`, question: `Question ${i + 1}?` }));

// The Wisdom School entry as it was saved before rows
const oldWS = { title: 'Wisdom School 2027: The Attention Project', themes,
  curriculum: [{ id: 'a', type: 'lecture', count: 12, modules: 0, note: 'One a month' }, { id: 'b', type: 'meditation', count: 52, modules: 0, note: 'Meditation Mondays' }] };
ok(isOldCurriculum(oldWS), 'old lines are recognised');
const rows = curriculumOf(oldWS);
ok(rows.length === 12 && rows.every(r => r.type === 'lecture'), 'Wisdom School: 12 lecture rows, the 52 meditations left to the Meditation Pass', JSON.stringify(rows.map(r => r.type)));
ok(rows[0].title === 'Theme 1' && rows[0].description === 'Question 1?' && rows[11].title === 'Theme 12', 'each lecture is titled with its theme and question');
ok(new Set(rows.map(r => r.id)).size === 12, 'every row has its own id');
ok(!isOldCurriculum({ curriculum: rows }), 'rows are not mistaken for old lines');

// Elsewhere meditations stay, one row each; a course line becomes one row per course with its modules
const other = curriculumOf({ title: 'Meditation Pass', curriculum: [{ type: 'meditation', count: 3, modules: 0, note: 'Mondays' }, { type: 'course', count: 2, modules: 4, note: '' }] });
ok(other.filter(r => r.type === 'meditation').length === 3, 'outside Wisdom School the meditations stay, one row each');
ok(other.filter(r => r.type === 'course').length === 2 && other.find(r => r.type === 'course').modules.length === 4, 'a course line becomes one row per course with its 4 modules');

// Names: Learning Pathways in Wisdom School, Courses elsewhere; no Meditations kind in Wisdom School
ok(isWisdom('Wisdom School 2027: The Attention Project') && !isWisdom('Sādhana School'), 'Wisdom School is recognised by its title');
ok(kindsFor(true)[0][1] === 'Learning Pathways' && !kindsFor(true).some(k => k[0] === 'meditation'), 'Wisdom School offers Learning Pathways and no Meditations');
ok(kindsFor(false)[0][1] === 'Courses' && kindsFor(false).some(k => k[0] === 'meditation'), 'other programs offer Courses and Meditations');

// Saving
const path = { id: 'p', type: 'course', title: 'Dhāraṇā', description: 'Four weeks', modules: [{ id: 'm1', title: 'One' }, { id: 'm2', title: '' }, { id: 'm3', title: '' }, { id: 'm4', title: '' }] };
const k = curriculumChanges([...rows, path]);
ok(!k.error && k.curriculum.length === 13 && k.curriculum[12].modules.length === 4, 'rows and a learning pathway with 4 modules save', k.error);
ok(curriculumChanges([{ ...path, modules: [] }]).error, 'a learning pathway needs at least one module');
ok(curriculumChanges([{ type: 'retreat', label: '', title: 'x' }]).error, 'a new kind needs a name');
ok(curriculumChanges([{ type: 'Retreat', label: 'Retreat', title: 'Costa Rica' }]).made[0][0] === 'retreat', 'a new kind is made from its name');
ok(curriculumChanges([{ type: 'lecture', title: 'L', modules: [{ title: 'x' }] }]).curriculum[0].modules.length === 0, 'only courses keep modules');
ok(curriculumChanges(Array.from({ length: 121 }, () => ({ type: 'lecture' }))).error, 'no more than 120 rows');

// Genre, modules and the summary
ok(genreOf(rows) === 'lecture' && genreOf([path]) === 'course' && genreOf([...rows, path]) === 'curriculum', 'Genre follows the shape');
ok(modulesOfCurriculum([path]) === 4 && modulesOfCurriculum(rows) === null, 'one course gives its number of modules');
ok(summaryOf([...rows, path], [], true) === '12 lectures · 1 learning pathway of 4 modules', 'summary in Wisdom School words', summaryOf([...rows, path], [], true));
ok(summaryOf([path, path], [], false) === '2 courses of 4 modules each', 'summary elsewhere', summaryOf([path, path]));

// Fill in from the faculty plan: one row per lecture, titled from the themes; no meditations
const plan = { name: 'The Attention Project 2027', id: 'x', themes: themes.map(t => `${t.title} | ${t.question}`).join('\n'), theme_text: 'Attention.' };
const pr = planProposal(plan, { lectures: [], mondays: Array(52).fill({}) }, { curriculum: [], themes: [], summary: '' });
ok(pr.add.length === 12 && pr.add.every(c => c.type === 'lecture') && pr.add[0].title === 'Theme 1' && pr.add[0].description === 'Question 1?', 'the plan adds 12 lecture rows titled with the themes', JSON.stringify(pr.add[0]));
ok(!pr.add.some(c => c.type === 'meditation') && !pr.lines.join(' ').match(/meditation/i), 'the plan adds no meditations');
ok(planProposal(plan, {}, { curriculum: rows, themes, summary: 'x' }).empty, 'nothing to add once the lectures are there');

// Rows and events (17 Dec 2026): a row takes the event of its title; an event no row holds becomes a row; rows keep their event
const evs = [{ sid: 'E053', title: 'Theme 1', kindId: 'c-monthly-lecture' }, { sid: 'E900', title: 'Astrology', kindId: 'c-learning-pathway' }, { sid: 'E901', title: 'Weekend', kindId: 'other' }];
const lk = linkEvents(rows, evs, true);
ok(lk.changed && lk.rows.find(r => r.title === 'Theme 1').sid === 'E053', 'a lecture row takes the event with its title');
ok(lk.rows.find(r => r.sid === 'E900')?.type === 'course' && lk.rows.find(r => r.sid === 'E900').modules.length === 4, 'an unheld pathway event becomes a learning pathway row');
ok(lk.rows.find(r => r.sid === 'E901')?.type === 'workshop' && lk.rows.length === 14, 'any other event becomes a workshop row');
ok(!linkEvents(lk.rows, evs, true).changed, 'a second look changes nothing');
ok(curriculumChanges([{ type: 'lecture', title: 'x', sid: 'e053' }]).curriculum[0].sid === 'E053', 'a row keeps its event');
ok(curriculumChanges([{ type: 'lecture', title: 'x', sid: 'nope' }]).error, 'a row can’t point at something that isn’t an event');
// "Learning Pathway" made as a new kind is the course
ok(isCourseName('Learning Pathway') && isCourseName('courses') && !isCourseName('Retreat'), 'course-like names are recognised');
const made = curriculumOf({ title: 'Wisdom School 2027', curriculum: [{ id: 'x', type: 'learning-pathway', label: 'Learning Pathway', title: 'Astrology', description: '', modules: [] }] });
ok(made[0].type === 'course' && made[0].modules.length === 4 && made[0].title === 'Astrology', 'a saved “Learning Pathway” kind row is the real one, with 4 modules');
ok(curriculumChanges([{ type: 'learning-pathway', label: 'Learning Pathway', title: 'A', modules: [{ title: '' }] }]).curriculum[0].type === 'course', 'and saves as the course');
