import { NextResponse } from 'next/server';
import { teacherContext } from '@/lib/ops/auth';
import { offeringsFor, loadPages, pageMode, titleOptions, profileFor, saveProfile, sessionsSent, completeTasks } from '@/lib/teach';
import { updateRows, ensureColumns } from '@/lib/ops/store';
import { refreshSite } from '@/lib/ops/refresh';
import { splitTalk, writeToPage } from '@/lib/ops/sessionpage';

export const dynamic = 'force-dynamic';
const words = s => (String(s || '').trim().match(/\S+/g) || []).length;

// "Your session" (Dec 19 2026): a teacher of a session inside a larger program (Meditation Resolution 2027) sends their session's title and
// description. It goes onto their session in the schedule (Public Title, Summary: what the website shows) and onto the program's landing page
// (the day's lecture or meditation). { as, offering, title, text }
export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  const ctx = await teacherContext(b.as);
  if (!ctx) return NextResponse.json({ error: 'Please sign in again' }, { status: 401 });
  const o = (await offeringsFor(ctx.email, { fresh: true })).find(x => x.key === b.offering);
  if (!o) return NextResponse.json({ error: 'That session isn’t on your schedule' }, { status: 404 });
  const page = (await loadPages()).find(p => p.offering === o.key);
  if (pageMode(o, page) !== 'session') return NextResponse.json({ error: 'This offering has a course page to write instead' }, { status: 400 });
  const title = String(b.title || '').trim(), text = String(b.text || '').trim();
  if (!title) return NextResponse.json({ error: titleOptions(page).length ? 'Please choose a title, or write your own.' : 'Please give your session a title.' }, { status: 400 });
  if (title.length > 120) return NextResponse.json({ error: 'Please keep the title under 120 characters.' }, { status: 400 });
  const w = words(text);
  if (w < 15 || w > 120) return NextResponse.json({ error: `Your description is ${w} words. Please keep it between 15 and 120.` }, { status: 400 });
  // Trying it out as them (Ops preview): check, save nothing
  if (ctx.actingAs) return NextResponse.json({ ok: true, preview: true });

  const one = o.sessions[0], kind = splitTalk(o.talk || o.title).kind;
  const who = `${(await profileFor(ctx.email))?.name || ctx.email} (onboarding)`;
  // The schedule: the session's title keeps the program's name and the kind of session in front ("Meditation Resolution 2027: Lecture: …")
  const full = [o.whole, kind, title].filter(Boolean).join(': ');
  if (one?.sched_id) await updateRows('details', [{ id: one.sched_id, changes: { 'Public Title': full, Summary: text } }], { who, create: true });
  // The program's landing page
  const onPage = await writeToPage({ ...o, pageUrl: page?.onb_page_url || '' }, { kind, title, text }, { name: who }).catch(e => ({ saved: false, why: e.message }));
  // Done for this session (onboarding then moves on), and the title-and-description task closed
  const prof = await profileFor(ctx.email), sent = sessionsSent(prof); sent.add(o.talk_id || o.key);
  await ensureColumns('Teachers', ['onb_sessions']);
  await saveProfile(ctx.email, { ...(prof?.name ? {} : { name: String(b.name || '').trim() }), onb_sessions: [...sent].join(' | ') });
  await completeTasks({ name: prof?.name || '', sessionIds: o.sessions.map(s => s.id), kinds: ['confirm'] }).catch(() => {});
  refreshSite();
  return NextResponse.json({ ok: true, title: full, page: onPage.saved ? onPage.slug : '', note: onPage.saved ? '' : 'The EP team will add it to the program page.' });
}
