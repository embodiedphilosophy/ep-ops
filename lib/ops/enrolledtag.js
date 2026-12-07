// A program's Kit tag for enrolled students ("Enrolled Tag"), worked out from the program instead of typed in.
// It has to be the tag buyers actually get, or the Enrolled count and the "Kit tag" check mean nothing:
//   • Sādhana School seasons (track SS): the season tags the website's access engine gives buyers
//     (ep-website lib/membership.js): "SS 26-27 · Fall", plus "SS 26-27 · Year-long" (year-long students are in every season).
//   • Everything else sold through a Circle paywall: the website tags every buyer "Purchased: <paywall name>"
//     (ep-website lib/kittags/purchases.js). We use the paywall whose name matches the program, else the program's name.
// The tag is made in Kit if it isn't there, so the check is green from the start and the launch can email it.
import { kitConfigured, listTags, createTag, forgetKitSignals } from '../kit';
import { forgetKit } from './emailkit';
import { readCircle } from './circlecatalog';
import { circleConfigured } from '../circle';
import { readRows, updateRows } from './store';

// Tracks that need a Kit tag (the same list as the "Kit tag" check in checks.js, launches aside: they make their own)
export const AUTO_TAG_TRACKS = ['EVENT', 'SS', 'SSWW'];
const plain = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// The Sādhana School year runs September to August ("26-27"). The season comes from the program's name when it
// says one ("Fall 2026", "Winter 2027"), else from the month of its first session (a Fall season runs into December,
// so the name wins when there is one).
export function ssSeason(date, text = '') {
  const yy = n => String(n % 100).padStart(2, '0');
  const m = String(text).match(/\b(fall|autumn|winter|spring|summer)\b(?:\s*(\d{4}))?/i);
  const [y, mo] = String(date).split('-').map(Number);
  let season, startYear;
  if (m) {
    season = { fall: 'Fall', autumn: 'Fall', winter: 'Winter', spring: 'Spring', summer: 'Summer' }[m[1].toLowerCase()];
    const named = Number(m[2]) || null;
    // "Fall 2026" starts the 26-27 year; "Winter/Spring/Summer 2027" end it
    startYear = named ? (season === 'Fall' ? named : named - 1) : (y ? (mo >= 9 ? y : y - 1) : null);
  } else {
    if (!y || !mo) return null;
    startYear = mo >= 9 ? y : y - 1;
    season = mo >= 9 && mo <= 11 ? 'Fall' : mo === 12 || mo <= 2 ? 'Winter' : mo <= 5 ? 'Spring' : 'Summer';
  }
  if (!startYear) return null;
  const year = `${yy(startYear)}-${yy(startYear + 1)}`;
  return [`SS ${year} · ${season}`, `SS ${year} · Year-long`];
}
// Sahṛdaya Upāya (SLBT) mentees aren't buyers: they carry the mentorship tag (ep-website lib/membership.js)
const MENTEES = /practicum|sahṛdaya|sahrdaya|slbt|mentee|mentorship/i;
export const MENTORSHIP_TAG = 'SLBT · Mentorship';

// The same rule the website uses for Circle buyers
const purchased = product => `Purchased: ${String(product).replace(/\s*\(combined:[^)]*\)\s*$/i, '').trim()}`;

// A Circle paywall whose name is the program's name (or contains it, or the other way round)
function paywallNamed(name, paywalls) {
  const n = plain(name);
  if (!n) return null;
  return paywalls.find(p => plain(p.title) === n) || paywalls.find(p => { const t = plain(p.title); return t && (t.includes(n) || n.includes(t)); }) || null;
}

// → { tags: ['…'], why: 'plain words for staff' } or null when the track needs none.
// circle: optional { paywalls } already read (the daily job reads Circle once for every program).
export async function tagFor({ name, track, date, hint = '' }, { circle = null } = {}) {
  const T = String(track || '').toUpperCase();
  if (!AUTO_TAG_TRACKS.includes(T)) return null;
  if (MENTEES.test(`${name} ${hint}`)) return { tags: [MENTORSHIP_TAG], why: 'the tag Sahṛdaya Upāya mentees carry' };
  if (T === 'SS') { const t = ssSeason(date, `${name} ${hint}`); return t && { tags: t, why: 'the Sādhana School season tags buyers get' }; }
  let paywalls = circle?.paywalls;
  if (!paywalls && circleConfigured()) paywalls = (await readCircle().catch(() => null))?.paywalls;
  const p = paywallNamed(name, paywalls || []);
  if (p) return { tags: [purchased(p.title)], why: `the tag buyers of the Circle paywall “${p.title}” get` };
  return { tags: [purchased(name)], why: 'the tag buyers get when its Circle paywall has the program’s name' };
}

