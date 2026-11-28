// TEST ONLY (REPORT_TEST_DB=pglite): a synthetic copy of the Practice Report quiz's Neon database, in an in-process Postgres (PGlite), shaped exactly like production:
//   public.events   one row per thing a visitor did (no personal data)
//   public.reports  one row per finished quiz: id, created_at, email, and `data` jsonb holding the whole stored report, first name and email included
//   public.report_stats  the safe summary view over reports (the same SQL as docs/ops-handoff.md, "Practice Report: one-time setup")
//   ops_reader      a read-only login: SELECT on the view and on events only, nothing on reports
// Everything in it is made up (names and emails end in example.invalid) so a test can prove no personal value ever comes out. The connection is switched to ops_reader before it is handed
// back, so every query the app makes runs as that login and a query against the raw table is denied, as in production.

export const SAFE_VIEW_SQL = `CREATE OR REPLACE VIEW public.report_stats AS
SELECT created_at,
  data->>'archetype' AS archetype, data->>'archetype2' AS archetype2,
  data->'answers'->>'stage' AS stage,
  data->'answers'->'draw' AS draw,
  data->'answers'->'edge' AS edge,
  data->'answers'->>'fam' AS fam,
  data->'roles' AS roles,
  data->>'heardFrom' AS heard_from, data->>'sid' AS sid, data->>'country' AS country,
  data->'attr'->>'utm_source' AS utm_source, data->'attr'->>'utm_medium' AS utm_medium,
  data->'attr'->>'utm_campaign' AS utm_campaign, data->'attr'->>'utm_content' AS utm_content
FROM public.reports`;

// The OPTIONAL step (docs/ops-handoff.md, "Practice Report: one-time setup", part 3): the same view plus the quiz's other questions and the referring site. Only answers and link tags, never a name,
// an email or free text. CREATE OR REPLACE VIEW may only add columns at the end, so it can be run over the first one. The dashboard shows each extra question only when its column exists.
export const SAFE_VIEW_PLUS_SQL = `CREATE OR REPLACE VIEW public.report_stats AS
SELECT created_at,
  data->>'archetype' AS archetype, data->>'archetype2' AS archetype2,
  data->'answers'->>'stage' AS stage,
  data->'answers'->'draw' AS draw,
  data->'answers'->'edge' AS edge,
  data->'answers'->>'fam' AS fam,
  data->'roles' AS roles,
  data->>'heardFrom' AS heard_from, data->>'sid' AS sid, data->>'country' AS country,
  data->'attr'->>'utm_source' AS utm_source, data->'attr'->>'utm_medium' AS utm_medium,
  data->'attr'->>'utm_campaign' AS utm_campaign, data->'attr'->>'utm_content' AS utm_content,
  data->'answers'->'p' AS practices,
  data->'answers'->>'time' AS minutes,
  data->'answers'->>'when' AS practice_when,
  data->'answers'->>'q' AS sits,
  data->'answers'->>'streak' AS streak,
  data->'answers'->'rasa' AS felt,
  data->'answers'->>'create' AS creative,
  data->'answers'->>'address' AS sacred,
  data->'answers'->>'write' AS journal,
  data->>'door' AS door,
  data->'attr'->>'ref' AS ref
FROM public.reports`;

