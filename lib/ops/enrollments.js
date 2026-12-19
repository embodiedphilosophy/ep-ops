// Programming › Enrollments (Dec 2026): who is enrolled in each membership and in each program that is launching, live from Kit.
//
// Where the numbers come from: every way in ends with a Kit tag, the moment it happens.
//   • Circle paywalls (Meditation Pass, Wisdom School, Plus, Sādhana School seasons and year) → Circle workflow → /api/ops/circle-hook
//     (lib/ops/circlehooks.js, lib/ops/ssaccess.js) → the member's Kit tag. A cancellation takes the tag off (and adds a "Cancelled:" one).
//   • The website's own Stripe checkout (Meditation Resolution 2027) → ep-website lib/purchases/stripecourse.js → "MedRes 2027: Registered".
//   • Older SamCart / Uscreen members → lib/membership.js → the same tags.
// So Kit's tags are the one place every enrollment lands, and this page counts them. READ ONLY: nothing is written to Kit or anywhere else.
// Names never leave this file except a first name and the day, for the "Just enrolled" list staff see.
//
// To add a program that is launching: add it to PROGRAMS below (its Kit tag ids, in Kit › Subscribers › Tags, the number in the tag's address).
// The first program in the list is shown first.
import { kitConfigured, tagSubscribersAll } from '../kit';
import { loadCalendar } from '../calendar';

export const TAGS = {
  pass: 24287364,        // Member: Meditation Pass
  wisdom: 24287365,      // Member: Wisdom School
  plus: 24372169,        // Member: Wisdom School Plus
  wsTrial: 25387618,     // Trial: Wisdom School 7-day
  ssYear: 24360186,      // SS 26-27 · Year-long
  ssFall: 24360187, ssWinter: 24360188, ssSpring: 24360189, ssSummer: 24360190,
  su: 24360191,          // SLBT · Mentorship (Sahṛdaya Upāya)
  yoga: 24363464,        // Member: Yoga Pass (from the old platform)
  medres: 26240079,      // MedRes 2027: Registered
  leftPass: 24373514, leftWisdom: 24373515, leftPlus: 24373516, leftSsYear: 24364852, leftSsTerm: 24364853, leftSu: 24364854,
};

// Membership levels, cheapest first. tags: anyone with any of them; minus: not counted here when they have one of these (they're on the higher level).
export const MEMBERSHIPS = [
  { key: 'pass', name: 'Meditation Pass', sub: 'Meditation Mondays · $9.99/mo or $99/yr', tags: [TAGS.pass], minus: [TAGS.wisdom, TAGS.plus], left: [TAGS.leftPass] },
  { key: 'wisdom', name: 'Wisdom School', sub: 'The year’s project and Meditation Mondays · $27/mo or $297/yr', tags: [TAGS.wisdom], minus: [TAGS.plus], left: [TAGS.leftWisdom], trial: TAGS.wsTrial },
  { key: 'plus', name: 'Wisdom School Plus', sub: 'Everything, plus every learning pathway · $49/mo or $497/yr', tags: [TAGS.plus], left: [TAGS.leftPlus] },
  { key: 'ss-term', name: 'Sādhana School · one season', sub: 'Students who bought a single season', tags: [TAGS.ssFall, TAGS.ssWinter, TAGS.ssSpring, TAGS.ssSummer], minus: [TAGS.ssYear, TAGS.su], left: [TAGS.leftSsTerm] },
  { key: 'ss-year', name: 'Sādhana School · year-long', sub: 'All four seasons of 2026–27 · $1,797', tags: [TAGS.ssYear], minus: [TAGS.su], left: [TAGS.leftSsYear] },
  { key: 'su', name: 'Sahṛdaya Upāya', sub: 'The mentorship: the whole year plus the mentee cohort', tags: [TAGS.su], left: [TAGS.leftSu] },
  { key: 'yoga', name: 'Yoga Pass', sub: 'Carried over from the old platform', tags: [TAGS.yoga], quiet: true },
];

