import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canEditSocial } from '@/lib/ops/nav';
import { readPlain, addPlainRows, addPlain } from '@/lib/ops/store';
import { readImage, saveImage, lh3, driveIdOf } from '@/lib/ops/socialimages';
import { renderTemplate } from '@/lib/ops/templates/render';
import { templateOf, boldOk, slideList, MAX_CAROUSEL_SLIDES, MAX_PASSAGES } from '@/lib/ops/templates/registry';
import { readTranslations, creditOf } from '@/lib/ops/translations';
import { verseById, readChecks, merged } from '@/lib/ops/stotra';
import { readSourcebook, sourcebookVerse } from '@/lib/ops/sourcebook';
import { passageById } from '@/lib/ops/passages';
import { MAX_CARD_TEXT as MAX_TEXT } from '@/lib/ops/sentences';
import { CONCEPTS, VERSES } from '@/lib/ops/sanskrit';
import { findEvent, findCourse, coursesOf, namesOf, eventFacts, teacherFacts, weekEventList } from '@/lib/ops/templates/facts';
import { refreshSite } from '@/lib/ops/refresh';
import { todayET } from '@/lib/events';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const SHOW = { sheet: 'social', light: true };
const T = v => String(v ?? '').trim().toUpperCase() === 'TRUE';
class Bad extends Error { constructor(m, status = 400) { super(m); this.status = status; } }
const clip = (s, n) => String(s ?? '').trim().slice(0, n);

// A picture from the Library as a data URL. Art only: reuse OK, not hidden, no words on it.
// A book cover is the exception to "no words": its title and author are printed on it, and it's meant to show (cover: true).
async function artOf(imageId, library, { cover = false } = {}) {
  const img = library.find(r => r.values.image_id === imageId)?.values;
  if (!img) throw new Bad(cover ? 'Upload the book cover again' : 'Choose a picture from the Library');
  // A still from a Reel's own video is kept hidden from the picker, but its own Reel may use it
  if (!T(img.reuse_ok) || (T(img.hidden) && img.type !== 'Video still')) throw new Bad('That picture can’t be used (it isn’t marked OK to reuse)');
  if (T(img.has_text) && !cover) throw new Bad('That picture has words on it, so it can’t go behind the text. Choose a painting without words.');
  const id = img.drive_file_id || driveIdOf(img.public_url);
  if (!id) throw new Bad('That picture has no file in Drive');
  const { buf } = await readImage(id);
  const sharp = (await import('sharp')).default;
  return { url: `data:image/jpeg;base64,${(await sharp(Buffer.from(buf)).resize({ width: 1600, withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer()).toString('base64')}`, credit: img.credit_line || '' };
}

// A fresh read of the Image Library, shared for half a minute: a picture uploaded a moment ago isn't in the cached read yet,
// and the live preview redraws on every change, so without this each redraw would read the sheet again (Google allows ~60 reads a minute)
let freshLib = { at: 0, rows: null };
async function freshLibrary() {
  if (freshLib.rows && Date.now() - freshLib.at < 30000) return freshLib.rows;
  freshLib = { at: Date.now(), rows: (await readPlain('Image Library', { sheet: 'social' })).rows };
  return freshLib.rows;
}

