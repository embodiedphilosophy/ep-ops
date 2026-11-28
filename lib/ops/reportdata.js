// The Practice Report link (Ads PR 4): the ONLY file that talks to the quiz's database.
//
// What it is: a READ-ONLY login (ops_reader) on the Practice Report quiz's Neon database (REPORT_DATABASE_URL). Only ANONYMOUS TOTALS come out of here: how many people got each
// archetype, how many gave each answer, and how many arrived from each ad campaign (by the tags on the link). Nothing in this file selects, returns, logs or stores a name,
// an email or any row about one person; every function returns counts and nothing else. The address of the database is never printed or logged.
//
// WHAT IT READS: only the safe summary view public.report_stats (one row per finished quiz, answers and link tags, no names or emails). The quiz's raw table holds each person's
// name and email inside one stored document, so the login is closed to it and this file never names it. The SQL that creates the view is in docs/ops-handoff.md ("Practice Report:
// one-time setup"). Every column name this file uses is in REPORT_SCHEMA just below, and nowhere else. The contract (what each function returns) is in docs/ops-handoff.md, "Ads, PR 4".
// The visitor id is never selected (the events' copy is only ever counted, COUNT(DISTINCT sid)); the country is only ever a grouped count. The Quiz dashboard (quizPicture, at the end) reads the same view and the events.
//
// Test only, inert unless set: REPORT_TEST_DB=pglite runs the same queries on an in-process Postgres (PGlite) holding a small SYNTHETIC copy of the quiz's database (lib/ops/reportfixture.js:
// the raw table with made-up names and emails, the view, and a read-only login that can read only the view), so the tests can prove no personal value ever comes out. With it set,
// the real database is never used, whatever REPORT_DATABASE_URL says.
import { neon } from '@neondatabase/serverless';
import { MIN_QUIZ, addDays, bounds, mondayOf, periodText } from './insightsverify.js';
import { standOut } from './quizsay.js';

// The real names, from the safe view. Plain identifiers only (letters, digits, underscores); they are checked and quoted before they reach a query.
// kind: 'one' = a text column holding one answer; 'many' = a jsonb column holding either one answer (a string) or several (an array). Each person counts once per value they chose.
export const REPORT_SCHEMA = {
  table: 'report_stats',            // the view, in the public schema
  archetype: 'archetype',           // the result the person was given
  takenAt: 'created_at',            // when the quiz was finished (a timestamp)
  utmSource: 'utm_source',          // the tags on the link they arrived from (empty for people who did not come from an ad)
  utmMedium: 'utm_medium',
  utmCampaign: 'utm_campaign',
  utmContent: 'utm_content',        // an ad set or ad, if the links carry one
  // The quiz's own questions: the column that holds the answer each person gave, and the plain-English name of the question
  categories: {
    stage: { column: 'stage', kind: 'one', label: 'Where they are in practice' },
    draw: { column: 'draw', kind: 'many', label: 'What draws them' },
    edge: { column: 'edge', kind: 'many', label: 'Where they get stuck' },
    fam: { column: 'fam', kind: 'one', label: 'How well they know the tradition' },
    roles: { column: 'roles', kind: 'many', label: 'Their role' },
  },
  // The Quiz dashboard's further columns (never used by the older functions). `optional: false` ones are in the view Jake already made; `optional: true` ones exist only after the OPTIONAL
  // SQL in docs/ops-handoff.md ("Practice Report: one-time setup", part 3). The dashboard asks the database which columns exist and shows a question only when its column does.
  archetype2: 'archetype2', country: 'country', ref: 'ref',
  events: { table: 'events', at: 'at', sid: 'sid', name: 'name', device: 'device' },
  more: {
    heard: { column: 'heard_from', kind: 'one', label: 'Where they heard of the quiz', optional: false },
    p: { column: 'practices', kind: 'many', label: 'What they practise now', optional: true },
    time: { column: 'minutes', kind: 'one', label: 'How much time they can give each day', optional: true },
    when: { column: 'practice_when', kind: 'one', label: 'When practice fits best', optional: true },
    q: { column: 'sits', kind: 'one', label: 'What shows up when they sit', optional: true },
    streak: { column: 'streak', kind: 'one', label: 'Their longest run of daily practice', optional: true },
    rasa: { column: 'felt', kind: 'many', label: 'Which description sounds most like them', optional: true },
    create: { column: 'creative', kind: 'one', label: 'When they feel most creative or alive', optional: true },
    address: { column: 'sacred', kind: 'one', label: 'How they relate to the sacred', optional: true },
    write: { column: 'journal', kind: 'one', label: 'Whether they journal or write', optional: true },
    door: { column: 'door', kind: 'one', label: 'The doorway they were given', optional: true },
  },
};