// Programs in launch, in the order Jake wants them (Dec 19 2026). short: the name on This Week's live counter (today/LaunchCount.js). parts: each line of the breakdown (who is in the room, and how they got there).
// match: finds the first session on the calendar for the start date (tested against "TRACK title internal title program"); starts: the date to use if the calendar can't be read.
export const PROGRAMS = [
  { key: 'medres', short: 'Med. Resolution', name: 'Meditation Resolution 2027', sub: 'New Year Symposium on saṃyama · pay what you can',
    parts: [{ label: 'Registered', tags: [TAGS.medres] }], match: /meditation resolution/i, starts: '2027-01-01', page: '/lp/meditation-resolution' },
  { key: 'wisdom', short: 'Wisdom School', name: 'Wisdom School: The Pilgrimage Project', sub: 'Every Wisdom School and Plus member is enrolled',
    parts: [{ label: 'Wisdom School', tags: [TAGS.wisdom], minus: [TAGS.plus] }, { label: 'Wisdom School Plus', tags: [TAGS.plus] }], match: /^WSML /, starts: '2027-01-12', page: '/wisdom-school' },
  { key: 'kali', short: 'SS Winter · Kālī', name: 'Sādhana School Winter 2027: The Many Faces of Kālī', sub: 'Winter-season buyers, plus every year-long student and mentee',
    parts: [{ label: 'Winter season', tags: [TAGS.ssWinter], minus: [TAGS.ssYear, TAGS.su] }, { label: 'Year-long students', tags: [TAGS.ssYear], minus: [TAGS.su] }, { label: 'Sahṛdaya Upāya mentees', tags: [TAGS.su] }],
    match: /k[aā]l[iī]/i, starts: '2027-01-20', page: '/sadhana-school' },
];

const DAY = 86400000, SPARK_DAYS = 30, CACHE_MS = 60 * 1000;
const etDay = t => new Date(t).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });

// Pure: a group of people from tag lists. lists: { tagId: [{ id, first_name, tagged_at }] }. A person counts once, from the
// earliest of their tags in `tags`; anyone who also has a `minus` tag is left out. → Map(id → { first, at })
export function peopleIn(lists, tags, minus = []) {
  const out = new Map(), skip = new Set(minus.flatMap(t => (lists[t] || []).map(s => String(s.id))));
  for (const t of tags) for (const s of lists[t] || []) {
    const id = String(s.id); if (skip.has(id)) continue;
    const at = Date.parse(s.tagged_at || s.created_at || '') || 0, had = out.get(id);
    if (!had || (at && at < had.at)) out.set(id, { first: String(s.first_name || '').trim(), at });
  }
  return out;
}

// Pure: the numbers for one group. now in ms. → { count, today, week, month, spark: [n per day, oldest first], latest }
export function summarize(people, now) {
  const today = etDay(now), list = [...people.values()];
  const spark = Array.from({ length: SPARK_DAYS }, (_, i) => etDay(now - (SPARK_DAYS - 1 - i) * DAY)), idx = new Map(spark.map((d, i) => [d, i])), counts = spark.map(() => 0);
  let week = 0, month = 0, day = 0;
  for (const p of list) {
    if (!p.at) continue;
    const d = etDay(p.at);
    if (d === today) day++;
    if (now - p.at < 7 * DAY) week++;
    if (now - p.at < 30 * DAY) month++;
    if (idx.has(d)) counts[idx.get(d)]++;
  }
  const latest = Math.max(0, ...list.map(p => p.at || 0));
  return { count: list.length, today: day, week, month, spark: counts, latest: latest ? new Date(latest).toISOString() : '' };
}

// The calendar's first session of a program from today on (YYYY-MM-DD), or ''.
export function startFrom(events, match, todayYmd) {
  const hit = events.filter(e => e.date && e.date >= todayYmd && match.test(`${e.track || ''} ${e.title || ''} ${e.internal_title || ''} ${e.program_name || ''} ${e.program || ''}`)).sort((a, b) => a.date.localeCompare(b.date))[0];
  return hit?.date || '';
}