// ---- The richer synthetic population for the Quiz dashboard tests (REPORT_TEST_SET=rich | basic | tiny | empty). Everything is a plain formula of the person's number i, so the expected
// numbers can be worked out by hand (and are, in scripts/ops-test/quiz-expected.json, from an independent port of these formulas).
//   A: people 0-199, finished 1 to 85 days ago (the 90 days up to today)    B: people 200-269, 95 to 174 days ago (the 90 days before that)    C: people 270-299, 200 to 258 days ago
//   plus 100 + 40 visitors who started and never finished (A and B), so the funnel has something to show.
// rich = every column of the optional view; basic = the same people on the first view only (what Jake has today); tiny = the first 12 people of A and 5 who only started; empty = nobody.
const RASAS = ['shringara', 'hasya', 'karuna', 'raudra', 'vira', 'bhayanaka', 'bibhatsa', 'adbhuta'];
const W20 = ['vira', 'vira', 'vira', 'vira', 'vira', 'shringara', 'shringara', 'shringara', 'shringara', 'karuna', 'karuna', 'karuna', 'raudra', 'raudra', 'raudra', 'hasya', 'hasya', 'bhayanaka', 'bibhatsa', 'adbhuta'];
const W10 = ['shringara', 'shringara', 'shringara', 'vira', 'vira', 'karuna', 'karuna', 'raudra', 'hasya', 'adbhuta'];
const SEC = { vira: ['karuna', 'shringara'], shringara: ['vira', 'karuna'], karuna: ['shringara', 'raudra'], raudra: ['vira', 'karuna'], hasya: ['vira', 'adbhuta'], bhayanaka: ['karuna', 'raudra'], bibhatsa: ['raudra', 'bhayanaka'], adbhuta: ['hasya', 'vira'] };
const L = {
  stage: ['new', 'intermittent', 'daily_short', 'daily_long', 'twice_daily', 'mature'], draw: ['stillness', 'devotion', 'meaning', 'emotion', 'study', 'energy', 'creativity'],
  edge: ['boredom', 'doubt', 'skeptic', 'restlessness', 'unsafe', 'seeking', 'consistency'], fam: ['new', 'read', 'studied', 'teacher'],
  roles: ['yoga_teacher', 'meditation_teacher', 'therapist', 'somatic', 'health', 'academic', 'student', 'creative', 'coach', 'clergy', 'seeker', 'other'],
  heard: ['social', 'podcast', 'tarka', 'friend', 'search', 'member', 'other'], p: ['dhyana', 'pranayama', 'asana', 'mantra', 'study', 'puja', 'mauna', 'none'],
  time: ['10', '20', '40', '60'], when: ['am', 'pm', 'both', 'varies'], q: ['distracted', 'restless', 'heavy', 'irritated', 'neutral', 'calm', 'focused', 'expansive', 'none'],
  streak: ['0', '7', '30', '90'], create: ['making', 'body', 'relational', 'silence', 'blocked'], address: ['Mother', 'Śiva', 'Self', 'Reality', 'Divine', 'Universe', 'Beloved', 'Life'],
  write: ['daily', 'some', 'rare', 'want', 'no'], door: ['anava', 'shakta', 'shambhava'], country: ['US', 'US', 'US', 'US', 'US', 'GB', 'GB', 'CA', 'AU', 'DE'], device: ['mobile', 'mobile', 'desktop', 'tablet', 'mobile'],
};
function syntheticPerson(i) {
  const grp = i < 200 ? 'A' : i < 270 ? 'B' : 'C';
  const days = grp === 'A' ? 1 + (i % 85) : grp === 'B' ? 95 + ((i - 200) % 80) : 200 + (i - 270) * 2;
  const arch = grp === 'A' ? W20[i % 20] : grp === 'B' ? W10[(i - 200) % 10] : RASAS[(i - 270) % 8];
  const m = i % 4, attr = m === 0 ? { utm_source: 'meta', utm_medium: 'paid_social', utm_campaign: i % 8 === 0 ? 'kali-winter-2027' : 'practice-report-lead' } : m === 1 ? { utm_source: 'newsletter', utm_medium: 'email', utm_campaign: 'weekly' } : m === 2 ? { utm_source: 'instagram', utm_medium: 'social', utm_campaign: 'organic' } : {};
  if (i % 6 === 0) attr.ref = 'instagram.com'; else if (i % 6 === 1) attr.ref = 'google.com';
  const skipped = i % 10 === 9;
  const data = {
    firstName: `Synthetic Person ${i}`, email: `synthetic.person.${i}@example.invalid`, sid: `synthetic-sid-${i}`, door: L.door[i % 3],
    archetype: arch, archetype2: SEC[arch][i % 4 === 0 ? 1 : 0],
    answers: {
      stage: L.stage[i % 6], draw: i % 5 === 0 ? [L.draw[i % 7], L.draw[(i + 3) % 7]] : L.draw[i % 7], edge: arch === 'vira' && i % 3 !== 0 ? 'restlessness' : L.edge[i % 7], fam: L.fam[i % 4],
      p: i % 3 === 0 ? [L.p[i % 8], L.p[(i + 2) % 8]] : [L.p[i % 8]], time: L.time[(i % 13) % 4], when: L.when[(i % 11) % 4], q: L.q[i % 9], streak: L.streak[(i % 7) % 4],
      rasa: i % 4 === 0 ? [RASAS[i % 8], RASAS[(i + 3) % 8]] : [RASAS[i % 8]], create: L.create[(i % 11) % 5], address: L.address[(i % 13) % 8], write: L.write[(i % 9) % 5],
    },
    attr,
  };
  if (i % 25 !== 24) data.country = L.country[i % 10];
  if (!skipped) { data.roles = i % 3 === 0 ? [L.roles[i % 12], 'seeker'] : [L.roles[i % 12]]; data.heardFrom = L.heard[(i * 3) % 7]; }
  return { i, days, data, device: L.device[i % 5], viewed: i % 3 !== 0, pay: i % 9 === 0, checkout: i % 27 === 0 };
}
const syntheticGhost = k => ({ days: k < 100 ? 1 + (k % 85) : 95 + (k % 80), device: k < 100 ? ['desktop', 'mobile'][k % 2] : 'mobile' });
const stamp = (todayET, days, minutes = 0) => new Date(new Date(`${todayET}T17:00:00Z`).getTime() - days * 864e5 - minutes * 6e4).toISOString();

