import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canEditEvents } from '@/lib/ops/nav';
import { readPlain, addPlain, updatePlain, createTab, ensureColumns, ConflictError } from '@/lib/ops/store';
import { loadCalendar } from '@/lib/calendar';
import { todayET, emailsOf } from '@/lib/events';
import { onboardingState, profileFor, offeringsFor, circleGroupsFor, usesCircle, pageMode, SKIPPABLE, cleanOffer, parseOffers, hasOwn, OWN_KEYS } from '@/lib/teach';
import { circleConfigured } from '@/lib/circle';
import { scopeOf, scopesOf, scopeLabel } from '@/lib/teachcopy-defaults';
import { onboardingData } from '@/lib/teachdata';
import { saveCopy } from '@/lib/teachcopy';
import { teamRows, addPerson, sendOnboardingLink } from '@/lib/ops/people';
import { refreshSite } from '@/lib/ops/refresh';
import { signedEmails, generalTemplate, conversationFor, confirmTeacher, INVITES } from '@/lib/ops/faculty';

// Ops → Faculty → Onboarding: see a teacher's onboarding exactly as they will, edit its words (for every teacher) and
// this teacher's course page draft, then send the onboarding invitation. Previews are tried-as: nothing is saved or
// sent by the preview itself; only the edit panel's saves and the Send button change anything.
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const SENDS = 'Onboarding Sends';
const PAGES = 'Course Pages';
const lower = s => String(s || '').trim().toLowerCase();
const EMAIL = /^[^\s@,]+@[^\s@,]+\.[a-z]{2,}$/i;
const fail = (error, status = 400) => NextResponse.json({ error }, { status });
// Change one offering's entry in a teacher's own settings (their Teachers row, onb_offer: JSON keyed by offering): fn(theirs) → the new entry
// (empty: removed). before: the onb_offer text the editor showed (undefined: no check). A teacher with no row yet gets one, under their name.
async function putOwn(email, name, key, fn, before, who) {
  await ensureColumns('Teachers', ['onb_offer']);
  const t = await readPlain('Teachers'), row = t.rows.find(r => lower(r.values.email) === email);
  const all = parseOffers(row?.values.onb_offer), next = cleanOffer(fn(all[key] || {}));
  const out = { ...all, [key]: next };
  if (!Object.keys(next).length) delete out[key];
  const text = Object.keys(out).length ? JSON.stringify(out) : '';
  if (row) { await updatePlain('Teachers', row.row, { onb_offer: text, ...(row.values.name || !name ? {} : { name }) }, before === undefined ? { who } : { before: { onb_offer: String(before ?? '') }, who }); return null; }
  if (!text) return null;
  if (!name) return fail('Their name, please');
  await addPlain('Teachers', { email, name, onb_offer: text, updated_on: todayET() }, { who });
  return null;
}
const PREFILL = ['title', 'subtitle', 'summary', 'explore', 'audience'];

async function editor() {
  const user = await currentUser();
  if (!user) return [null, fail('Please sign in again', 401)];
  if (!canEditEvents(user)) return [null, fail('Only Jacob, Irene and Floss can change onboarding', 403)];
  return [user];
}
const sends = async () => (await readPlain(SENDS).catch(() => ({ rows: [] }))).rows.map(r => r.values);
const lastSent = (all, email) => all.filter(s => lower(s.email) === lower(email)).map(s => s.sent_at).sort().at(-1) || '';

// GET → the people to onboard   GET ?email= → that teacher's onboarding, as they will see it
// A teacher's onboarding saved part-way in the editor (their Teachers row: onb_draft, JSON) → { copy, by, sel, at, who } or null
const draftOf = prof => { try { const v = JSON.parse(String(prof?.onb_draft || '')); return v && typeof v === 'object' ? v : null; } catch { return null; } };

// The names an email from the team mailbox can go out under: Embodied Philosophy, the signed-in person's own name, and the people who send for
// the team (Dec 19 2026: Floss Harry and Stephanie Corigliano; TEAM_SENDER_NAMES, comma-separated, replaces that list). The address stays team@.
const TEAM_SENDER_NAMES = () => String(process.env.TEAM_SENDER_NAMES || 'Jacob Kyle, Floss Harry, Stephanie Corigliano').split(',').map(x => x.trim()).filter(Boolean);
const teamNamesFor = user => [...new Set(['Embodied Philosophy', ...(user?.name ? [user.name] : []), ...TEAM_SENDER_NAMES()])];

