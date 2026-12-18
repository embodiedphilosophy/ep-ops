import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canEditEvents } from '@/lib/ops/nav';
import { readPlain, addPlain, updatePlain, createTab, ensureColumns, ConflictError } from '@/lib/ops/store';
import { loadCalendar } from '@/lib/calendar';
import { todayET, emailsOf } from '@/lib/events';
import { onboardingState, profileFor, offeringsFor, circleGroupsFor, SKIPPABLE } from '@/lib/teach';
import { circleConfigured } from '@/lib/circle';
import { scopeOf, scopesOf, scopeLabel } from '@/lib/teachcopy-defaults';
import { onboardingData } from '@/lib/teachdata';
import { saveCopy } from '@/lib/teachcopy';
import { teamRows, addPerson, sendOnboardingLink } from '@/lib/ops/people';
import { refreshSite } from '@/lib/ops/refresh';
import { signedEmails, generalTemplate } from '@/lib/ops/faculty';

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
      return NextResponse.json({ data, checks, found, sent: lastSent(sent, email), onTeam: !!team?.active, teamType: team?.type || '', name: data.onFile?.name || data.nameGuess || team?.name || hint });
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
      const base = !st ? '' : !st.needed ? 'Done' : st.profile ? `${st.pending.length} course page${st.pending.length === 1 ? '' : 's'} to go` : 'Not started';
      const status = toSign(p.email) ? (base === 'Done' || !base ? 'Agreement to sign' : `${base} · agreement to sign`) : base;
      return { ...p, name: prof?.name || p.name || '', status, sent: lastSent(sent, p.email) };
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
      const url = String(b.page_url || '').trim();
      if (url && !/^https?:\/\/\S+$/.test(url)) return fail('The page link needs to be a web address (https://…)');
      const drop = (Array.isArray(b.drop) ? b.drop : []).map(x => String(x).replace(/\|/g, '/').trim()).filter(Boolean).slice(0, 30);
      const fields = { onb_program: String(b.program || '').trim().slice(0, 80), onb_page_url: url.slice(0, 300), onb_circle: b.circle === false ? 'off' : '', onb_drop: drop.join(' | ') };
      await ensureColumns(PAGES, ['onb_drop', 'onb_program', 'onb_page_url', 'onb_circle']);
      const t = await readPlain(PAGES), row = t.rows.find(r => r.values.offering === o.key);
      const before = Object.fromEntries(Object.keys(fields).filter(k => b.before && k in b.before).map(k => [k, String(b.before[k] ?? '')]));
      if (row) await updatePlain(PAGES, row.row, fields, { before, who });
      else await addPlain(PAGES, { offering: o.key, track: o.track, teacher_emails: email, status: 'draft', ...fields }, { who });
      refreshSite();
      return NextResponse.json({ ok: true, message: `Saved for ${o.title}. The preview shows it now; their tasks follow from tomorrow morning’s run.` });
    }

    // The steps of the standard onboarding left out for this teacher (Dec 18 2026, the editor view): saved on their Teachers row
    // (made if they have none, with their name), so their own onboarding, the finish check and the daily task job all leave them out
    if (b.action === 'skip') {
      const email = lower(b.email), name = String(b.name || '').trim().slice(0, 120);
      if (!EMAIL.test(email)) return fail('A valid email address, please');
      const skip = [...new Set((Array.isArray(b.skip) ? b.skip : []).map(lower))].filter(k => SKIPPABLE.includes(k));
      await ensureColumns('Teachers', ['onb_skip']);
      const t = await readPlain('Teachers'), row = t.rows.find(r => lower(r.values.email) === email), text = skip.join(' | ');
      if (row) await updatePlain('Teachers', row.row, { onb_skip: text, ...(row.values.name ? {} : { name }) }, { before: { onb_skip: String(b.before ?? row.values.onb_skip ?? '') }, who });
      else { if (!name) return fail('Their name, please'); await addPlain('Teachers', { email, name, onb_skip: text, updated_on: todayET() }, { who }); }
      refreshSite();
      const first = (name || row?.values.name || 'They').split(' ')[0];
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

    if (b.action === 'send') {
      const email = lower(b.email), name = String(b.name || '').trim();
      if (!EMAIL.test(email)) return fail('A valid email address, please');
      if (!name) return fail('Their name, please (it starts the email)');
      if (!process.env.RESEND_API_KEY) return fail('The invitation wasn’t sent: email isn’t set up here. Nothing was changed.', 503);
      const team = (await teamRows()).find(r => r.email === email);
      if (!team?.active) await addPerson({ name, email, type: 'teacher' }, user);
      const base = process.env.OPS_URL || new URL(req.url).origin;
      const offs = await offeringsFor(email).catch(() => []);
      const mail = await sendOnboardingLink({ name, email, scope: scopesOf(offs[0]) }, base);
      if (!mail.sent) return fail(`The invitation wasn’t sent: ${mail.why}`, 502);
      let t = await readPlain(SENDS).catch(() => null);
      if (!t) await createTab(SENDS, ['email', 'name', 'sent_at', 'sent_by'], [], { who });
      await addPlain(SENDS, { email, name, sent_at: new Date().toISOString(), sent_by: who }, { who }).catch(e => console.error('Recording the send failed', e.message));
      return NextResponse.json({ ok: true, message: `Onboarding invitation sent to ${name} (${email}).${team?.active ? '' : ' They were added to the Team tab as a teacher so they can sign in.'}` });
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
  out.push(process.env.RESEND_API_KEY ? ['ok', 'Email is set up: the invitation goes from EP Admin, with a sign-in link good for 7 days.']
    : ['warn', 'Email isn’t set up here, so Send will refuse and nothing will go out.']);
  out.push(team?.active ? ['ok', `${first} is on the Team tab, so the link signs them straight in.`]
    : ['info', 'Sending adds them to the Team tab as a teacher, so the link can sign them in.']);
  const offs = data.offerings || [];
  out.push(offs.length ? ['ok', `On ${offs.length} upcoming offering${offs.length === 1 ? '' : 's'}: ${offs.map(o => o.title).join(' · ')}.`]
    : ['warn', 'Not on any upcoming session, so they’d see only Welcome, Bio and the tour. Add them in Program Design first.', '/ops/programs']);
  const ag = data.agreement?.status;
  out.push(ag === 'needed' ? ['info', 'They haven’t signed an agreement, so they’ll sign the General Teaching Agreement in onboarding (Jacob countersigns automatically).']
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
    if (o.circleTrack && !o.circle) out.push(['ok', `${o.title}: no Circle step; they teach on Zoom.`]);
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
  const scopes = [...new Set(offs.map(scopeOf).filter(Boolean))];
  out.push(scopes.some(s => data.copyBy?.[s]) ? ['info', `Some words are particular to ${scopes.filter(s => data.copyBy?.[s]).map(scopeLabel).join(' and ')}; they’re marked in the editor.`]
    : ['info', 'Every step uses the general wording (nothing particular to their program yet).']);
  return out;
}