let memo = null, inflight = null;
// → { configured, ok, note, as_of, memberships: [...], programs: [...], recent: [{ first, what, at }] }
export async function enrollmentsView({ fresh = false, now = Date.now() } = {}) {
  if (!kitConfigured()) return { configured: false, ok: false, note: 'Kit isn’t connected to Ops (KIT_API_KEY), so enrollments can’t be counted.', memberships: [], programs: [], recent: [] };
  if (!fresh && memo && now - memo.at < CACHE_MS) return memo.view;
  if (inflight) return inflight;
  inflight = build(now).then(view => { if (view.ok) memo = { at: Date.now(), view }; return view; }).finally(() => { inflight = null; });
  return inflight;
}

async function build(now) {
  const ids = [...new Set([...MEMBERSHIPS.flatMap(m => [...m.tags, ...(m.minus || []), ...(m.left || []), ...(m.trial ? [m.trial] : [])]),
    ...PROGRAMS.flatMap(p => p.parts.flatMap(x => [...x.tags, ...(x.minus || [])]))])];
  const lists = {}, missing = [];
  // a few at a time, so Kit's rate limit (120 a minute) is never near
  for (let i = 0; i < ids.length; i += 4) {
    await Promise.all(ids.slice(i, i + 4).map(async id => {
      try { lists[id] = await tagSubscribersAll(id); }
      catch (e) { missing.push(id); console.error('Enrollments: Kit tag not read', id, e?.status || 'error'); }
    }));
  }
  if (missing.length === ids.length) return { configured: true, ok: false, note: 'Kit didn’t answer just now, so nothing could be counted. Try again in a minute.', memberships: [], programs: [], recent: [] };
  const left = tags => tags.reduce((n, t) => n + (lists[t]?.length || 0), 0);
  const recentPeople = [];

  const memberships = MEMBERSHIPS.map(m => {
    const people = peopleIn(lists, m.tags, m.minus || []);
    if (!m.quiet) for (const p of people.values()) if (p.at && now - p.at < 14 * DAY) recentPeople.push({ first: p.first, what: m.name, at: p.at });
    return { key: m.key, name: m.name, sub: m.sub, quiet: !!m.quiet, ...summarize(people, now),
      left: m.left ? left(m.left) : null, trial: m.trial ? (lists[m.trial]?.length ?? null) : null };
  });

  // Everyone on at least one paid level (each person once), for the line above the table
  const total = summarize(peopleIn(lists, [...new Set(MEMBERSHIPS.filter(m => !m.quiet).flatMap(m => m.tags))]), now);

  let events = [];
  try { events = await loadCalendar(); } catch { /* start dates fall back to the ones written above */ }
  const todayYmd = etDay(now);
  const programs = PROGRAMS.map(p => {
    const all = peopleIn(lists, [...new Set(p.parts.flatMap(x => x.tags))]);
    const parts = p.parts.map(x => { const ppl = peopleIn(lists, x.tags, x.minus || []); return { label: x.label, ...summarize(ppl, now) }; });
    if (p.key === 'medres') for (const q of all.values()) if (q.at && now - q.at < 14 * DAY) recentPeople.push({ first: q.first, what: p.name, at: q.at });
    if (p.key === 'kali') for (const q of peopleIn(lists, [TAGS.ssWinter], [TAGS.ssYear, TAGS.su]).values()) if (q.at && now - q.at < 14 * DAY) recentPeople.push({ first: q.first, what: 'Sādhana School · Winter', at: q.at });
    const starts = startFrom(events, p.match, todayYmd) || p.starts;
    const days = Math.round((Date.parse(`${starts}T12:00:00Z`) - Date.parse(`${todayYmd}T12:00:00Z`)) / DAY);
    return { key: p.key, name: p.name, short: p.short || p.name, sub: p.sub, page: p.page, starts, days_to_start: days, ...summarize(all, now), parts };
  });

  // newest first; a person on two lists (a Plus member is also in Wisdom School) shows once per thing they joined, which is what happened
  const recent = recentPeople.sort((a, b) => b.at - a.at).slice(0, 8).map(r => ({ first: r.first || 'Someone', what: r.what, at: new Date(r.at).toISOString() }));
  return { configured: true, ok: true, note: missing.length ? `Kit didn’t answer for ${missing.length} of ${ids.length} tags, so some numbers may be low. They fill in on the next refresh.` : '',
    as_of: new Date(now).toISOString(), total, memberships, programs, recent };
}