export async function GET(req) {
  const [user, denied] = await editor(); if (!user) return denied;
  const email = lower(new URL(req.url).searchParams.get('email')), hint = String(new URL(req.url).searchParams.get('name') || '').trim().slice(0, 120);
  try {
    const sent = await sends();
    if (email) {
      if (!EMAIL.test(email)) return fail('A valid email address, please');
      const data = await onboardingData(email, { actingAs: email });
      const team = (await teamRows().catch(() => [])).find(r => r.email === email);
      const checks = await readyChecks(data, team).catch(e => { console.error('Onboarding checks failed', e.message); return [['warn', 'Couldn’t run the checks just now. Try again before you send.']]; });
      // What we already hold about them elsewhere (a bio or headshot written for a landing page, say), to put on their profile before they start
      const found = await (await import('@/lib/ops/foundbio')).foundBios(data.onFile?.name || data.nameGuess || team?.name || hint, email).catch(() => []);
      // Their conversation in Teacher Outreach (where a reply to the invitation lands), whether they've said yes, and who it can go from
      const conv = await conversationFor(email).catch(() => null), { inviteSenders } = await import('@/lib/ops/gmail');
      const senders = inviteSenders().map(x => ({ email: x.email, label: x.team ? `The team mailbox (${x.email})` : x.label, team: !!x.team }));
      // The names a team-mailbox email can appear to be from (Dec 19 2026): Embodied Philosophy, or the person sending it
      const teamNames = teamNamesFor(user);
      // Their onboarding saved part-way (Dec 19 2026, Jake: "in case i'm not done and want to come back to it"): see action 'draft'
      const draft = draftOf(await profileFor(email).catch(() => null));
      return NextResponse.json({ data, checks, found, draft, sent: lastSent(sent, email), onTeam: !!team?.active, teamType: team?.type || '', name: data.onFile?.name || data.nameGuess || team?.name || hint,
        conversation: conv ? { id: conv.id, status: conv.status, from: conv.sent_from || '' } : null, confirmed: ['accepted', 'signed'].includes(conv?.status), senders, teamNames });
    }
    // Everyone with an email on an upcoming session, plus the teachers on the Team tab
    const today = todayET(), people = new Map();
    for (const ev of (await loadCalendar()).filter(e => (e.end_date || e.date) >= today).sort((a, b) => a.date.localeCompare(b.date)))
      for (const em of emailsOf(ev)) { const k = lower(em); if (!people.has(k)) people.set(k, { email: k, next: { title: ev.title, date: ev.date }, sessions: 0 }); people.get(k).sessions++; }
    const team = await teamRows().catch(() => []);
    for (const t of team.filter(r => r.active && lower(r.type) === 'teacher')) if (!people.has(t.email)) people.set(t.email, { email: t.email, name: t.name, next: null, sessions: 0 });
    // The General Teaching Agreement: teachers (not staff) who haven't signed one yet
    const [signed, general] = await Promise.all([signedEmails().catch(() => new Set()), generalTemplate().catch(() => null)]);
    const toSign = em => !!general && !signed.has(em) && !team.some(r => r.active && r.email === em && lower(r.type) !== 'teacher');
    const list = await Promise.all([...people.values()].map(async p => {
      const st = await onboardingState(p.email).catch(() => null), prof = st?.profile || await profileFor(p.email).catch(() => null);
      // what's still to come from them: a course page to write, or (a talk inside a larger program) their session's title and description
      const ses = st ? st.pending.filter(o => pageMode(o, st.pages[o.key]) === 'session').length : 0, crs = st ? st.pending.length - ses : 0;
      const owed = [crs && `${crs} course page${crs === 1 ? '' : 's'}`, ses && `${ses} session${ses === 1 ? '' : 's'} to describe`].filter(Boolean).join(', ');
      const base = !st ? '' : !st.needed ? 'Done' : st.profile ? (owed ? `${owed}${crs && !ses ? ' to go' : ''}` : 'Nearly done') : 'Not started';
      const status = toSign(p.email) ? (base === 'Done' || !base ? 'Agreement to sign' : `${base} · agreement to sign`) : base;
      const dr = draftOf(prof);
      return { ...p, name: prof?.name || p.name || '', status: dr && !lastSent(sent, p.email) ? `${status ? `${status} · ` : ''}onboarding saved, not sent` : status, sent: lastSent(sent, p.email), draft: dr?.at || '' };
    }));
    return NextResponse.json({ people: list });
  } catch (e) { console.error('Onboarding read failed', e.message); return fail('Couldn’t read onboarding just now', 502); }
}