// Make any of these tags Kit doesn't have yet. → { made: ['…'] }. Without Kit (no key) nothing is made.
export async function ensureTags(names) {
  if (!kitConfigured() || !names.length) return { made: [] };
  const have = new Set((await listTags()).map(t => String(t.name).trim().toLowerCase()));
  const made = [];
  for (const n of names) if (!have.has(n.toLowerCase())) { await createTag(n); have.add(n.toLowerCase()); made.push(n); }
  forgetKitSignals(); if (made.length) forgetKit(); // the checks and the audience pickers see the tags now
  return { made };
}

// ---- Fill in the tag wherever a program has none ----
const DATE = /^\d{4}-\d{2}-\d{2}$/;
function normDate(v) {
  const s = String(v || '').trim();
  if (DATE.test(s)) return s;
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}` : s;
}
const nameOf = (d, s) => String(d['Program Name'] || '').trim() || String(d['Public Title'] || '').split(':')[0].trim()
  || String(s.Event || '').replace(/\s*[—-]\s*(session|week|wk)\b.*$/i, '').trim();

// For every program (sessions sharing a Series; a session with none is its own program) that needs a tag:
// sessions with a blank Enrolled Tag get the program's tag (the one its other sessions carry, else worked out by
// tagFor), and any tag Kit doesn't have yet is made there.
//   only: { series } or { id } for one program (the program page's button); else every program with a session in
//   the next `days` days (the daily job). dry: report only. → { filled: [{ program, tags, why, sessions }], made, errors }
export async function fillEnrolledTags({ only = null, days = 120, today, dry = false, who = 'Kit tag' } = {}) {
  const [sched, det] = await Promise.all([readRows('schedule'), readRows('details')]);
  const D = Object.fromEntries(det.map(r => [r.id, r.fields]));
  const until = new Date(Date.parse(`${today}T12:00:00Z`) + days * 864e5).toISOString().slice(0, 10);
  const groups = new Map();
  for (const r of sched) {
    const s = r.fields, d = D[r.id] || {};
    if (/cancel/i.test(s.Status || '')) continue;
    const key = String(d.Series || '').trim() || r.id;
    if (only && !(only.series ? key === only.series : r.id === only.id || key === only.id)) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ id: r.id, date: normDate(s.Date), track: String(s.Track || '').toUpperCase(), name: nameOf(d, s), hint: [d.Series, s.Event, d['Parent Program']].filter(Boolean).join(' '), tag: String(d['Enrolled Tag'] || '').trim() });
  }
  const filled = [], want = new Set(), writes = [], errors = [];
  let circle = null;
  for (const [key, ss] of groups) {
    ss.sort((a, b) => a.date.localeCompare(b.date));
    const first = ss[0];
    if (!AUTO_TAG_TRACKS.includes(first.track)) continue;
    if (!only && !ss.some(x => x.date >= today && x.date <= until)) continue; // the daily job: upcoming programs only
    const have = ss.find(x => x.tag)?.tag;
    if (have) have.split(',').map(t => t.trim()).filter(Boolean).forEach(t => want.add(t));
    const blank = ss.filter(x => !x.tag);
    if (!blank.length) continue;
    let tags = have ? have.split(',').map(t => t.trim()).filter(Boolean) : null, why = 'the tag its other sessions carry';
    if (!tags) {
      if (!circle && circleConfigured() && first.track !== 'SS') circle = await readCircle().catch(() => ({ paywalls: [] }));
      const t = await tagFor({ name: first.name, track: first.track, date: first.date, hint: first.hint }, { circle });
      if (!t) continue;
      ({ tags, why } = t);
    }
    tags.forEach(t => want.add(t));
    writes.push(...blank.map(x => ({ id: x.id, changes: { 'Enrolled Tag': tags.join(', ') } })));
    filled.push({ program: first.name || key, series: key, tags, why, sessions: blank.length });
  }
  if (dry) return { filled, made: [], errors, dry: true };
  if (writes.length) await updateRows('details', writes, { who, create: true });
  let made = [];
  try { made = (await ensureTags([...want])).made; } catch (e) { errors.push(`Kit: ${e.message}`); }
  return { filled, made, errors, written: writes.length };
}
