// "Build a landing page" (Jake, 9 Dec 2026): from a program's card, choose what kind of page it is, the pricing, the pictures and
// any notes; the page is drafted from what Programs already knows (its sessions, teachers, dates and times), in the voice and shape
// of that kind's best existing page, and saved as a draft (lib/ops/landing.js) to read, edit, preview and publish in Ops.
//
// THE RULE: the draft says only what the program, the pricing and the notes say. No invented dates, prices, names, quotes or
// promises: anything missing is left as [to add: …] for a person. What a model writes is a draft a person edits and approves.
// ANTHROPIC_API_KEY drafts it; without the key the page starts from the program's facts alone, laid out, for a person to write.
import { loadCalendar } from '../calendar';
import { readPlain } from './store';
import { namesOf } from './teacheremails';
import { starter, siteContent } from './landing';

const MODEL = 'claude-sonnet-5-5';
const base = () => (process.env.ANTHROPIC_BASE || 'https://api.anthropic.com').replace(/\/+$/, '');
const lower = s => String(s || '').trim().toLowerCase();

import { TYPES } from './lptypes';


// What the program says about itself: its sessions (title, description, teachers, date, time) and its teachers' bios
export async function programFacts(owner) {
  const cal = (await loadCalendar().catch(() => [])).filter(e => (e.series === owner || e.sched_id === owner) && !/cancel/i.test(e.status || ''))
    .sort((a, b) => a.date.localeCompare(b.date) || String(a.time).localeCompare(String(b.time)));
  const whole = e => e.end_date && e.end_date !== e.date && cal.length > 1;
  const sessions = cal.filter(e => !whole(e));
  const name = cal[0]?.program_name || String(cal.find(whole)?.title || cal[0]?.title || '').split(':')[0].replace(/\s*\(.*\)\s*$/, '').trim() || owner;
  const people = [...new Set(cal.flatMap(e => namesOf(e.teachers)))];
  const profiles = (await readPlain('Teachers', { light: true }).catch(() => ({ rows: [] }))).rows.map(r => r.values);
  const teachers = people.map(n => { const p = profiles.find(x => lower(x.name) === lower(n) || lower(x.preferred_name) === lower(n)) || {}; return { name: n, role: p.title || p.role || '', bio: p.bio || '', photo: p.photo_url || '' }; });
  return {
    name, parent: cal[0]?.parent_program || cal[0]?.host || '',
    sessions: sessions.map(e => ({ date: e.date, time: e.time || '', title: e.module_title || e.title, description: e.summary || '', teachers: e.teachers || '' })),
    teachers, first: sessions[0] || cal[0] || null, last: sessions.at(-1) || cal.at(-1) || null,
  };
}

// The price as plain words for the page, and the pay-what-you-can tiers when there are some
function priceWords(p) {
  const amt = v => { const n = String(v || '').replace(/[^0-9.]/g, ''); return n ? `$${Number(n).toLocaleString('en-US')}` : ''; };
  if (p.kind === 'free') return { line: 'Free', button: 'Save your free place' };
  if (p.kind === 'pwyc') return { line: 'Pay what you can', button: 'Save your place', tiers: (p.tiers || []).filter(t => t.price || t.name) };
  if (p.kind === 'plan') return { line: `${amt(p.amount)}${p.plan_count ? `, or ${p.plan_count} payments of ${amt(p.plan_amount)}` : ''}`, button: `Join — ${amt(p.amount)}` };
  return { line: amt(p.amount), button: amt(p.amount) ? `Join — ${amt(p.amount)}` : 'Join' };
}

const SYSTEM = `You write landing page copy for Embodied Philosophy, a school of contemplative education: scholar-practitioners teaching yoga philosophy, tantra, meditation and the traditions behind them.
You are given: EXAMPLE, an existing page's content as JSON (follow its shape exactly: the same keys, the same kinds of values, about the same length per field, and its voice); PROGRAM, the facts of the new program; PRICING; PICTURES; NOTES from the team.
Write the new page's content as JSON with exactly EXAMPLE's keys. Rules:
- Use only facts in PROGRAM, PRICING, PICTURES and NOTES. Never invent a date, time, price, name, credential, quote, testimonial, number or promise. Where the page needs something you weren't given, write [to add: what's needed].
- Teachers: only the people in PROGRAM, with their bios as given (shortened if long); a teacher with no bio gets [to add: a short bio].
- Plain, warm, exact English. No hype, no exclamation marks, no emoji. Avoid stock phrasings: no "not just X, but Y", no "whether you're A or B", no lists of three adjectives, no "journey", "unlock", "transformative", "dive deep", "embark".
- Keep Sanskrit and diacritics exactly as given. *words* make italics and [words](link) a link, as in EXAMPLE.
- Leave out "layout", "checkout", "times" and "days" if they are in EXAMPLE (they are filled in separately).
Answer with the JSON object only.`;

function parse(t) { try { return JSON.parse(t); } catch { return null; } }