// Plain-English names for the quiz's answer keys (from the quiz's own content). One place; a key not listed here is shown as it is, title-cased.
export const ANSWER_LABELS = {
  stage: { new: 'No practice yet', intermittent: 'Practices on and off', daily_short: 'Once a day, under 20 minutes', daily_long: 'Once a day, 20 minutes or more', twice_daily: 'Twice a day, 20 minutes or more', mature: 'Daily for years' },
  draw: { stillness: 'Stillness and clarity', devotion: 'Devotion and the sacred', meaning: 'Finding meaning in life', emotion: 'Working with emotions and suffering', study: 'Understanding the texts and the philosophy', energy: 'Energy and the body', creativity: 'Creativity and feeling alive' },
  edge: { boredom: 'Nothing seems to happen, so interest fades', doubt: 'Doubting it is working', skeptic: 'Not sure it is for them', restlessness: 'Body or mind will not settle', unsafe: 'Slowing down does not feel safe', seeking: 'Chasing the next technique', consistency: 'Starting strong, then life gets busy' },
  fam: { new: 'New to it', read: 'Has read a little', studied: 'Has studied it', teacher: 'Studied with a teacher or in a program' },
  roles: { yoga_teacher: 'Yoga teacher', meditation_teacher: 'Meditation teacher', therapist: 'Therapist or counselor', somatic: 'Bodyworker or healer', health: 'Healthcare professional', academic: 'Academic or educator', student: 'Student', creative: 'Artist or writer', coach: 'Coach or facilitator', clergy: 'Clergy or chaplain', seeker: 'Spiritual seeker', other: 'Something else' },
  heard: { social: 'Instagram or Facebook', podcast: 'The CHITHEADS podcast', tarka: 'Tarka Journal', friend: 'A friend or teacher', search: 'Search', member: 'Already part of EP', other: 'Somewhere else' },
  p: { dhyana: 'Meditation', pranayama: 'Breathwork', asana: 'Postural yoga (āsana)', mantra: 'Mantra or chanting', study: 'Study of ancient texts', puja: 'Ritual or pūjā', mauna: 'Silence', none: 'Nothing regular just yet' },
  time: { 10: '5 to 10 minutes', 20: '10 to 20 minutes', 40: '20 to 40 minutes', 60: '40 minutes or more' },
  when: { am: 'Morning', pm: 'Evening', both: 'Morning and evening', varies: 'It changes day to day' },
  q: { distracted: 'Distraction', restless: 'Restlessness or agitation', heavy: 'Heaviness or sadness', irritated: 'Irritation', neutral: 'A kind of flatness', calm: 'Calmness', focused: 'Focus', expansive: 'Expansiveness', none: 'They do not sit yet' },
  streak: { 0: 'Never', 7: 'About a week', 30: 'About a month', 90: 'Three months or more' },
  rasa: { shringara: 'Waiting for the experience they are looking for', hasya: 'Part of them thinks it is a little ridiculous', karuna: 'Quiet gives their sadness more room', raudra: 'Frustrated that they cannot do it right', vira: 'Would rather be moving or getting something done', bhayanaka: 'Letting go does not feel safe', bibhatsa: 'Does not like what they meet when sitting still', adbhuta: 'Expected it to feel profound; mostly it feels flat' },
  create: { making: 'Making something: writing, art, music', body: 'In nature or movement', relational: 'In deep conversation or teaching', silence: 'In silence, when ideas arrive', blocked: 'Rarely feels creative' },
  address: { Mother: 'A personal deity, or the Goddess', Śiva: 'Śiva, Śakti or the deities of this tradition', Self: 'Awareness, or the Self', Reality: 'Nature, life, reality itself', Divine: 'The Divine, without a particular form', Universe: 'The universe, or something larger', Beloved: 'Not sure, and curious', Life: 'Hard to connect to anything as sacred' },
  write: { daily: 'Most days', some: 'Sometimes', rare: 'Rarely', want: 'Never, but would like to', no: 'Never, and does not want to' },
  door: { anava: 'Body and breath', shakta: 'Feeling and contemplation', shambhava: 'Open awareness' },
  device: { mobile: 'Phone', desktop: 'Computer', tablet: 'Tablet' },
  archetype: { shringara: 'The Longing Seeker', hasya: 'The Playful Skeptic', karuna: 'The Heavy Heart', raudra: 'The Inner Fighter', vira: 'The Restless Mind', bhayanaka: 'The Guarded One', bibhatsa: 'The Resistant One', adbhuta: 'The Disenchanted Seeker' },
};
const titleCase = k => String(k).replace(/_/g, ' ').replace(/(^|\s)(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
export const answerLabel = (category, key) => ANSWER_LABELS[category]?.[key] || titleCase(key);
// Columns that hold personal details (or the whole stored document, which has them inside). Nothing in REPORT_SCHEMA may point at one of these, and the test asserts no query mentions them.
export const PERSONAL = /^name$|^data$|^firstname$|(^|_)(first|last|full|surname|username|email|mail|phone|ip|address|subscriber|contact|ssn|dob|birth)(_|$)/i;

const SETUP = 'The safe summary view (report_stats) must exist in the quiz’s database: run the SQL under “Practice Report: one-time setup” in docs/ops-handoff.md once.';
const NOT_CONNECTED = {
  connected: false,
  reason: 'The Practice Report isn’t connected yet.',
  todo: `To connect it: create a read-only login on the quiz’s database and add its address in Vercel as REPORT_DATABASE_URL (Production, marked Sensitive). Never paste it anywhere else. ${SETUP}`,
};
const url = () => (process.env.REPORT_DATABASE_URL || '').trim();
const testDb = () => process.env.REPORT_TEST_DB === 'pglite';
export const reportConfigured = () => testDb() || !!url();

// ---- Read only: one door, and only SELECT goes through it
let neonFn = null, test = null;
const queryLog = [];
export const reportQueryLog = () => queryLog.slice();   // the text of every query run while the test switch is set (never values)

const VERBS = /\b(insert|update|delete|drop|alter|create|truncate|grant|revoke|copy|call|do|merge|vacuum|set|commit|begin|lock|comment)\b/i;
export function assertReadOnly(text) {
  const t = String(text).trim();
  if (!/^select\s/i.test(t) || t.includes(';') || VERBS.test(t.replace(/'[^']*'/g, ''))) throw new Error('The Practice Report link only reads: that is not a plain SELECT.');
  return t;
}
async function run(text, params = []) {
  const t = assertReadOnly(text);
  if (testDb()) {
    queryLog.push(t);
    test ||= await syntheticQuiz();
    return (await test.query(t, params)).rows;
  }
  neonFn ||= neon(url());
  return timed(neonFn.query(t, params));
}
// A question the database does not answer in time is given up on, so a page never hangs (the message is in `fail`)
const timed = (p, ms = 15000) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error('The Practice Report timed out')), ms); })]).finally(() => clearTimeout(t)); };
// Test only: runs a plain SELECT on the synthetic quiz as its read-only login (to prove the raw table is closed to it). Refuses unless the test switch is set.
export async function reportTestSelect(text, params = []) {
  if (!testDb()) throw new Error('Test only.');
  test ||= await syntheticQuiz();
  return (await test.query(assertReadOnly(text), params)).rows;
}

