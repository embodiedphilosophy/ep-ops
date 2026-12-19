import { NextResponse } from 'next/server';
import { teacherContext } from '@/lib/ops/auth';
import { profileFor, saveProfile, addToTeam, offeringsFor, skipsOf } from '@/lib/teach';
import { todayET } from '@/lib/events';
import { sendEmail } from '@/lib/ops/email';
import { agreementFor } from '@/lib/ops/faculty';
import { loadCopy } from '@/lib/teachcopy';
import { scopesOf } from '@/lib/teachcopy-defaults';
import { welcomeEmail } from '@/lib/ops/onboardmails';

export const dynamic = 'force-dynamic';

// Onboarding finished: mark it on the profile, add them to the Team tab, send the welcome email
export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  const ctx = await teacherContext(b.as);
  if (!ctx) return NextResponse.json({ error: 'Please sign in again' }, { status: 401 });
  if (ctx.actingAs) return NextResponse.json({ ok: true, preview: true });
  const p = await profileFor(ctx.email);
  if (!p?.name) return NextResponse.json({ error: 'Please finish your profile first.' }, { status: 400 });
  // The agreement step comes first: no finishing onboarding with the General Teaching Agreement unsigned, unless staff left that step out for them
  const ag = await agreementFor(ctx.email, await offeringsFor(ctx.email), { name: p.name }).catch(() => ({ status: 'none' }));
  // A talk whose terms Ops hasn't finished setting doesn't hold them up: they confirm once we email them (Dec 19 2026)
  if (ag.status === 'needed' && !(ag.kind === 'talk' && !ag.ready) && !skipsOf(p).includes('agreement')) return NextResponse.json({ error: ag.kind === 'talk' ? 'Please confirm the details of your talk first (the step after Welcome).' : 'Please read and sign your teaching agreement first (the Agreement step).' }, { status: 400 });
  await saveProfile(ctx.email, { onboarded_on: p.onboarded_on || todayET() });
  const team = await addToTeam({ name: p.name, email: ctx.email }).catch(e => `Team tab: ${e.message}`);
  if (!p.onboarded_on) {
    const base = process.env.OPS_URL || new URL(req.url).origin;
    const offs = await offeringsFor(ctx.email), first = p.name.split(' ')[0];
    // The words are edited in Ops (onboarding editor › emails), for every program, their program or their offering; the email is the one Ops previews
    const words = await loadCopy({ scope: scopesOf(offs[0]) }).catch(() => ({}));
    await sendEmail({ to: ctx.email, ...welcomeEmail({ first, offs, words, base }) }).catch(() => {});
  }
  return NextResponse.json({ ok: true, team });
}