// → { content, drafted: true } or { content, drafted: false, note }
export async function draftPage({ owner, type, pricing = {}, pictures = {}, notes = '' }) {
  const T = TYPES.find(t => t.key === type && !t.soon);
  if (!T) throw new Error('Pick what kind of page it is');
  const facts = await programFacts(owner);
  const price = priceWords(pricing);
  const example = (await siteContent(T.example).catch(() => null))?.content || null;
  const images = [...(pictures.urls || [])].filter(u => /^https?:\/\//.test(u));
  // The fallback, and what the draft is laid over: the program's facts, laid out
  let content = T.layout === 'symposium' && example ? symposiumFrom(example, facts) : starter({ name: facts.name, parent: facts.parent, sessions: facts.sessions, teachers: facts.teachers });
  let drafted = false, note = '';
  if (example && process.env.ANTHROPIC_API_KEY) {
    try {
      const res = await fetch(`${base()}/v1/messages`, {
        method: 'POST', signal: AbortSignal.timeout(90000), cache: 'no-store',
        headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY.trim(), 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({ model: MODEL, max_tokens: 6000, system: SYSTEM, messages: [{ role: 'user', content: JSON.stringify({
          EXAMPLE: strip(example), PROGRAM: { name: facts.name, part_of: facts.parent, sessions: facts.sessions, teachers: facts.teachers.map(({ photo, ...t }) => t) },
          PRICING: { kind: pricing.kind, shown_as: price.line, button: price.button, tiers: price.tiers || [] },
          PICTURES: { links: images, wanted: String(pictures.describe || '').slice(0, 1000) }, NOTES: String(notes || '').slice(0, 3000),
        }) }] }),
      });
      const j = await res.json().catch(() => ({}));
      const text = (j.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
      const got = res.ok ? parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)) : null;
      if (got && typeof got === 'object') { content = { ...content, ...strip(got) }; drafted = true; }
      else note = 'The drafting service didn’t answer, so the page starts from the program’s facts for you to write.';
    } catch { note = 'Couldn’t reach the drafting service, so the page starts from the program’s facts for you to write.'; }
  } else if (!process.env.ANTHROPIC_API_KEY) note = 'Drafting isn’t switched on here, so the page starts from the program’s facts for you to write.';
  return { content: finish(content, { T, facts, pricing, price, images, pictures }), drafted, note };
}

// The parts filled in by hand, not by the model
const strip = c => { const { layout, checkout, times, days, ...rest } = c || {}; return rest; };

// Meditation Resolution's shape for a new pay-what-you-can page: its sections, the program's days and teachers in place of its own
function symposiumFrom(ex, facts) {
  const byDay = [...new Set(facts.sessions.map(s => s.date))];
  return {
    ...ex,
    hero: { ...ex.hero, title: facts.name, subtitle: '', lede: '', facts: [], image: '', image_alt: '' },
    days: { ...ex.days, list: byDay.map((d, i) => ({ n: String(i + 1), date: new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }).replace(',', ''), limb: '', sutra: '', ref: '', tradition: '', image: '', color: ex.days?.list?.[i % (ex.days.list.length || 1)]?.color || '', text: ex.days?.list?.[i % (ex.days.list.length || 1)]?.text || 'dark' })) },
    teachers: { ...ex.teachers, list: facts.teachers.map(t => ({ name: t.name, role: t.role, bio: t.bio, photo: t.photo })) },
  };
}

// Layout, checkout, pictures and prices, whatever the draft said
function finish(c, { T, facts, pricing, price, images }) {
  const out = { ...c, layout: T.layout, checkout: { key: '', url: String(pricing.checkout || '').trim() } };
  out.meta = { ...(out.meta || {}), title: out.meta?.title && !/\[to add/.test(out.meta.title) ? out.meta.title : `${facts.name} — Embodied Philosophy`, image: images[0] || out.meta?.image || '' };
  if (images[0]) out.hero = { ...(out.hero || {}), image: images[0] };
  if (T.layout === 'season') {
    if (images.length > 1) out.intro = { ...(out.intro || {}), gallery: images.slice(1, 6).map(src => ({ src, alt: '' })) };
    if (images.length > 6) out.included = { ...(out.included || {}), image: images[6] };
    out.hero = { ...(out.hero || {}), cta_label: price.button };
    const plan0 = out.join?.plans?.[0] || {};
    out.join = { ...(out.join || {}), plans: [{ ...plan0, name: plan0.name || facts.name, price: price.line, cta_label: plan0.cta_label || 'Join', cta_url: '' }, ...(out.join?.plans || []).slice(1)] };
    out.teachers = { ...(out.teachers || {}), list: (out.teachers?.list?.length ? out.teachers.list : facts.teachers.map(t => ({ name: t.name, role: t.role, bio: t.bio }))) };
  } else {
    if (price.tiers?.length) out.join = { ...(out.join || {}), tiers: price.tiers.map((t, i) => ({ name: t.name || `Option ${i + 1}`, price: t.price, text: t.text || '', suggested: !!t.suggested })) };
    if (images.length > 1) out.intro = { ...(out.intro || {}), image: images[1] };
    out.teachers = { ...(out.teachers || {}), list: (out.teachers?.list || []).map(t => ({ ...t, photo: t.photo || facts.teachers.find(x => lower(x.name) === lower(t.name))?.photo || '' })) };
  }
  return out;
}

// The Image Library (Social Engine): art that may be reused, as links the website can show
export async function libraryImages(q = '') {
  const lib = await readPlain('Image Library', { sheet: 'social', light: true }).catch(() => ({ rows: [] }));
  const yes = v => String(v ?? '').trim().toUpperCase() === 'TRUE';
  const words = lower(q).split(/[^a-zāīūṛśṣṇṭḍ0-9]+/).filter(w => w.length > 2);
  return lib.rows.map(r => r.values).filter(v => !yes(v.hidden) && !yes(v.has_text) && (v.drive_file_id || v.public_url))
    .map(v => ({ id: v.image_id, name: v.file_name || v.image_id, tags: `${v.program || ''} ${v.tags || ''} ${v.category || ''}`.trim(),
      url: v.drive_file_id ? `https://lh3.googleusercontent.com/d/${v.drive_file_id}=w1600` : v.public_url }))
    .map((v, i) => ({ v, i, s: words.filter(w => lower(`${v.name} ${v.tags}`).includes(w)).length }))
    .sort((a, b) => b.s - a.s || a.i - b.i).slice(0, 48).map(x => x.v);
}