// An identifier from REPORT_SCHEMA: letters, digits and underscores only, never a personal column, quoted
function id(name) {
  if (!/^[a-z_][a-z0-9_]*$/i.test(String(name))) throw new Error('The Practice Report mapping has a name that is not a plain column name.');
  if (PERSONAL.test(name)) throw new Error('The Practice Report mapping points at a personal column. Only anonymous answers may be used.');
  return `"${name}"`;
}
const S = () => REPORT_SCHEMA;
const view = () => `public.${id(S().table)}`;
const period = ({ since, until } = {}, params, col) => {
  const w = [];
  if (since) { params.push(since); w.push(`${col} >= $${params.length}`); }
  if (until) { params.push(until); w.push(`${col} < $${params.length}`); }
  return w;
};
// Say what went wrong in plain words (never the connection string); the missing view and a closed door are the two a person can fix
const fail = e => {
  const m = String(e?.message || e), detail = m.replace(/postgres(ql)?:\/\/\S+/gi, '').slice(0, 120);
  if (/relation .*does not exist/i.test(m)) return { connected: true, ok: false, error: 'The Practice Report’s safe summary view doesn’t exist in the quiz’s database yet.', todo: SETUP, detail };
  if (/column .*does not exist/i.test(m)) return { connected: true, ok: false, error: 'The Practice Report’s safe summary view is missing a field the quiz now stores.', todo: 'Re-create the view report_stats with the SQL under “Practice Report: one-time setup” in docs/ops-handoff.md.', detail };
  if (/timed out/i.test(m)) return { connected: true, ok: false, error: 'The Practice Report took too long to answer. Try again in a moment.', detail };
  if (/permission denied/i.test(m)) return { connected: true, ok: false, error: 'The Practice Report login isn’t allowed to read the safe summary view.', todo: 'Run the last lines of the one-time SQL (GRANT SELECT on report_stats to ops_reader), under “Practice Report: one-time setup” in docs/ops-handoff.md.', detail };
  return { connected: true, ok: false, error: 'The Practice Report couldn’t be read just now.', detail };
};

// What this link can say about itself, with no query: is it set up
export const reportStatus = () => (reportConfigured() ? { connected: true, source: 'The Practice Report (the quiz’s database), anonymous counts only' } : NOT_CONNECTED);

// → { connected, ok, total, archetypes: [{ key, archetype, count }] }   (biggest first; people with no result are not counted; archetype = the plain name, key = what the quiz stores)
export async function archetypeCounts(range = {}) {
  if (!reportConfigured()) return NOT_CONNECTED;
  try {
    const params = [], w = [`${id(S().archetype)} IS NOT NULL`, ...period(range, params, id(S().takenAt))];
    const rows = await run(`SELECT ${id(S().archetype)} AS archetype, COUNT(*)::int AS count FROM ${view()} WHERE ${w.join(' AND ')} GROUP BY ${id(S().archetype)} ORDER BY count DESC, archetype`, params);
    const archetypes = rows.map(r => ({ key: String(r.archetype), archetype: answerLabel('archetype', r.archetype), count: Number(r.count) }));
    return { connected: true, ok: true, total: archetypes.reduce((n, a) => n + a.count, 0), archetypes, range };
  } catch (e) { return fail(e); }
}