// The painted feed's templates (lib/ops/templates/painted.js), from the guided pop-up's answers (f = the post's template_fields).
// The rules of the rest hold here too: pictures are Art from the Library, Sanskrit and quotes are copied exactly from their source,
// course facts come from the Master Schedule. Only names, a book's title and author, and two short lines are typed.
const POS = /^\d{1,3}% \d{1,3}%$/;
async function buildPainted(f, t, out, still_ = '') {
  let lib = (await readPlain('Image Library', SHOW)).rows;
  // A picture uploaded a moment ago may not be in the cached read yet: look again, fresh
  const addArt = async (id, opts) => { if (!lib.some(r => r.values.image_id === id)) { lib = await freshLibrary(); if (!lib.some(r => r.values.image_id === id)) { freshLib.at = 0; lib = await freshLibrary(); } } const a = await artOf(id, lib, opts); if (a.credit && !out.credit.includes(a.credit)) out.credit = [out.credit, a.credit].filter(Boolean).join(' · '); return a.url; };
  const preview = !f._export, need = (v, msg) => { if (!String(v || '').trim()) throw new Bad(msg); return String(v).trim(); };
  // A preview may be drawn before the painting is chosen (an empty panel stands in); saving needs it
  // The book post shows its own uploaded cover, not a painting
  const pic = t.id === 'shelf' ? f.cover : f.art;
  // A Reel's cover can be a still from its own video. While choosing, the still is drawn from the picture the screen sends
  // (it is saved to the Library, and becomes f.art, only when the post is saved)
  const still = t.id === 'reelcover' && preview && !pic && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(still_ || '') && still_.length < 3_000_000 ? still_ : '';
  // An Upadeśa on a flat ground has no painting at all
  const flat = (t.id === 'upadesa' || t.id === 'quote') && f.style === 'flat';
  out.art = still || (pic && !flat ? await addArt(pic, { cover: t.id === 'shelf' }) : preview || flat ? '' : need('', t.id === 'shelf' ? 'Upload the book cover' : t.id === 'reelcover' ? 'Choose the cover' : 'Choose the painting'));
  out.data.pos = POS.test(f.pos || '') ? f.pos : '';
  out.data.label = clip(f.label, 48); // the small label at the top of the cover, when changed
  if (t.id === 'sabda') {
    const c = CONCEPTS.find(x => x.id === f.concept_id);
    if (!c) throw new Bad('Choose the term from the Sanskrit library');
    Object.assign(out.data, { term: c.iast, devanagari: c.devanagari, rendering: c.rendering });
  } else if (t.id === 'rsi') {
    Object.assign(out.data, { name: preview ? clip(f.name, 40) || 'The sage’s name' : clip(need(f.name, 'Write the sage’s name'), 40), epithet: clip(f.epithet, 50), layout: f.layout === 'arch' ? 'arch' : 'plate' });
  } else if (t.id === 'reelcover') {
    const words = clip(f.title, 40);
    if (words.split(/\s+/).filter(Boolean).length > 4) throw new Bad('Keep the cover to three or four words');
    out.data.title = words;
  } else if (t.id === 'shelf') {
    // Every word typed by the team: no Quote Library. Each slide's name is only a step in the pop-up, never printed.
    const part = (k, n, ph, msg) => clip(f[k], n) || (preview ? ph : need('', msg));
    Object.assign(out.data, { book: part('book', 80, 'The book’s title', 'Write the book’s title'), author: part('author', 60, 'Its author', 'Write the author'),
      questions: part('questions', 220, 'The questions this book takes up.', 'Write the questions'),
      about: part('about', 360, 'What the book is: its author, its year, what it draws on.', 'Say what the book is'),
      idea: part('idea', 340, 'The key idea at its centre.', 'Write the key idea'),
      // An older post kept its “why we return to it” here
      forwhom: clip(f.forwhom, 300) || clip(f.why, 300) || (preview ? 'Who it’s for, and how to read it.' : need('', 'Say who it’s for')),
      find: clip(f.find, 160), endStep: clip(f.endStep, 20) });
    if (f.art2) out.arts = [await addArt(f.art2)];
  } else if (t.id === 'upadesa') {
    // A passage from any source of the passage picker (lib/ops/passages.js): EP's translations (the first source, and an older post's),
    // Song of Sādhana, the Sādhaka's Sourcebook, or an EP article (a saved quote, or a sentence picked from the article's own text)
    const src = f.src || 'translations', p = await passageById(src, String(f.passage_id || '')).catch(() => null);
    if (!p) throw new Bad('Choose the passage');
    if (!preview && p.needsCheck && !p.checked) throw new Bad('A director needs to check this verse’s Devanāgarī before it can be posted');
    if (!preview && p.unverified) throw new Bad('This quote hasn’t been checked against its article yet. Choose another, or pick the sentence from the article itself.');
    if (p.text.length > MAX_TEXT) throw new Bad('That passage is too long for a card. Choose a shorter one, or use part of it.');
    const line = clip(f.line, 160);
    if (line && !p.text.includes(line)) throw new Bad('The cover line has to be words from the passage, exactly as they are');
    out.data.passage = { work: p.work, ref: p.ref, devanagari: p.devanagari, iast: p.iast, translation: p.text };
    out.data.style = ['arch', 'painting', 'flat'].includes(f.style) ? f.style : 'arch';
    out.data.ground = ['Pine', 'Terra', 'Ivory', 'Sand'].includes(f.ground) ? f.ground : 'Pine';
    out.data.line = line || p.text.split(/(?<=[.;!?])\s+/)[0].slice(0, 160);
    out.data.credit = p.credit; out.credit = [out.data.credit, out.credit].filter(Boolean).join(' · ');
    if (p.kind === 'sentence') out.newQuote = { quote: p.text, author: p.author, work: p.work, source_link: p.article?.url || '' };
  } else if (t.id === 'quote') {
    // A Quote post (Create Post): the words are chosen from the libraries or typed, then edited for the card, so they come with the request
    const words = clip(f.text, 320);
    if (!preview && !words) throw new Bad('Write the words for the card');
    Object.assign(out.data, { text: words, by: clip(f.by, 80), style: ['panel', 'arch', 'flat'].includes(f.style) ? f.style : 'panel', ground: ['Pine', 'Terra', 'Ivory', 'Sand'].includes(f.ground) ? f.ground : 'Pine',
      size: Math.max(-2, Math.min(2, Math.round(Number(f.size) || 0))), bySize: Math.max(-2, Math.min(2, Math.round(Number(f.bySize) || 0))), place: ['top', 'middle', 'bottom'].includes(f.place) ? f.place : f.style === 'flat' ? 'middle' : 'bottom', marks: f.marks !== false });
  } else if (t.id === 'stotra') {
    // A verse from Song of Sādhana, or (src sourcebook) from the Sādhaka's Sourcebook's translations, exactly as the book prints it.
    // Neither book prints Devanāgarī, so a director checks the converted Devanāgarī before it can be posted.
    let book, v;
    if (f.src === 'sourcebook') {
      book = await readSourcebook();
      const raw = sourcebookVerse(book, String(f.verse_id || ''));
      v = raw && merged(raw, (await readChecks())[raw.id]);
    } else ({ book, verse: v } = await verseById(f.verse_id));
    if (!v || v.setAside) throw new Bad(f.src === 'sourcebook' ? 'Choose a verse from the Sādhaka’s Sourcebook' : 'Choose a verse from Song of Sādhana');
    if (!preview && !v.checked) throw new Bad('A director needs to check this verse’s Devanāgarī before it can be posted');
    const sb = f.src === 'sourcebook';
    Object.assign(out.data, { hymn: v.hymn, hymnEn: v.hymn_en || '', ref: v.ref, ...(sb && { refLabel: v.ref }),
      endLine: clip(f.endLine, 140) || (sb ? `From ${book.work}, our study companion for Sādhana School.` : `From ${book.work}, our book of chants and hymns of the Non-Dual Śākta-Śaiva tradition.`), endStep: clip(f.endStep, 30) });
    out.data.passage = { work: v.hymn, ref: v.ref, devanagari: v.devanagari, iast: v.iast, translation: v.translation };
    out.data.credit = `${book.work} · ${book.publisher}`; out.credit = [out.data.credit, out.credit].filter(Boolean).join(' · ');
    if (f.art2) out.arts = [await addArt(f.art2)];
  } else if (t.id === 'course') {
    const e = await findCourse(f.event_id);
    if (!e) throw new Bad('Choose the course from the Calendar');
    const facts = eventFacts(e);
    if (facts.missing) throw new Bad(`The Calendar is missing: ${facts.missing.join(', ')}. Add ${facts.missing.length === 1 ? 'it' : 'them'} in Programming, then try again.`);
    const month = new Date(e.date + 'T12:00:00Z').toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' });
    // The Calendar's facts, unless the person retyped them for this post; the colours of each part
    const own = (k, max) => clip(f[k], max);
    const grounds = ['Pine', 'Terra', 'Ivory', 'Sand'], ground = k => (grounds.includes(f[k]) ? f[k] : '');
    Object.assign(out.data, facts.data, { month, line: clip(f.line, 110) || (preview ? 'What it is, in one line' : need('', 'Say what it is in one line')) });
    Object.assign(out.data, {
      title: own('t_title', 90) || facts.data.title, when: own('t_when', 90) || facts.data.when,
      // the teachers: as typed for this post (one per line), else the Calendar's; at most twelve on the slide
      teachers: namesOf(own('t_teachers', 900) || own('t_teacher', 80) || facts.data.teacher).map(n => n.slice(0, 60)).slice(0, 12),
      price: own('t_price', 60) || facts.data.price, whatHead: own('t_whatHead', 30), withHead: own('t_withHead', 30),
      endLine: own('t_end', 60) || own('t_price', 60) || facts.data.price || 'Join us', linkLabel: own('t_endStep', 30) || facts.data.linkLabel,
      band: ground('band'), whatGround: ground('whatGround'), withGround: ground('withGround') });
  }
  return out;
}