// POST { action: 'copy', key, text }                               the words every teacher sees (blank = back to the default)
//      { action: 'prefill', email, offering, fields: {title…}, before: {title…} }   this teacher's course page draft
//      { action: 'send', email, name }                              the onboarding invitation (adds them to the Team tab as a teacher first)
export async function POST(req) {
  const [user, denied] = await editor(); if (!user) return denied;
  const b = await req.json().catch(() => ({})), who = user.name || user.email;
  try {
    if (b.action === 'copy') {
      const text = await saveCopy(String(b.key || ''), b.text, who, String(b.scope || ''));
      // Expire the cached reads, so the teacher's own onboarding, the invitation email and this editor all show the new words at once
      // (before Dec 18 2026 they kept the old words until the cache ran out)
      refreshSite();
      return NextResponse.json({ ok: true, text });
    }

    // A test of the invitation to the person pressing the button: this teacher's wording, and a button that opens the preview in Ops
    // (tried as them: nothing saved or sent). The teacher gets nothing and nothing is recorded.
    if (b.action === 'test') {
      const email = lower(b.email), name = String(b.name || '').trim() || 'there';
      if (!EMAIL.test(email)) return fail('A valid email address, please');
      if (!process.env.RESEND_API_KEY) return fail('The test wasn’t sent: email isn’t set up here.', 503);
      const base = process.env.OPS_URL || new URL(req.url).origin, offs = await offeringsFor(email).catch(() => []);
      const mail = await sendOnboardingLink({ name, email, scope: scopesOf(offs[0]) }, base, { to: user.email, link: `${base}/teach?as=${encodeURIComponent(email)}` });
      if (!mail.sent) return fail(`The test wasn’t sent: ${mail.why}`, 502);
      return NextResponse.json({ ok: true, message: `A test went to ${user.email}. Its button opens ${name.split(' ')[0]}’s onboarding as a preview; ${name.split(' ')[0]} got nothing.` });
    }

    // Their bio and headshot, written by staff before they onboard (Dec 18 2026): the Teachers tab row, made if they have none. The teacher
    // then sees it as "We have you on file" and confirms or changes it. A profile live on the website changes there too, so it asks first.
    if (b.action === 'profile') {
      const email = lower(b.email);
      if (!EMAIL.test(email)) return fail('A valid email address, please');
      const f = { name: String(b.name || '').trim().slice(0, 120), role: String(b.role || '').trim().slice(0, 200), bio: String(b.bio || '').replace(/\r/g, '').trim().slice(0, 2000), photo_url: String(b.photo_url || '').trim().slice(0, 500) };
      if (!f.name) return fail('Their name, please');
      if (f.photo_url && !/^https?:\/\//.test(f.photo_url)) return fail('The headshot needs to be a web address (https://…)');
      const t = await readPlain('Teachers'), row = t.rows.find(r => lower(r.values.email) === email), now = todayET();
      if (row) {
        const v = row.values;
        if (lower(v.status) === 'approved' && (f.bio !== v.bio || f.name !== v.name) && !b.confirm) return NextResponse.json({ error: 'Their profile is live on the website, so saving changes it there straight away. Please confirm.', needConfirm: true }, { status: 400 });
        const ch = { name: f.name, role: f.role, bio: f.bio, photo_url: f.photo_url, updated_on: now, ...(f.bio !== v.bio ? { bio_updated_on: now } : {}), ...(lower(v.status) === 'approved' && f.bio !== v.bio ? { live_bio: f.bio } : {}), ...(lower(v.status) === 'approved' && f.photo_url !== v.photo_url ? { live_photo_url: f.photo_url } : {}) };
        await updatePlain('Teachers', row.row, ch, { before: Object.fromEntries(['name', 'role', 'bio', 'photo_url'].map(k => [k, b.before?.[k] ?? v[k]])), who });
      } else await addPlain('Teachers', { email, ...f, status: 'on file', updated_on: now, bio_updated_on: f.bio ? now : '' }, { who });
      refreshSite();
      return NextResponse.json({ ok: true, message: `Saved to ${f.name.split(' ')[0]}’s profile. In onboarding they’ll see it and confirm it, or change it.` });
    }

    // One offering's onboarding (Dec 18 2026): the program name they see, a page the offering already has (the course page steps are then
    // skipped), Circle on or off (off: they teach on Zoom), and what they don't owe (no task is made, no reminder or slides request asks for it)
    if (b.action === 'offering') {
      const email = lower(b.email);
      const o = (await offeringsFor(email, { fresh: true })).find(x => x.key === b.offering);
      if (!o) return fail('That offering isn’t on this teacher’s schedule');
      // Just for this teacher (Dec 19 2026): the program name, what they owe, Zoom and Circle, on their Teachers row; reset: back to the program's
      if (b.just || b.reset) {
        const own = {};
        if (!b.reset) {
          if (b.program !== undefined) own.program = String(b.program || '');
          if (b.drop !== undefined) own.drop = Array.isArray(b.drop) ? b.drop : [];
          if (b.zoom !== undefined) own.zoom = b.zoom === false ? 'off' : '';
          if (b.circle !== undefined) own.circle = b.circle === false ? 'off' : b.circle === true ? 'on' : '';
        }
        const r = await putOwn(email, String(b.name || '').trim().slice(0, 120), o.key, mine => {
          const keep = Object.fromEntries(Object.entries(mine).filter(([k]) => !OWN_KEYS.includes(k)));
          return b.reset ? keep : { ...keep, ...own };
        }, b.offerRaw, who);
        if (r) return r;
        refreshSite();
        const first = (String(b.name || '').trim() || 'their').split(' ')[0];
        return NextResponse.json({ ok: true, message: b.reset ? `${first === 'their' ? 'They' : first} now follow${first === 'their' ? '' : 's'} the settings for ${o.whole || o.title} again.` : `Saved just for ${first === 'their' ? 'them' : first} in ${o.whole || o.title}. Everyone else teaching in it keeps the program’s settings. The preview shows it now; their tasks follow from tomorrow morning’s run.` });
      }
      const url = String(b.page_url || '').trim();
      if (url && !/^https?:\/\/\S+$/.test(url)) return fail('The page link needs to be a web address (https://…)');
      const drop = (Array.isArray(b.drop) ? b.drop : []).map(x => String(x).replace(/\|/g, '/').trim()).filter(Boolean).slice(0, 30);
      // Teaching space (Dec 19 2026): the Zoom link (off: not shown to them), and a Circle space ('on' for a track that doesn't use Circle by default)
      const circle = b.circle === false ? 'off' : b.circle === true && !usesCircle(o.track) ? 'on' : '';
      // Course or session (a talk inside a larger program gives only its title and description), and the title options for one with none yet
      const mode = ['course', 'session'].includes(b.mode) ? (b.mode === (o.whole ? 'session' : 'course') ? '' : b.mode) : '';
      const titles = String(b.titles || '').split('\n').map(x => x.trim()).filter(Boolean).slice(0, 40).join('\n');
      const fields = { onb_program: String(b.program || '').trim().slice(0, 80), onb_page_url: url.slice(0, 300), onb_circle: circle, onb_zoom: b.zoom === false ? 'off' : '', onb_drop: drop.join(' | '), onb_mode: mode, onb_titles: titles, ...(b.promo === undefined ? {} : { onb_promo: b.promo === false ? 'off' : '' }) };
      await ensureColumns(PAGES, ['onb_drop', 'onb_program', 'onb_page_url', 'onb_circle', 'onb_zoom', 'onb_mode', 'onb_titles', 'onb_promo']);
      const t = await readPlain(PAGES), row = t.rows.find(r => r.values.offering === o.key);
      const before = Object.fromEntries(Object.keys(fields).filter(k => b.before && k in b.before).map(k => [k, String(b.before[k] ?? '')]));
      if (row) await updatePlain(PAGES, row.row, fields, { before, who });
      else await addPlain(PAGES, { offering: o.key, track: o.track, teacher_emails: email, status: 'draft', ...fields }, { who });
      // This teacher had their own settings: saving for everyone puts them back on the program's (their teaching assignment stays)
      const prof = (await readPlain('Teachers').catch(() => ({ rows: [] }))).rows.find(r => lower(r.values.email) === email);
      if (hasOwn(parseOffers(prof?.values.onb_offer)[o.key])) await putOwn(email, '', o.key, mine => Object.fromEntries(Object.entries(mine).filter(([k]) => !OWN_KEYS.includes(k))), undefined, who);
      refreshSite();
      const many = (await loadCalendar().catch(() => [])).filter(e => (e.series || e.id) === o.key).flatMap(e => emailsOf(e));
      const others = new Set(many.map(lower)).size - 1;
      return NextResponse.json({ ok: true, message: `Saved for ${o.whole || o.title}${others > 0 ? `, so it holds for all ${others + 1} teachers on it` : ''}. The preview shows it now; their tasks follow from tomorrow morning’s run.` });
    }

    // What this onboarding is about (Dec 19 2026, Jake: "itemize what Mary is signed up for as a tickable set of choices"): on: the offering keys
    // ticked; the rest are left out of her onboarding (hide on her Teachers row). She still teaches them and gets their reminders.
    if (b.action === 'pick') {
      const email = lower(b.email);
      if (!EMAIL.test(email)) return fail('A valid email address, please');
      const offs = await offeringsFor(email, { fresh: true }), on = new Set(Array.isArray(b.on) ? b.on : []);
      if (!offs.some(o => on.has(o.key)) && offs.length) return fail('Tick at least one thing for their onboarding');
      await ensureColumns('Teachers', ['onb_offer']);
      const t = await readPlain('Teachers'), row = t.rows.find(r => lower(r.values.email) === email), name = String(b.name || '').trim().slice(0, 120);
      const cur = parseOffers(row?.values.onb_offer), out = { ...cur };
      for (const o of offs) {
        const next = cleanOffer({ ...(cur[o.key] || {}), hide: !on.has(o.key) });
        if (!on.has(o.key)) next.hide = true; else delete next.hide;
        if (Object.keys(next).length) out[o.key] = next; else delete out[o.key];
      }
      const text = Object.keys(out).length ? JSON.stringify(out) : '';
      if (row) await updatePlain('Teachers', row.row, { onb_offer: text, ...(row.values.name || !name ? {} : { name }) }, { before: { onb_offer: String(b.offerRaw ?? '') }, who });
      else if (text) { if (!name) return fail('Their name, please'); await addPlain('Teachers', { email, name, onb_offer: text, updated_on: todayET() }, { who }); }
      refreshSite();
      const n = offs.filter(o => on.has(o.key)).length;
      return NextResponse.json({ ok: true, message: `Their onboarding is now about ${n} of the ${offs.length} thing${offs.length === 1 ? '' : 's'} they’re on. They still get reminders for all of them.` });
    }

    // One item or several (Dec 19 2026): join: these offerings are one request (a workshop in two sessions); apart: each its own item
    if (b.action === 'group') {
      const email = lower(b.email);
      if (!EMAIL.test(email)) return fail('A valid email address, please');
      const mine = await offeringsFor(email, { fresh: true }), keys = (Array.isArray(b.keys) ? b.keys : []).filter(k => mine.some(x => x.key === k));
      if (!keys.length || (b.mode === 'join' && keys.length < 2)) return fail(b.mode === 'join' ? 'Choose two or more to put together' : 'Nothing to separate');
      let raw = b.offerRaw;
      for (const k of keys) {
        const r = await putOwn(email, String(b.name || '').trim().slice(0, 120), k, cur => {
          const { join, apart, ...rest } = cur;
          return b.mode === 'join' ? { ...rest, join: keys[0] } : { ...rest, apart: true };
        }, raw, who);
        if (r) return r;
        raw = undefined;
      }
      refreshSite();
      const names = keys.map(k => { const x = mine.find(y => y.key === k); return x.whole ? `${x.talk || x.title} (${x.whole})` : x.title; });
      return NextResponse.json({ ok: true, message: b.mode === 'join' ? `Put together as one: ${names.join(' and ')}. One form now covers them.` : `Separated: ${names.join(', ')} each have their own form now.` });
    }

    // One offering as a single request (Dec 19 2026): its title and description for them (their teaching assignment, filled in from what's there
    // already), the program name they see, what they owe and the documents to read, all just for this teacher
    // offerings: every key of the item (one workshop in two sessions is one item), saved alike
    if (b.action === 'item') {
      const email = lower(b.email);
      if (!EMAIL.test(email)) return fail('A valid email address, please');
      const mine = await offeringsFor(email, { fresh: true }), keys = Array.isArray(b.offerings) && b.offerings.length ? b.offerings : [b.offering];
      const offs = keys.map(k => mine.find(x => x.key === k));
      if (offs.some(x => !x)) return fail('That isn’t on this teacher’s schedule');
      const o = offs[0];
      const docs = Array.isArray(b.docs) ? b.docs : [];
      if (docs.some(d => !/^https:\/\/[a-z0-9.-]+\.public\.blob\.vercel-storage\.com\//i.test(String(d?.url || '')))) return fail('Upload documents here rather than pasting links');
      let raw = b.offerRaw;
      for (const x of offs) {
        const r = await putOwn(email, String(b.name || '').trim().slice(0, 120), x.key, cur => {
          const keep = Object.fromEntries(Object.entries(cur).filter(([k]) => !['summary', 'description', 'docs', 'program', 'drop'].includes(k)));
          return { ...keep, summary: b.title, description: b.description, docs, program: String(b.program || ''), ...(Array.isArray(b.drop) ? { drop: b.drop } : {}) };
        }, raw, who);
        if (r) return r;
        raw = undefined;   // checked once, on the first; the rest follow in the same save
      }
      refreshSite();
      const first = (String(b.name || '').trim() || 'them').split(' ')[0], n = docs.length;
      return NextResponse.json({ ok: true, message: `Saved for ${first}: ${String(b.title || '').trim() || o.talk || o.title}${n ? `, with ${n} document${n === 1 ? '' : 's'} to read` : ''}. Only ${first} sees this; everyone else teaching in it is unchanged.` });
    }


    // Promotion (Dec 19 2026): the picture groups (heading, description, pictures), the wording versions, and whether any of it is offered.
    // Saved for the offering, so they hold for everyone teaching in its program. sets: [{ title, text, ids }]; words: [{ label, text }]
    if (b.action === 'promo') {
      const email = lower(b.email);
      const o = (await offeringsFor(email, { fresh: true })).find(x => x.key === b.offering);
      if (!o) return fail('That offering isn’t on this teacher’s schedule');
      const { parseSets, parseWords } = await import('@/lib/ops/promoimages');
      const sets = parseSets(JSON.stringify(Array.isArray(b.sets) ? b.sets : [])) || [];
      const words = parseWords(JSON.stringify(Array.isArray(b.words) ? b.words : [])) || [];
      const fields = { onb_promo_sets: JSON.stringify(sets.filter(g => g.ids.length || g.title || g.text)), onb_promo_words: words.length ? JSON.stringify(words) : '', onb_promo: b.on === false ? 'off' : '' };
      await ensureColumns(PAGES, ['onb_promo', 'onb_promo_sets', 'onb_promo_words']);
      const t = await readPlain(PAGES), row = t.rows.find(r => r.values.offering === o.key);
      if (row) await updatePlain(PAGES, row.row, fields, { before: { onb_promo_sets: String(b.before ?? row.values.onb_promo_sets ?? '') }, who });
      else await addPlain(PAGES, { offering: o.key, track: o.track, teacher_emails: email, status: 'draft', ...fields }, { who });
      refreshSite();
      const n = sets.reduce((k, g) => k + g.ids.length, 0), pl = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
      return NextResponse.json({ ok: true, message: b.on === false ? `Saved: nothing to promote with is offered for ${o.whole || o.title}.` : `Saved for ${o.whole || o.title}: ${pl(n, 'picture')} in ${pl(sets.length, 'group')} and ${pl(words.length, 'version')} of wording, for everyone teaching in it.` });
    }

    // The steps of the standard onboarding left out for this teacher (Dec 18 2026, the editor view): saved on their Teachers row
    // (made if they have none, with their name), so their own onboarding, the finish check and the daily task job all leave them out
    // New or returning (Dec 19 2026): staff say which, when what we hold doesn't tell. value: 'new', 'returning', or '' to work it out again
    if (b.action === 'returning') {
      const email = lower(b.email), name = String(b.name || '').trim().slice(0, 120), value = ['new', 'returning'].includes(b.value) ? b.value : '';
      if (!EMAIL.test(email)) return fail('A valid email address, please');
      await ensureColumns('Teachers', ['onb_returning']);
      const t = await readPlain('Teachers'), row = t.rows.find(r => lower(r.values.email) === email);
      if (row) await updatePlain('Teachers', row.row, { onb_returning: value, ...(row.values.name || !name ? {} : { name }) }, { before: { onb_returning: String(row.values.onb_returning ?? '') }, who });
      else { if (!name) return fail('Their name, please'); await addPlain('Teachers', { email, name, onb_returning: value, updated_on: todayET() }, { who }); }
      refreshSite();
      const first = (name || row?.values.name || 'They').split(' ')[0];
      return NextResponse.json({ ok: true, message: value ? `Saved: ${first} is ${value === 'new' ? 'new to teaching with us' : 'a returning teacher'}. Their welcome says so.` : `Saved: worked out from what we hold for ${first}.` });
    }

    // Save onboarding (Dec 19 2026): the editor as it stands for this teacher, to come back to: wording changes not yet put live (the general
    // words and each program's own, only where they differ from what's saved) and the step that was open. Kept on their Teachers row
    // (onb_draft, JSON; a row is made if they have none). Nothing goes live and nothing is sent. draft: null clears it (after sending).
    if (b.action === 'draft') {
      const email = lower(b.email), name = String(b.name || '').trim().slice(0, 120);
      if (!EMAIL.test(email)) return fail('A valid email address, please');
      const dr = b.draft && typeof b.draft === 'object' ? b.draft : null;
      const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
      const strs = o => Object.fromEntries(Object.entries(obj(o)).filter(([k, v]) => typeof v === 'string' && k.length < 80).map(([k, v]) => [k, v.slice(0, 5000)]));
      const text = dr ? JSON.stringify({ copy: strs(dr.copy), by: Object.fromEntries(Object.entries(obj(dr.by)).slice(0, 20).map(([sc, o]) => [String(sc).slice(0, 80), strs(o)])),
        sel: String(dr.sel || '').slice(0, 20), at: new Date().toISOString(), who }) : '';
      if (text.length > 45000) return fail('That’s too much unsaved wording to keep. Save some of the words live first.');
      await ensureColumns('Teachers', ['onb_draft']);
      const t = await readPlain('Teachers'), row = t.rows.find(r => lower(r.values.email) === email);
      if (row) { if (String(row.values.onb_draft || '') !== text) await updatePlain('Teachers', row.row, { onb_draft: text, ...(row.values.name || !name ? {} : { name }) }, { before: { onb_draft: String(row.values.onb_draft || '') }, who }); }
      else if (text) { if (!name) return fail('Their name, please'); await addPlain('Teachers', { email, name, onb_draft: text, updated_on: todayET() }, { who }); }
      refreshSite();
      const first = (name || 'their').split(' ')[0];
      return NextResponse.json({ ok: true, at: dr ? JSON.parse(text).at : '', message: dr ? `Saved ${first === 'their' ? 'their' : `${first}’s`} onboarding as it is. Nothing went live and nothing was sent; open it again any time to pick up where you left off.` : 'Cleared.' });
    }

    // Terms for a talk (Dec 19 2026): the fee, the length and whether there's a Q&A, which a teacher giving a talk inside a program confirms
    // instead of the full agreement. Kept on their Teachers row (onb_terms, JSON keyed by the talk's offering). all: the same terms for
    // everyone teaching in the program (each on their own row); before: the onb_terms text the editor showed, for the conflict check.
    if (b.action === 'terms') {
      const email = lower(b.email), name = String(b.name || '').trim().slice(0, 120);
      if (!EMAIL.test(email)) return fail('A valid email address, please');
      const o = (await offeringsFor(email, { fresh: true })).find(x => x.key === b.offering);
      if (!o) return fail('That isn’t on this teacher’s schedule');
      const { cleanTerms, parseTerms, termsReady } = await import('@/lib/ops/talkterms');
      const terms = cleanTerms(b.terms || {});
      if (b.terms?.fee && !terms.fee) return fail('The fee should be a number, like 300');
      await ensureColumns('Teachers', ['onb_terms']);
      const t = await readPlain('Teachers');
      const put = async (em, nm, before) => {
        const row = t.rows.find(r => lower(r.values.email) === em), cur = parseTerms(row?.values.onb_terms);
        const text = JSON.stringify({ ...cur, [o.key]: terms });
        if (row) { await updatePlain('Teachers', row.row, { onb_terms: text, ...(row.values.name || !nm ? {} : { name: nm }) }, { before: { onb_terms: String(before ?? row.values.onb_terms ?? '') }, who }); return true; }
        if (!nm) return false;
        await addPlain('Teachers', { email: em, name: nm, onb_terms: text, updated_on: todayET() }, { who }); return true;
      };
      // A talk inside a program (confirmed instead of the agreement) or another offering (its fee and session length go into the agreement)
      const talk = (o.mode || (o.whole ? 'session' : 'course')) === 'session';
      const say = `${terms.fee ? `$${terms.fee} ${terms.unit === 'session' ? 'per session' : talk ? 'for the talk' : 'for the whole offering'}` : 'no fee yet'}, ${terms.minutes ? `${terms.minutes} minutes` : 'no length yet'}, ${terms.qa ? `with ${terms.qa_minutes || '?'} minutes of Q&A` : 'no Q&A'}`;
      const ready = termsReady(terms) || !talk ? '' : ' They can’t confirm until the fee and the length are set (and how long the Q&A is, if there is one).';
      if (b.all && o.series) {
        const cal = await loadCalendar({ fresh: true }), people = new Map();
        for (const e of cal.filter(e => e.series === o.series && (e.end_date || e.date) >= todayET())) {
          const ems = emailsOf(e).map(lower), ns = String(e.teachers || '').split(/,|&|\band\b/).map(x => x.trim()).filter(Boolean);
          for (const em of ems) if (!people.has(em) || (!people.get(em) && ems.length === 1 && ns.length === 1)) people.set(em, ems.length === 1 && ns.length === 1 ? ns[0] : '');
        }
        if (!people.has(email)) people.set(email, name);
        let done = 0; const missed = [];
        for (const [em, nm] of people) (await put(em, em === email ? (name || nm) : nm, em === email ? b.before : undefined)) ? done++ : missed.push(em);
        refreshSite();
        return NextResponse.json({ ok: true, message: `Saved for ${done} teacher${done === 1 ? '' : 's'} in ${o.whole || o.title}: ${say}.${ready}${missed.length ? ` Not set for ${missed.join(', ')} (no name to file them under yet: open their onboarding once).` : ''}` });
      }
      if (!(await put(email, name, b.before))) return fail('Their name, please');
      refreshSite();
      return NextResponse.json({ ok: true, message: `Saved ${(name || 'their').split(' ')[0]}’s terms: ${say}.${ready}` });
    }

    // program: a series key, to set the same steps for everyone teaching in it (Dec 19 2026: "apply to all invitations for Meditation Resolution
    // 2027"): each of them gets exactly this list, the rest of their onboarding unchanged
    if (b.action === 'skip') {
      const email = lower(b.email), name = String(b.name || '').trim().slice(0, 120);
      if (!EMAIL.test(email)) return fail('A valid email address, please');
      const skip = [...new Set((Array.isArray(b.skip) ? b.skip : []).map(lower))].filter(k => SKIPPABLE.includes(k)), text = skip.join(' | ');
      await ensureColumns('Teachers', ['onb_skip']);
      const t = await readPlain('Teachers');
      const put = async (em, nm, before) => {
        const row = t.rows.find(r => lower(r.values.email) === em);
        if (row) { if (lower(row.values.onb_skip) !== lower(text)) await updatePlain('Teachers', row.row, { onb_skip: text, ...(row.values.name || !nm ? {} : { name: nm }) }, { before: { onb_skip: String(before ?? row.values.onb_skip ?? '') }, who }); return true; }
        if (!nm) return false;
        await addPlain('Teachers', { email: em, name: nm, onb_skip: text, updated_on: todayET() }, { who }); return true;
      };
      if (b.program) {
        const key = String(b.program), cal = await loadCalendar({ fresh: true });
        const evs = cal.filter(e => (e.series || e.id) === key || e.series === key), people = new Map();
        // each teacher's name from the session they alone are on, else their Teachers row (needed only for someone with no row yet)
        for (const e of evs) { const ems = emailsOf(e).map(lower), ns = String(e.teachers || '').split(/,|&|\band\b/).map(x => x.trim()).filter(Boolean); for (const em of ems) if (!people.has(em) || (!people.get(em) && ems.length === 1 && ns.length === 1)) people.set(em, ems.length === 1 && ns.length === 1 ? ns[0] : ''); }
        if (!people.has(email)) people.set(email, name);
        let done = 0, missed = [];
        for (const [em, nm] of people) (await put(em, em === email ? (name || nm) : nm, em === email ? b.before : undefined)) ? done++ : missed.push(em);
        refreshSite();
        return NextResponse.json({ ok: true, message: `Saved for ${done} teacher${done === 1 ? '' : 's'} in ${String(b.programName || key)}: ${skip.length ? `${skip.length} step${skip.length === 1 ? '' : 's'} left out` : 'every step'}.${missed.length ? ` Not set for ${missed.join(', ')} (no name to file them under yet: open their onboarding once).` : ''}` });
      }
      if (!(await put(email, name, b.before))) return fail('Their name, please');
      refreshSite();
      const first = (name || 'They').split(' ')[0];
      return NextResponse.json({ ok: true, message: skip.length ? `Saved. ${first}’s onboarding leaves out ${skip.length} step${skip.length === 1 ? '' : 's'}.` : `Saved. ${first} gets every step.` });
    }

    if (b.action === 'prefill') {
      const email = lower(b.email);
      const o = (await offeringsFor(email, { fresh: true })).find(x => x.key === b.offering);
      if (!o) return fail('That offering isn’t on this teacher’s schedule');
      const fields = Object.fromEntries(PREFILL.map(k => [k, String(b.fields?.[k] ?? '').replace(/\r/g, '').trim().slice(0, k === 'summary' || k === 'explore' || k === 'audience' ? 2000 : 200)]));
      const t = await readPlain(PAGES);
      const row = t.rows.find(r => r.values.offering === o.key);
      if (row && ['submitted', 'published'].includes(lower(row.values.status))) return fail('The teacher has already sent this course page. Change it in People → Bios to review instead.');
      // Conflict check: what the panel showed must still be what's saved
      const before = Object.fromEntries(PREFILL.filter(k => b.before && k in b.before).map(k => [k, String(b.before[k] ?? '')]));
      const emails = [...new Set([...String(row?.values.teacher_emails || '').split(/[\s,]+/).filter(Boolean), email])].join(', ');
      if (row) await updatePlain(PAGES, row.row, { ...fields, teacher_emails: emails, status: row.values.status || 'draft' }, { before, who });
      else await addPlain(PAGES, { offering: o.key, track: o.track, ...fields, teacher_emails: emails, status: 'draft' }, { who });
      refreshSite();
      return NextResponse.json({ ok: true, message: 'Saved. The teacher will find it filled in, and can change it.' });
    }

    // The emails they'll get, as they'll get them (Preview › Emails), in the words being edited (copy/by, saved or not)
    if (b.action === 'mails') {
      const email = lower(b.email); if (!EMAIL.test(email)) return fail('A valid email address, please');
      const data = await onboardingData(email, { actingAs: email });
      if (b.copy && typeof b.copy === 'object') data.copy = b.copy;
      if (b.by && typeof b.by === 'object') data.copyBy = b.by;
      const { onboardingMails } = await import('@/lib/ops/onboardmails');
      return NextResponse.json({ mails: onboardingMails(data, { base: process.env.OPS_URL || new URL(req.url).origin, name: String(b.name || '') }) });
    }

    // "They've already confirmed" (Dec 19 2026): their yes recorded in Teacher Outreach, whether or not they finish onboarding
    if (b.action === 'confirm') {
      const email = lower(b.email), name = String(b.name || '').trim();
      if (!EMAIL.test(email)) return fail('A valid email address, please');
      if (!name) return fail('Their name, please');
      const offs = await offeringsFor(email, { fresh: true }).catch(() => []);
      const r = await confirmTeacher(email, { name, offs, who });
      refreshSite();
      const first = name.split(' ')[0];
      return NextResponse.json({ ok: true, message: `${r.already ? `${first} was already marked as confirmed.` : `Recorded: ${first} has confirmed.`} Their reminders go a week before, the day before and the day of each session, whether or not they finish onboarding.` });
    }

    if (b.action === 'send') {
      const email = lower(b.email), name = String(b.name || '').trim();
      if (!EMAIL.test(email)) return fail('A valid email address, please');
      if (!name) return fail('Their name, please (it starts the email)');
      // Who it goes from: the team mailbox or Jacob's or Floss's own Gmail (replies come back to them, and onto their conversation here)
      const { inviteSenders, gmailConfigured } = await import('@/lib/ops/gmail');
      const senders = inviteSenders(), fromEmail = lower(b.from), found = fromEmail ? senders.find(x => x.email === fromEmail) : null;
      // From the team mailbox, it can appear to be from Embodied Philosophy or from the person sending it; the address stays the team's
      const from = found?.team ? { ...found, name: teamNamesFor(user).includes(String(b.fromName || '')) ? String(b.fromName) : 'Embodied Philosophy' } : found;
      if (fromEmail && !from) return fail('That address can’t send from here. Choose another.');
      if (!from && !process.env.RESEND_API_KEY) return fail('The invitation wasn’t sent: email isn’t set up here. Nothing was changed.', 503);
      const team = (await teamRows()).find(r => r.email === email);
      if (!team?.active) await addPerson({ name, email, type: 'teacher' }, user);
      const base = process.env.OPS_URL || new URL(req.url).origin;
      const offs = await offeringsFor(email).catch(() => []);
      // Their conversation in Teacher Outreach (made as a yes recorded by the team if they have none), so their reply lands on it
      const conv = offs.length ? await conversationFor(email, { confirm: true, name, offs, who }).catch(e => { console.error('The conversation for onboarding failed', e.message); return null; }) : await conversationFor(email).catch(() => null);
      const { loadMessages, addMessage } = await import('@/lib/ops/inbox');
      const box = from ? (from.team ? 'team' : from.email) : '';
      const last = conv && from ? [...(await loadMessages({ light: false })).filter(m => m.thread === `inv:${conv.id}` && (m.ref || m.gthread) && (m.from_box || 'team') === box)].sort((x, y) => String(x.at).localeCompare(y.at)).at(-1) : null;
      const mail = await sendOnboardingLink({ name, email, scope: scopesOf(offs[0]) }, base, { from: from && gmailConfigured() ? from : null, prior: { threadId: last?.gthread || '', inReplyTo: last?.ref || '' } });
      if (!mail.sent) return fail(`The invitation wasn’t sent: ${mail.why}`, 502);
      let t = await readPlain(SENDS).catch(() => null);
      if (!t) await createTab(SENDS, ['email', 'name', 'sent_at', 'sent_by'], [], { who });
      await addPlain(SENDS, { email, name, sent_at: new Date().toISOString(), sent_by: who }, { who }).catch(e => console.error('Recording the send failed', e.message));
      // On their conversation: the invitation as it went, and (sent from Jacob's or Floss's Gmail) that conversation now carries on from there
      if (conv) {
        const g = mail.gmail, via = g ? `onboarding invitation, sent from ${g.box === 'team' ? 'team@' : g.box}` : 'onboarding invitation, sent from EP Admin (replies go to team@)';
        await addMessage({ thread: `inv:${conv.id}`, dir: 'out', author: who, to: email, body: `${mail.mail.subject}\n\n${mail.mail.text}`, via, ...(g ? { ext_id: g.id, ref: g.ref, gthread: g.threadId, from_box: g.box } : {}) }, who)
          .catch(e => console.error('Adding the invitation to the conversation failed', e.message));
        if (g && g.box !== 'team' && lower(conv.sent_from) !== g.box && conv.row) await updatePlain(INVITES, conv.row, { sent_from: g.box }, { before: { sent_from: String(conv.sent_from || '') }, who }).catch(e => console.error('Setting the conversation’s sender failed', e.message));
      }
      const where = mail.gmail ? (mail.gmail.box === 'team' ? 'team@' : `${mail.gmail.box}’s inbox`) : 'team@';
      return NextResponse.json({ ok: true, message: `Onboarding invitation sent to ${name} (${email}). A reply goes to ${where} and onto their conversation in Teacher Outreach.${team?.active ? '' : ' They were added to the Team tab as a teacher so they can sign in.'}` });
    }
    return fail('Unknown action');
  } catch (e) {
    if (e instanceof ConflictError) return fail('Someone else changed this since you opened it. Reload and try again.', 409);
    console.error('Onboarding action failed', b.action, e.message);
    return fail(/^Sheets|^Google/.test(e.message) ? 'Could not save. Try again shortly.' : e.message, 502);
  }
}

// Before you send: what this teacher's onboarding will do, checked against what it needs. [state, text, link?]
// state: ok (works) · warn (something will go wrong or be missing; fix it first) · info (good to know, nothing to fix)
async function readyChecks(data, team) {
  const out = [], first = String(data.onFile?.name || data.nameGuess || '').split(' ')[0] || 'They';
  const { gmailConfigured } = await import('@/lib/ops/gmail');
  out.push(gmailConfigured() ? ['ok', 'Email is set up: choose who the invitation goes from under Send (the team, Jacob or Floss). Their reply comes back to that inbox and onto their conversation in Teacher Outreach. The sign-in link is good for 7 days.']
    : process.env.RESEND_API_KEY ? ['ok', 'Email is set up: the invitation goes from EP Admin, with a sign-in link good for 7 days. A reply goes to team@.']
    : ['warn', 'Email isn’t set up here, so Send will refuse and nothing will go out.']);
  out.push(team?.active ? ['ok', `${first} is on the Team tab, so the link signs them straight in.`]
    : ['info', 'Sending adds them to the Team tab as a teacher, so the link can sign them in.']);
  const offs = data.offerings || [];
  out.push(offs.length ? ['ok', `On ${offs.length} upcoming offering${offs.length === 1 ? '' : 's'}: ${offs.map(o => o.title).join(' · ')}.`]
    : ['warn', 'Not on any upcoming session, so they’d see only Welcome, Bio and the tour. Add them in Program Design first.', '/ops/programs']);
  const ag = data.agreement?.status;
  if (data.agreement?.kind === 'talk') out.push(ag === 'signed' ? ['ok', 'They’ve confirmed the terms for their talk, so that step is skipped.']
    : data.agreement.ready ? ['ok', 'They’ll confirm the terms for their talk (fee, length, Q&A) instead of the full agreement.']
    : ['warn', 'The terms for their talk aren’t complete: set the fee and the length (and the Q&A’s length, if there is one) in the Agreement step. Until then they can finish onboarding but not confirm.']);
  else if (ag === 'needed' && (data.agreement.terms || []).some(t => !t.terms.fee)) {
    const no = data.agreement.terms.filter(t => !t.terms.fee).map(t => t.title);
    out.push(['warn', `They’ll sign the General Teaching Agreement in onboarding, but no fee is set for ${no.join(' · ')}, so it reads “as agreed with EP in writing” there. Set it in the Agreement step.`]);
  } else out.push(ag === 'needed' ? ['info', `They haven’t signed an agreement, so they’ll sign the General Teaching Agreement in onboarding, with the fee and session length for each offering (Jacob countersigns automatically).`]
    : ag === 'signed' ? ['ok', 'Agreement already signed, so that step is skipped.']
    : data.agreement?.why === 'error' ? ['warn', 'Couldn’t check whether they’ve signed an agreement. Reopen before you send.']
    : ['info', 'No agreement step: they’re staff, or there’s no General Teaching Agreement switched on.']);
  const f = data.filed || {}, src = s => s === 'website' ? 'from the website’s Teachers page' : 'from their profile';
  out.push(f.bio ? ['ok', `Bio on file ${src(f.bio)}${f.updated ? `, last updated ${f.updated}` : ''}. They’re asked to confirm it, and can change it.`]
    : ['info', 'No bio on file, so they’ll write one (60–100 words).']);
  out.push(f.photo ? ['ok', `Headshot on file ${src(f.photo)}. They can keep it or upload a new one.`]
    : ['info', 'No headshot on file, so they’ll be asked for one.']);
  for (const o of offs) {
    if (o.pageUrl) out.push(['ok', `${o.title}: its page is ${o.pageUrl}, so the course page steps are skipped.`]);
    if (o.dropped?.length) out.push(['info', `${o.title}: taken out for them: ${o.dropped.join(', ')}.`]);
    // Promo images for them to share with their own audience
    if (!(data.skip || []).includes('promote') && o.promoOn) out.push(['ok', `${o.title}: Promotion offers ${o.promo.length} picture${o.promo.length === 1 ? '' : 's'} and ${o.promoWords.length} version${o.promoWords.length === 1 ? '' : 's'} of wording${o.promoWordsSaved ? '' : ' (proposed; edit them in the Promotion step)'}.`]);
    // Teaching space: the Zoom link for each session, and their Circle space
    if (o.zoom) {
      const none = (o.sessions || []).filter(x => !x.zoom_link);
      out.push(!none.length ? ['ok', `${o.title}: Teaching space shows their Zoom link.`]
        : ['info', `${o.title}: no Zoom link yet for ${none.length === (o.sessions || []).length ? 'its sessions' : `${none.length} of its sessions`}. They’re told it will be on their dashboard and in their reminders once it’s made.`]);
    }
    if (!o.zoom && !o.circle) out.push(['info', `${o.title}: no Zoom link or Circle space is shown to them in onboarding.`]);
    else if (o.circleTrack && !o.circle) out.push(['ok', `${o.title}: no Circle space; they teach on Zoom.`]);
    const sent = ['submitted', 'published'].includes(lower(o.page?.status));
    if (sent) { out.push(['ok', `${o.title}: course page already sent, so its two steps are skipped.`]); continue; }
    if (o.pageUrl && !o.deliverables?.length) { out.push(['ok', `${o.title}: nothing for them to send ahead; they just join on Zoom.`]); continue; }
    out.push(o.deliverables?.length ? ['ok', `${o.title}: ${o.deliverables.length} thing${o.deliverables.length === 1 ? '' : 's'} they’ll owe (${o.deliverables.map(d => d.task).join(', ')}).`]
      : ['warn', `${o.title}: no teacher deliverables for the ${o.track} track, so their dashboard will be empty. Add rows assigned to Teacher in Task Templates.`, '/ops/settings?view=templates&s=templates']);
    if (o.circle) {
      const groups = await circleGroupsFor(o.key).catch(() => []), where = groups.length || o.page?.circle_space_id || process.env[`CIRCLE_SPACE_${o.track}`];
      out.push(!circleConfigured() ? ['warn', `${o.title}: Circle isn’t connected here, so the Circle step will tell them the team will add them.`]
        : where ? ['ok', `${o.title}: the Circle step gives them access to their course space.`]
        : ['warn', `${o.title}: no Circle space or access group is set for it, so the Circle step can’t give them access. Set up the course in Circle first.`]);
    }
  }
  // Program Design › Step 3 also tracks these for a whole program; they aren't asked for on the onboarding screens
  if (offs.some(o => o.sessions?.length > 1)) out.push(['info', 'Program Design › Step 3 also tracks Gusto payment details, module titles, mood-board images and readings for a whole program. Those aren’t on these screens: module titles go in their dashboard, the rest is asked for by email.']);
  const named = Object.fromEntries(offs.flatMap(o => [[o.scope, o.scopeName], [o.oscope, o.oscopeName]]));
  const scopes = [...new Set(offs.flatMap(o => [o.scope, o.oscope]).filter(Boolean))];
  out.push(scopes.some(s => data.copyBy?.[s]) ? ['info', `Some words are particular to ${scopes.filter(s => data.copyBy?.[s]).map(s => named[s] || scopeLabel(s)).join(' and ')}; they’re marked in the editor.`]
    : ['info', 'Every step uses the general wording (nothing particular to their program yet).']);
  return out;
}