// → { connected, ok, categories: [{ key, label }] }   (what answer breakdowns exist: the quiz's five questions)
export const answerCategories = () => (reportConfigured() ? { connected: true, ok: true, categories: Object.entries(S().categories).map(([key, c]) => ({ key, label: c.label })) } : NOT_CONNECTED);

// → { connected, ok, category, label, multi, total, answers: [{ key, answer, count }] }   (one of the quiz's own questions)
// total = the people who answered. A question that lets people choose several (draw, edge, roles) counts each person once per value they chose, so its counts can add up to more than total.
export async function answerCounts(category, range = {}) {
  if (!reportConfigured()) return NOT_CONNECTED;
  const c = S().categories[category];
  if (!c) return { connected: true, ok: false, error: 'The quiz has no question called that.' };
  try {
    const col = id(c.column), params = [], multi = c.kind === 'many';
    const w = [`${col} IS NOT NULL`, ...period(range, params, id(S().takenAt))];
    let rows, total;
    if (!multi) {
      rows = await run(`SELECT ${col} AS answer, COUNT(*)::int AS count FROM ${view()} WHERE ${w.join(' AND ')} AND ${col} <> '' GROUP BY ${col} ORDER BY count DESC, answer`, params);
      total = rows.reduce((n, r) => n + Number(r.count), 0);
    } else {
      // One person, one value: a string counts as one value, an array as each of its values (a repeated value still counts once). rn only tells people apart; it is never returned.
      const each = `SELECT t.rn, e.v FROM (SELECT row_number() OVER () AS rn, ${col} AS j FROM ${view()} WHERE ${w.join(' AND ')}) t CROSS JOIN LATERAL jsonb_array_elements_text(CASE jsonb_typeof(t.j) WHEN 'array' THEN t.j WHEN 'string' THEN jsonb_build_array(t.j #>> '{}') ELSE '[]'::jsonb END) AS e(v) WHERE e.v <> '' GROUP BY t.rn, e.v`;
      rows = await run(`SELECT x.v AS answer, COUNT(*)::int AS count FROM (${each}) x GROUP BY x.v ORDER BY count DESC, answer`, params);
      total = Number((await run(`SELECT COUNT(DISTINCT x.rn)::int AS count FROM (${each}) x`, params))[0]?.count || 0);
    }
    const answers = rows.map(r => ({ key: String(r.answer), answer: answerLabel(category, r.answer), count: Number(r.count) }));
    return { connected: true, ok: true, category, label: c.label, multi, total, answers, range };
  } catch (e) { return fail(e); }
}

// People who arrived from an ad, by the tags on their link, with the archetype they got: how many of each. utm_source = meta by default.
// → { connected, ok, hasContent, rows: [{ campaign, content, archetype, count }] }   (campaign = the utm_campaign tag; content = utm_content or '')
export async function archetypesByAd(range = {}, { source = 'meta' } = {}) {
  if (!reportConfigured()) return NOT_CONNECTED;
  try {
    const params = [], content = S().utmContent ? id(S().utmContent) : null;
    const w = [`${id(S().archetype)} IS NOT NULL`, `${id(S().utmCampaign)} IS NOT NULL`, `${id(S().utmCampaign)} <> ''`, ...period(range, params, id(S().takenAt))];
    if (source) { params.push(source); w.push(`LOWER(${id(S().utmSource)}) = $${params.length}`); }
    const cols = [`${id(S().utmCampaign)} AS campaign`, content ? `COALESCE(${content}, '') AS content` : `'' AS content`, `${id(S().archetype)} AS archetype`];
    const rows = await run(`SELECT ${cols.join(', ')}, COUNT(*)::int AS count FROM ${view()} WHERE ${w.join(' AND ')} GROUP BY 1, 2, 3 ORDER BY count DESC`, params);
    return { connected: true, ok: true, hasContent: !!content, rows: rows.map(r => ({ campaign: String(r.campaign), content: String(r.content || ''), archetype: answerLabel('archetype', r.archetype), count: Number(r.count) })), range };
  } catch (e) { return fail(e); }
}