// Everything a template needs, with its facts checked: → { data, art, arts, credit, quote, intro }
async function build(b, t) {
  const out = { data: {}, art: '', arts: [], credit: '' };
  if (t.painted) return buildPainted(b.fields || {}, t, out, typeof b.still === 'string' ? b.still : '');
  if (t.needs.includes('quote')) {
    // the quote (locked): verified rows only, copied exactly
    const q = (await readPlain('Quote Library', SHOW)).rows.find(r => r.values.quote_id === b.quote_id)?.values;
    if (!q) throw new Bad('Pick a quote from the Quote Library');
    if (!T(q.verified)) throw new Bad('Only verified quotes can go on a card');
    if (!boldOk(q.quote, b.bold)) throw new Bad('The bold phrase has to be words that are in the quote');
    out.data = { quote: q.quote, author: q.author || '', label: q.work || q.publication || '', bold: b.bold || '', layout: b.layout === 'panel' ? 'panel' : 'overlay', devanagari: q.devanagari || '', translation: q.translation || '' };
    out.quote = { quote_id: q.quote_id, quote_text: q.quote, quote_source: [q.author, q.work].filter(Boolean).join(', ') };
    if (t.needs.includes('art')) { const a = await artOf(b.art, (await readPlain('Image Library', SHOW)).rows); out.art = a.url; out.credit = a.credit; }
  } else if (t.needs.includes('event')) {
    const e = await findEvent(b.event_id);
    if (!e) throw new Bad('Pick an event from the Calendar');
    const f = eventFacts(e);
    if (f.missing) throw new Bad(`The Calendar is missing: ${f.missing.join(', ')}. Add ${f.missing.length === 1 ? 'it' : 'them'} in Programming, then try again.`);
    out.data = f.data;
  } else if (t.needs.includes('teacher')) {
    const f = await teacherFacts(b.teacher_email);
    if (f.missing) throw new Bad(`This teacher’s profile is missing: ${f.missing.join(', ')}.`);
    out.data = f.data; out.status = f.status;
    const res = await fetch(f.photo, { cache: 'no-store', signal: AbortSignal.timeout(15000) }).catch(() => null);
    if (!res?.ok) throw new Bad('The headshot couldn’t be loaded');
    const sharp = (await import('sharp')).default;
    out.art = `data:image/jpeg;base64,${(await sharp(Buffer.from(await res.arrayBuffer())).resize(900, 900, { fit: 'cover' }).jpeg({ quality: 88 }).toBuffer()).toString('base64')}`;
    if (b.program) out.data.program = clip(b.program, 60);
  } else if (t.needs.includes('concept')) {
    // a term from the Sanskrit library, copied exactly; the verse (if wanted) is the concept's shortest one, or the one chosen
    const c = CONCEPTS.find(x => x.id === b.concept_id);
    if (!c) throw new Bad('Choose a concept from the Sanskrit library');
    const mine = (c.verses || []).map(id => VERSES.find(v => v.id === id)).filter(Boolean);
    const v = b.with_verse ? (mine.find(x => x.id === b.verse_id) || [...mine].sort((a, z) => (a.iast.length + a.translation.length) - (z.iast.length + z.translation.length))[0]) : null;
    if (b.with_verse && !v) throw new Bad('That concept has no verse in the library yet');
    const src = v && `${v.text}, ${v.reference}${v.translator === 'Visarga' ? ' · Visarga translation' : ` · tr. ${v.translator}`}`;
    out.data = { term: c.iast, devanagari: c.devanagari, rendering: c.rendering, verse: v ? { iast: v.iast, translation: v.translation, source: src } : null };
    out.credit = src || '';
    if (v) out.quote = { quote_id: v.id, quote_text: v.iast, quote_source: [v.author, v.text].filter(Boolean).join(', ') };
  } else if (t.id === 'thisweek') {
    const w = b.week || {};
    if (!/^\d{4}-\d{2}-\d{2}$/.test(w.monday || '')) throw new Bad('Which week?');
    const all = await weekEventList(w.monday, { all: true }), want = new Set((w.events || []).map(x => x.id)), lines = Object.fromEntries((w.events || []).map(x => [x.id, clip(x.line, 160)]));
    const chosen = all.filter(e => want.has(e.id));
    if (!chosen.length && b.export) throw new Bad('Tick at least one event');   // a preview with none ticked draws the template's cover and closing slide
    const bad = chosen.find(e => e.missing.length); if (bad) throw new Bad(`${bad.title || 'An event'} is missing from the Calendar: ${bad.missing.join(', ')}.`);
    const f = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
    const sun = new Date(w.monday + 'T12:00:00Z'); sun.setUTCDate(sun.getUTCDate() + 6);
    out.data = { title: clip(w.title, 80) || 'This week at Embodied Philosophy', subtitle: clip(w.subtitle, 80) || `${f(w.monday)} – ${f(sun.toISOString().slice(0, 10))}`, cta: clip(w.cta, 200) || 'Details and registration for every session are at the link in our bio.',
      events: chosen.map(e => ({ title: e.title, day: e.day, time: e.time, london: e.london, program: e.program, line: lines[e.id] ?? e.line })) };
    out.intro = clip(w.intro, 300);
  } else if (t.id === 'verse') {
    // Passages from data/translations, copied exactly; only the cover and closing words are typed
    const v = b.verse || {}, ids = (Array.isArray(v.ids) ? v.ids : []).slice(0, MAX_PASSAGES);
    if (!ids.length) throw new Bad('Choose a passage');
    const { passages } = await readTranslations(), chosen = ids.map(id => passages.find(p => p.id === id));
    if (chosen.some(x => !x)) throw new Bad('That passage isn’t in the translations any more. Search again.');
    out.data = { eyebrow: clip(v.eyebrow, 40) || 'Embodied Philosophy', title: clip(v.title, 120) || chosen[0].concepts[0] || chosen[0].work, subtitle: clip(v.subtitle, 140),
      cta: clip(v.cta, 200) || 'Study the texts with us: link in our bio.',
      passages: chosen.map(p => ({ id: p.id, work: p.work, ref: p.ref, devanagari: p.devanagari, iast: p.iast, translation: p.translation })) };
    out.credit = creditOf(chosen);
  } else if (t.carousel) {
    const c = b.carousel || {}, slides = Array.isArray(c.slides) ? c.slides.slice(0, MAX_CAROUSEL_SLIDES) : [];
    if (!clip(c.title, 120)) throw new Bad('Write the cover title');
    if (!slides.length || slides.some(s => !clip(s.body, 420) && !(t.id === 'story'))) throw new Bad('Every slide needs its words');
    const lib = t.id === 'story' ? (await readPlain('Image Library', SHOW)).rows : [];
    out.data = { title: clip(c.title, 120), subtitle: clip(c.subtitle, 140), cta: clip(c.cta, 200) || 'Details and registration are at the link in our bio.', keyword: t.keyword ? clip(c.keyword, 24).toUpperCase().replace(/[^A-Z0-9]/g, '') : '',
      slides: slides.map(s => ({ heading: clip(s.heading, 90), body: clip(s.body, 420) })) };
    if (t.keyword && !out.data.keyword) throw new Bad('Add the campaign keyword');
    if (t.id === 'story') for (const s of slides) { const a = await artOf(s.art, lib); out.arts.push(a.url); if (a.credit) out.credit = [out.credit, a.credit].filter(Boolean).join(' · '); }
  }
  return out;
}