async function fillRich(db, set) {
  const todayET = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  const people = set === 'tiny' ? 12 : 300, ghosts = set === 'tiny' ? 5 : 140;
  for (let i = 0; i < people; i++) {
    const x = syntheticPerson(i), d = x.data, at = stamp(todayET, x.days);
    await db.query('INSERT INTO public.reports (id, created_at, email, data) VALUES ($1, $2, $3, $4)', [`r${i}`, at, d.email, JSON.stringify(d)]);
    const ev = (name, mins, step) => db.query('INSERT INTO public.events (at, sid, name, step, utm_source, country, device, ref) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)', [stamp(todayET, x.days, mins), d.sid, name, step || null, d.attr.utm_source || null, d.country || null, x.device, d.attr.ref || null]);
    await ev('Quiz Started', 20, 'intro'); await ev('Email Submitted', 1);
    if (x.viewed) await ev('Report Viewed', 0); if (x.pay) await ev('Pay Viewed', 0); if (x.checkout) await ev('Checkout Started', 0);
  }
  for (let k = 0; k < ghosts; k++) { const g = syntheticGhost(k), n = set === 'tiny' ? 1 + k : g.days; await db.query('INSERT INTO public.events (at, sid, name, step, device) VALUES ($1, $2, $3, $4, $5)', [stamp(todayET, n, 30), `ghost-sid-${k}`, 'Quiz Started', 'intro', g.device]); }
}

export async function buildSyntheticQuiz() {
  const pkg = '@electric-sql/pglite';   // a name held in a variable, so the build neither bundles nor traces it (as the Ads database door does)
  const { PGlite } = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ pkg);
  const db = new PGlite();
  await db.query(`CREATE TABLE public.events (id bigserial PRIMARY KEY, at timestamptz NOT NULL DEFAULT now(), sid text, name text, step text, props jsonb, utm_source text, utm_medium text, utm_campaign text, utm_content text, ref text, country text, device text)`);
  await db.query(`CREATE TABLE public.reports (id text PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now(), email text, data jsonb NOT NULL)`);
  const set = process.env.REPORT_TEST_SET || '';   // '' = the original small population below; rich | basic | tiny | empty = the Quiz dashboard's
  await db.query(set === 'rich' || set === 'tiny' ? SAFE_VIEW_PLUS_SQL : SAFE_VIEW_SQL);
  if (set) { if (set !== 'empty') await fillRich(db, set); await grants(db); return db; }

  // Same mix as before the real mapping: 60 people; three archetype names (30 / 15 / 15), every third from the Kali Winter 2027 ad, answers in threes. draw, edge and roles are a mix of one value and several.
  const T = ['The Contemplative', 'The Devotee', 'The Scholar', 'The Householder'], STAGE = ['new', 'intermittent', 'daily_long'], EDGE = ['boredom', 'doubt', 'skeptic'], FAM = ['new', 'read', 'studied'], DRAW = ['stillness', 'devotion', 'meaning'], ROLE = ['yoga_teacher', 'therapist', 'student'];
  const now = Date.now();
  for (let i = 0; i < 60; i++) {
    const ad = i % 3 === 0;   // every third person came from the Kali Winter 2027 ad campaign
    const draw = DRAW[(i + 1) % 3], edge = EDGE[i % 3 === 0 ? 0 : (i % 2) + 1];
    const data = {
      firstName: `Synthetic Person ${i}`, email: `synthetic.person.${i}@example.invalid`, sid: `synthetic-sid-${i}`, country: 'ZZ', heardFrom: ['social', 'podcast', 'friend'][i % 3],
      archetype: T[i % 2 === 0 ? 0 : i % 4], archetype2: T[(i + 1) % 4],
      answers: { stage: STAGE[i % 3], draw: i % 5 === 0 ? [draw, 'study'] : draw, edge: i % 7 === 0 ? [edge, 'consistency', edge] : edge, fam: FAM[i % 3], time: '20', streak: '7' },
      roles: i % 4 === 0 ? [ROLE[(i + 2) % 3], 'seeker'] : [ROLE[(i + 2) % 3]],
      attr: ad ? { utm_source: 'meta', utm_medium: 'paid_social', utm_campaign: 'kali-winter-2027', utm_content: '' } : { utm_source: 'newsletter', utm_medium: 'email', utm_campaign: 'weekly', utm_content: '' },
    };
    await db.query('INSERT INTO public.reports (id, created_at, email, data) VALUES ($1, $2, $3, $4)', [`r${i}`, new Date(now - (i % 40) * 86400e3).toISOString(), data.email, JSON.stringify(data)]);
    await db.query('INSERT INTO public.events (sid, name, step, utm_source) VALUES ($1, $2, $3, $4)', [data.sid, 'Quiz Started', 'intro', data.attr.utm_source]);
  }

  await grants(db);
  return db;
}

// The read-only login: the view and events, nothing on the raw table. Then every query runs as it.
async function grants(db) {
  await db.query(`CREATE ROLE ops_reader NOSUPERUSER NOINHERIT`);
  await db.query(`GRANT USAGE ON SCHEMA public TO ops_reader`);
  await db.query(`GRANT SELECT ON public.report_stats TO ops_reader`);
  await db.query(`GRANT SELECT ON public.events TO ops_reader`);
  await db.query(`REVOKE ALL ON public.reports FROM ops_reader`);
  await db.query(`SET ROLE ops_reader`);
}