// ======================================================================================================================================================================
// THE QUIZ DASHBOARD (Ads › Quiz): one picture of who takes the quiz, as counts only. Every query below is a plain SELECT … GROUP BY on the safe view (or COUNT(DISTINCT visitor) on the events):
// nothing returns a row about one person. Two things are never shown: a cell of a two-way breakdown (rasa × answer, source × rasa, month × rasa, a rasa pair) with fewer than MIN_CELL
// people, and any name, email or free text (none is read). The columns that exist are asked of the database first, so a question shows up only when its column does.
// ======================================================================================================================================================================
export const MIN_CELL = 5;
const PERIOD_KEYS = ['30', '90', '365', 'all'];
const todayET = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
const BASE_COLUMNS = ['created_at', 'archetype', 'archetype2', 'stage', 'draw', 'edge', 'fam', 'roles', 'heard_from', 'country', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content'];
const FUNNEL = [['Quiz Started', 'Started the quiz'], ['Email Submitted', 'Gave their email for the report'], ['Report Viewed', 'Opened their report'], ['Pay Viewed', 'Looked at the offer'], ['Checkout Started', 'Went to checkout']];

// A little memory so a page reload does not ask the database all of this again: five minutes, per period. Only ever holds the finished counts.
const memory = new Map(), KEEP_MS = 5 * 60e3;
// At most six questions in flight at once
let busy = 0; const waiting = [];
const gated = fn => new Promise((res, no) => { const go = () => { busy++; fn().then(res, no).finally(() => { busy--; waiting.shift()?.(); }); }; busy < 6 ? go() : waiting.push(go); });
const ask = (text, params) => gated(() => run(text, params));

// The part of the view a question reads, over a period (and the one before it): the WHERE, and the SQL that says which of the two a row is in ('n' now, 'p' before)
function scope(win, params, col) {
  const lo = win.prevSince || win.since, where = [];
  if (lo) { params.push(lo); where.push(`${col} >= $${params.length}`); }
  params.push(win.until); where.push(`${col} < $${params.length}`);
  let per = `'n'`;
  if (win.prevSince) { params.push(win.since); per = `CASE WHEN ${col} >= $${params.length} THEN 'n' ELSE 'p' END`; }
  return { where: where.join(' AND '), per };
}
// How many people (rows of the view) in each value of one single-valued column → [{ v, per, n }]
async function tally(column, win) {
  const params = [], at = id(S().takenAt), sc = scope(win, params, at), c = id(column);
  const rows = await ask(`SELECT t.v AS v, t.per AS per, COUNT(*)::int AS n FROM (SELECT COALESCE(${c}, '') AS v, ${sc.per} AS per FROM ${view()} WHERE ${sc.where}) t GROUP BY t.v, t.per`, params);
  return rows.map(r => ({ v: String(r.v), per: r.per, n: Number(r.n) }));
}
// The same, split by the result (archetype) → [{ a, v, per, n }]; for a several-choice column a person counts once per value, and v = null rows say how many people answered at all
async function crossTally(column, kind, win) {
  const params = [], at = id(S().takenAt), sc = scope(win, params, at), c = id(column), a = id(S().archetype);
  if (kind === 'one') {
    const rows = await ask(`SELECT t.a AS a, t.v AS v, t.per AS per, COUNT(*)::int AS n FROM (SELECT COALESCE(${a}, '') AS a, COALESCE(${c}, '') AS v, ${sc.per} AS per FROM ${view()} WHERE ${sc.where}) t GROUP BY t.a, t.v, t.per`, params);
    return rows.map(r => ({ a: String(r.a), v: String(r.v), per: r.per, n: Number(r.n) }));
  }
  // rn only tells people apart inside this one query; it is never returned
  const each = `SELECT t.rn AS rn, t.a AS a, t.per AS per, e.v AS v FROM (SELECT row_number() OVER () AS rn, COALESCE(${a}, '') AS a, ${sc.per} AS per, ${c} AS j FROM ${view()} WHERE ${sc.where} AND ${c} IS NOT NULL) t CROSS JOIN LATERAL jsonb_array_elements_text(CASE jsonb_typeof(t.j) WHEN 'array' THEN t.j WHEN 'string' THEN jsonb_build_array(t.j #>> '{}') ELSE '[]'::jsonb END) AS e(v) WHERE e.v <> '' GROUP BY t.rn, t.a, t.per, e.v`;
  const rows = await ask(`SELECT x.a AS a, x.per AS per, x.v AS v, COUNT(*)::int AS n FROM (${each}) x GROUP BY x.a, x.per, x.v UNION ALL SELECT y.a AS a, y.per AS per, NULL::text AS v, COUNT(DISTINCT y.rn)::int AS n FROM (${each}) y GROUP BY y.a, y.per`, params);
  return rows.map(r => ({ a: String(r.a), v: r.v == null ? null : String(r.v), per: r.per, n: Number(r.n) }));
}
// The events table's own columns are plain names (its `name` is the event's name, such as "Quiz Started", never a person's)
const evcol = c => { if (!/^[a-z_][a-z0-9_]*$/i.test(String(c))) throw new Error('The Practice Report mapping has a name that is not a plain column name.'); return `"${c}"`; };
// Distinct visitors in the events (counted, never listed) → [{ v, per, n }]
async function eventTally(win, { by, names }) {
  const E = S().events, params = [], at = `e.${evcol(E.at)}`, sc = scope(win, params, at);
  const nm = names.map(x => { params.push(x); return `$${params.length}`; }).join(', ');
  const key = by === 'name' ? `e.${evcol(E.name)}` : `COALESCE(e.${evcol(by)}, '')`;
  const rows = await ask(`SELECT t.v AS v, t.per AS per, COUNT(DISTINCT t.s)::int AS n FROM (SELECT ${key} AS v, ${sc.per} AS per, e.${evcol(E.sid)} AS s FROM public.${evcol(E.table)} e WHERE ${sc.where} AND e.${evcol(E.name)} IN (${nm})) t GROUP BY t.v, t.per`, params);
  return rows.map(r => ({ v: String(r.v), per: r.per, n: Number(r.n) }));
}
const sum = (rows, per, test = () => true) => rows.filter(r => r.per === per && test(r)).reduce((n, r) => n + r.n, 0);
const split = (rows, key = r => r.v) => { const o = new Map(); for (const r of rows) { const k = key(r), x = o.get(k) || { now: 0, prev: 0 }; x[r.per === 'n' ? 'now' : 'prev'] += r.n; o.set(k, x); } return o; };
const byBiggest = (a, b) => b.now - a.now || String(a.key).localeCompare(String(b.key));   // biggest first; a tie goes by name, so the order never jumps about
async function quizColumns() {
  try {
    const rows = await ask(`SELECT column_name AS name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1`, [S().table]);
    const names = new Set(rows.map(r => String(r.name)));
    return names.size ? names : new Set(BASE_COLUMNS);
  } catch { return new Set(BASE_COLUMNS); }
}
// Which of the optional questions the view has, for the report-check page: { present: [label], missing: [label] }
export async function quizOptionalColumns() {
  if (!reportConfigured()) return NOT_CONNECTED;
  try {
    const have = await quizColumns(), opt = Object.values(S().more).filter(q => q.optional);
    return { connected: true, ok: true, present: opt.filter(q => have.has(q.column)).map(q => q.label), missing: opt.filter(q => !have.has(q.column)).map(q => q.label), hasRef: have.has(S().ref) };
  } catch (e) { return fail(e); }
}

const RASA_KEYS = Object.keys(ANSWER_LABELS.archetype);
const label = (cat, k) => k === '' ? 'Not recorded' : answerLabel(cat, k);

async function build(f) {
  const today = todayET(), n = f === 'all' ? 0 : Number(f);
  const cur = n ? { from: addDays(today, -(n - 1)), to: today } : null, before = n ? { from: addDays(cur.from, -n), to: addDays(cur.from, -1) } : null;
  const win = { since: cur ? bounds(cur)[0] : null, until: bounds({ from: today, to: today })[1], prevSince: before ? bounds(before)[0] : null };
  const out = { connected: true, ok: true, f, period: cur ? periodText(cur) : 'Everything so far', prevPeriod: before ? periodText(before) : '', prevLabel: f === '365' ? 'the year before' : before ? `the ${f} days before` : '', thisLabel: f === '365' ? 'the last year' : cur ? `the last ${f} days` : 'all time', hasPrev: !!before, today, problems: [], thresholds: { MIN_QUIZ, MIN_CELL } };
  const part = async (name, fn) => { try { return await fn(); } catch (e) { out.problems.push(name); if (/timed out/i.test(String(e?.message))) out.timedOut = true; return null; } };

  const have = await quizColumns();
  const asked = Object.entries({ ...S().categories, ...S().more }).filter(([, q]) => have.has(q.column)).map(([key, q]) => ({ key, ...q }));
  out.columns = { present: Object.values(S().more).filter(q => q.optional && have.has(q.column)).map(q => q.label), missing: Object.values(S().more).filter(q => q.optional && !have.has(q.column)).map(q => q.label) };

  // The result itself first: if this one fails, the whole page says so
  const results = await tally(S().archetype, win);
  const total = { now: sum(results, 'n'), prev: sum(results, 'p') };
  out.people = total; out.early = total.now < MIN_QUIZ;
  const rasaRows = split(results.filter(r => r.v !== ''));
  const order = [...rasaRows.entries()].map(([key, x]) => ({ key, ...x })).sort(byBiggest);
  out.rasas = order.map(r => ({ key: r.key, name: answerLabel('archetype', r.key), now: r.now, prev: r.prev }));
  const rasaOrder = out.rasas.filter(r => r.now > 0).map(r => r.key);

  // Each question: how many gave each answer (now and before), and how each result answered (now only, small cells hidden)
  const questionJobs = asked.map(q => part(q.label, async () => {
    const rows = await crossTally(q.column, q.kind, win);
    const answered = q.kind === 'one' ? { now: sum(rows, 'n', r => r.v !== ''), prev: sum(rows, 'p', r => r.v !== '') } : { now: sum(rows, 'n', r => r.v === null), prev: sum(rows, 'p', r => r.v === null) };
    const vals = rows.filter(r => r.v !== null && r.v !== '');
    const dist = [...split(vals).entries()].map(([key, x]) => ({ key, answer: answerLabel(q.key, key), ...x })).sort(byBiggest).slice(0, 14);
    const colKeys = dist.filter(a => a.now > 0).slice(0, 12).map(a => a.key);
    // how many of each result gave each answer (cellN) and how many of each result answered at all (baseN); the quiz's own several-choice questions count a person once per value
    const cellN = new Map(), baseN = new Map(), mine = rows.filter(r => r.per === 'n' && r.a !== '');
    for (const r of mine) {
      if (r.v === null) baseN.set(r.a, r.n);
      else if (r.v !== '') { cellN.set(r.a + '\u0000' + r.v, (cellN.get(r.a + '\u0000' + r.v) || 0) + r.n); if (q.kind === 'one') baseN.set(r.a, (baseN.get(r.a) || 0) + r.n); }
    }
    return { key: q.key, label: q.label, multi: q.kind === 'many', optional: !!q.optional, total: answered, answers: dist.map(a => ({ key: a.key, answer: a.answer, now: a.now, prev: a.prev })),
      cross: { cols: colKeys.map(c => ({ key: c, answer: answerLabel(q.key, c) })), rows: rasaOrder.filter(a => (baseN.get(a) || 0) > 0).map(a => ({ key: a, name: answerLabel('archetype', a), base: baseN.get(a) || 0, cells: colKeys.map(c => { const k = cellN.get(a + '\u0000' + c) || 0; return { key: c, count: k >= MIN_CELL ? k : null, pct: k >= MIN_CELL ? (k / baseN.get(a)) * 100 : null }; }) })) } };
  }));

  const secondJob = have.has(S().archetype2) ? part('The second result', async () => {
    const rows = await crossTally(S().archetype2, 'one', win);
    const vals = rows.filter(r => r.v !== '');
    const second = [...split(vals).entries()].map(([key, x]) => ({ key, name: answerLabel('archetype', key), ...x })).sort(byBiggest);
    const pairs = rows.filter(r => r.per === 'n' && r.v !== '' && r.a !== '').map(r => ({ first: r.a, second: r.v, n: r.n, k: r.a + '\u0000' + r.v }));
    const shown = pairs.filter(x => x.n >= MIN_CELL).sort((a, b) => b.n - a.n || a.k.localeCompare(b.k)).slice(0, 10).map(x => ({ first: x.first, firstName: answerLabel('archetype', x.first), second: x.second, secondName: answerLabel('archetype', x.second), count: x.n }));
    return { people: { now: sum(vals, 'n'), prev: sum(vals, 'p') }, second: second.map(x => ({ key: x.key, name: x.name, now: x.now, prev: x.prev })), pairs: shown, hiddenPairs: pairs.filter(x => x.n < MIN_CELL).length };
  }) : Promise.resolve(null);

  // Over time: the last 12 weeks (Monday to Sunday, New York days) and the last six months by result
  const weeksJob = part('Over time', async () => {
    const first = addDays(mondayOf(today), -77), params = [bounds({ from: first, to: first })[0], win.until], at = id(S().takenAt);
    const rows = await ask(`SELECT to_char(date_trunc('week', ${at} AT TIME ZONE 'America/New_York'), 'YYYY-MM-DD') AS wk, COUNT(*)::int AS n FROM ${view()} WHERE ${at} >= $1 AND ${at} < $2 GROUP BY 1`, params);
    const by = new Map(rows.map(r => [String(r.wk), Number(r.n)]));
    return Array.from({ length: 12 }, (_, i) => { const start = addDays(first, i * 7); return { start, count: by.get(start) || 0, current: i === 11 }; });
  });
  const monthsJob = part('Over time', async () => {
    const [y, m] = today.split('-').map(Number), starts = Array.from({ length: 6 }, (_, i) => { const d = new Date(Date.UTC(y, m - 1 - (5 - i), 1)); return d.toISOString().slice(0, 7); });
    const params = [bounds({ from: `${starts[0]}-01`, to: `${starts[0]}-01` })[0], win.until], at = id(S().takenAt), a = id(S().archetype);
    const rows = await ask(`SELECT to_char(date_trunc('month', ${at} AT TIME ZONE 'America/New_York'), 'YYYY-MM') AS mo, COALESCE(${a}, '') AS a, COUNT(*)::int AS n FROM ${view()} WHERE ${at} >= $1 AND ${at} < $2 GROUP BY 1, 2`, params);
    return starts.map(mo => { const mine = rows.filter(r => String(r.mo) === mo), tot = mine.reduce((k, r) => k + Number(r.n), 0);
      return { month: mo, total: tot, cells: RASA_KEYS.map(k => { const c = Number(mine.find(r => r.a === k)?.n || 0); return { key: k, name: answerLabel('archetype', k), count: c >= MIN_CELL ? c : null, pct: c >= MIN_CELL && tot ? (c / tot) * 100 : null }; }) }; });
  });

  // Where they come from: the link tags, the country and, from the events, the device
  const tagJob = (name, column, cat) => have.has(column) ? part(name, async () => {
    const rows = await tally(column, win), all = [...split(rows).entries()].map(([key, x]) => ({ key, label: key === '' ? (cat === 'country' ? 'Not recorded' : cat === 'ref' ? 'No referring site' : 'No tag (direct or unknown)') : cat === 'country' ? regionName(key) : key, ...x })).sort(byBiggest);
    const top = all.slice(0, 8), rest = all.slice(8);
    return { rows: top.map(r => ({ key: r.key, label: r.label, now: r.now, prev: r.prev })), other: rest.length ? { people: rest.reduce((k, r) => k + r.now, 0), kinds: rest.length } : null };
  }) : Promise.resolve(null);
  const sourceMixJob = part('Source and result', () => sourceMix(win));
  const deviceJob = part('Device', async () => {
    const rows = await eventTally(win, { by: S().events.device, names: ['Quiz Started'] });
    return [...split(rows).entries()].map(([key, x]) => ({ key, label: key === '' ? 'Not recorded' : answerLabel('device', key), ...x })).sort(byBiggest);
  });
  const funnelJob = part('Started and finished', async () => {
    const rows = await eventTally(win, { by: 'name', names: FUNNEL.map(x => x[0]) }), by = split(rows);
    return FUNNEL.map(([key, text]) => ({ key, label: text, now: by.get(key)?.now || 0, prev: by.get(key)?.prev || 0 }));
  });

  const [qs, second, weeks, months, source, medium, campaign, country, ref, mix, device, funnel] = await Promise.all([Promise.all(questionJobs), secondJob, weeksJob, monthsJob, tagJob('Where they came from', S().utmSource, 'utm'), tagJob('Where they came from', S().utmMedium, 'utm'), tagJob('Where they came from', S().utmCampaign, 'utm'), tagJob('Country', S().country, 'country'), tagJob('Where they came from', S().ref, 'ref'), sourceMixJob, deviceJob, funnelJob]);
  out.questions = qs.filter(Boolean);
  out.second = second; out.weeks = weeks; out.months = months; out.device = device; out.funnel = funnel;
  out.from = { source, medium, campaign, country, ref, mix };
  out.problems = [...new Set(out.problems)];
  const said = standOut(out); out.statements = said.list; out.statementsNote = said.note;
  return out;
}

// Source × result: the top five sources by people (the ones with no tag included), each with how its people split across the eight results; cells under MIN_CELL are hidden
async function sourceMix(win) {
  const params = [], at = id(S().takenAt), sc = scope(win, params, at), s = id(S().utmSource), a = id(S().archetype);
  const rows = (await ask(`SELECT t.s AS s, t.a AS a, COUNT(*)::int AS n FROM (SELECT COALESCE(${s}, '') AS s, COALESCE(${a}, '') AS a FROM ${view()} WHERE ${sc.where} AND ${sc.per} = 'n') t GROUP BY t.s, t.a`, params)).map(r => ({ s: String(r.s), a: String(r.a), n: Number(r.n) }));
  const tot = new Map(); for (const r of rows) tot.set(r.s, (tot.get(r.s) || 0) + r.n);
  const top = [...tot.entries()].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).slice(0, 5);
  return { cols: RASA_KEYS.map(k => ({ key: k, answer: answerLabel('archetype', k) })), rows: top.map(([key, base]) => ({ key, name: key === '' ? 'No tag (direct or unknown)' : key, base, cells: RASA_KEYS.map(k => { const c = rows.find(r => r.s === key && r.a === k)?.n || 0; return { key: k, count: c >= MIN_CELL ? c : null, pct: c >= MIN_CELL ? (c / base) * 100 : null }; }) })) };
}
const regionName = code => { try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(String(code).toUpperCase()) || code; } catch { return code; } };

// → the whole picture for one period: '30' | '90' | '365' | 'all' (anything else is read as '90'). Counts only. { connected:false, … } when the quiz isn't connected; { connected:true, ok:false, error } when it can't be read.
export async function quizPicture(f = '90') {
  if (!reportConfigured()) return NOT_CONNECTED;
  const key = PERIOD_KEYS.includes(String(f)) ? String(f) : '90', hit = memory.get(key);
  if (hit && Date.now() - hit.at < KEEP_MS) return { ...hit.value, cached: true };
  try {
    const value = await build(key);
    memory.set(key, { at: Date.now(), value });
    return { ...value, cached: false };
  } catch (e) { return fail(e); }
}

// ---- Test only: the synthetic copy of the quiz's database lives in its own file, so nothing about the quiz's raw table is in this one
async function syntheticQuiz() {
  const { buildSyntheticQuiz } = await import('./reportfixture.js');
  return buildSyntheticQuiz();
}