// POST { template, colourway, size, …inputs, slide?, export?: true | 'all' }
//   preview → the picture itself (PNG), so the screen shows exactly what will be posted
//   export  → JPEG(s) saved to Drive and the Image Library (type Design) → { exports: [{ size, slide, image_id, image_url }], … }
// Words come from the Quote Library, the Master Schedule or onboarding, never from the request, except the editable text of carousels.
export async function POST(req) {
  const user = await currentUser();
  if (!canEditSocial(user)) return NextResponse.json({ error: 'Only the social team can make cards' }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const t = templateOf(b.template);
  if (!t) return NextResponse.json({ error: 'Pick a template' }, { status: 400 });
  const size = t.sizes.includes(b.size) ? b.size : t.sizes[0];
  if (t.painted) b.fields = { ...(b.fields || {}), _export: !!b.export };
  try {
    const x = await build(b, t);
    const base = { template: b.template, colourway: b.colourway, size, data: x.data, art: x.art, arts: x.arts };
    if (!b.export) {
      const { buffer, type } = await renderTemplate({ ...base, slide: Number(b.slide) || 0 });
      return new NextResponse(buffer, { headers: { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Credit': encodeURIComponent(x.credit), 'X-Slides': String(t.carousel ? slideList(b.template, x.data).length : 1) } });
    }
    const jobs = t.carousel ? slideList(b.template, x.data).map((_, i) => ({ size, slide: i })) : (b.export === 'all' ? t.sizes : [size]).map(s => ({ size: s, slide: 0 }));
    const who = user.name || user.email, out = [];
    const lib = await readPlain('Image Library', { sheet: 'social' });
    let n = Math.max(0, ...lib.rows.map(r => Number(String(r.values.image_id).match(/^IMG-(\d+)$/)?.[1]) || 0));
    const stamp = Date.now().toString(36);
    // Every slide is drawn and saved to Drive first, then all of them go into the Image Library in one write (one read, one write)
    const rows = [];
    for (const j of jobs) {
      const { buffer, width, height } = await renderTemplate({ ...base, size: j.size, slide: j.slide, jpeg: true });
      const file = `${t.id}-${b.quote_id || b.concept_id || b.event_id || b.week?.monday || b.verse?.ids?.[0] || 'card'}-${j.size.replace(':', 'x')}${t.carousel ? `-s${j.slide + 1}` : ''}-${stamp}.jpg`.replace(/[^\w.\-]+/g, '');
      const id = await saveImage(file, buffer.toString('base64'));
      const image_id = `IMG-${String(++n).padStart(4, '0')}`;
      rows.push({ image_id, file_name: file, drive_file_id: id, public_url: lh3(id), folder: 'Designs', type: 'Design', category: 'Designed', drive_link: `https://drive.google.com/file/d/${id}/view`,
        year: todayET().slice(0, 4), reuse_ok: 'FALSE', has_text: 'TRUE', hidden: 'FALSE', times_used: '0', tags: `${t.name} · ${b.colourway} · ${j.size}${t.carousel ? ` · slide ${j.slide + 1}` : ''}`, width: String(width), height: String(height) });
      out.push({ ...j, image_id, image_url: lh3(id), drive_file_id: id });
    }
    await addPlainRows('Image Library', rows, { who, sheet: 'social', label: `${t.name}: ${rows.length} ${rows.length === 1 ? 'picture' : 'slides'}` });
    if (x.newQuote) await saveArticleQuote(x.newQuote, who).catch(e => console.error('Quote Library save failed', e.message));
    refreshSite();
    return NextResponse.json({ ok: true, exports: out, quote: x.quote || null, credit: x.credit, intro: x.intro || '', carousel: !!t.carousel, keyword: x.data.keyword || '', teacherStatus: x.status || '' });
  } catch (e) {
    if (e instanceof Bad) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error('Card render failed', e.message);
    return NextResponse.json({ error: /SOCIAL_IMAGES_HOOK/.test(e.message) ? e.message : `Couldn’t make the card (${e.message})` }, { status: 502 });
  }
}

// A sentence picked from an EP article becomes a Quote Library quote (verified: it was copied from the article itself), unless it is one already
async function saveArticleQuote(q, who) {
  const t = await readPlain('Quote Library', { sheet: 'social' });
  if (t.rows.some(r => String(r.values.quote || '').trim() === q.quote)) return;
  const n = Math.max(0, ...t.rows.map(r => Number(String(r.values.quote_id).match(/^Q-W(\d+)$/)?.[1]) || 0));
  await addPlain('Quote Library', { quote_id: `Q-W${String(n + 1).padStart(3, '0')}`, quote: q.quote, author: q.author, work: q.work, publication: 'Embodied Philosophy (website)',
    source_link: q.source_link, verified: 'TRUE', added_by: `${who} (picked from the article in Ops)`, times_used: '0' }, { who, sheet: 'social' });
}

// GET ?what=events | teachers | week&monday=…   what the program templates can be made from
export async function GET(req) {
  const user = await currentUser();
  if (!canEditSocial(user)) return NextResponse.json({ error: 'Only the social team can make cards' }, { status: 403 });
  const u = new URL(req.url), what = u.searchParams.get('what');
  try {
    if (what === 'events') {
      const { loadCalendar } = await import('@/lib/calendar');
      const today = todayET(), end = new Date(Date.now() + 120 * 864e5).toISOString().slice(0, 10);
      const cal = (await loadCalendar()).filter(e => /public/i.test(e.audience || 'public') && e.newsletter !== 'hide' && !/cancel/i.test(e.status) && !/s[āa]dhana school.*(weekly|session|wk\s*\d+)|weekly.*s[āa]dhana school/i.test([e.program, e.series, e.internal_title].join(' ')));
      // a program of several sessions is one course (its name and price, its first session's date and time)
      const rows = coursesOf(cal).filter(e => (e.last_date || e.date) >= today && e.date <= end).slice(0, 80);
      return NextResponse.json({ events: rows.map(e => ({ id: e.id, title: e.title, date: e.date, last_date: e.last_date || '', sessions: e.sessions || 0, time: e.time, missing: eventFacts(e).missing || [], facts: eventFacts(e).data || null })) });
    }
    if (what === 'teachers') { const { listTeachers } = await import('@/lib/ops/templates/facts'); return NextResponse.json({ teachers: await listTeachers() }); }
    if (what === 'week') {
      const monday = u.searchParams.get('monday');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(monday || '')) return NextResponse.json({ error: 'Which week?' }, { status: 400 });
      // events: listed by default · others: on the schedule this week but not listed (with why), to add by hand
      const list = await weekEventList(monday, { all: true });
      return NextResponse.json({ events: list.filter(e => e.listed), others: list.filter(e => !e.listed) });
    }
    return NextResponse.json({ error: 'Unknown request' }, { status: 400 });
  } catch (e) { console.error('Card facts failed', e.message); return NextResponse.json({ error: 'Couldn’t read the Calendar' }, { status: 502 }); }
}
