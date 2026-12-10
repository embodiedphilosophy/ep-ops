import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { currentUser, sign } from '@/lib/ops/auth';
import { authorizeUrl, configured } from '@/lib/ops/gusto';

// Payroll › Settings › Connect Gusto (directors): off to Gusto's sign-in, back to /api/ops/gusto/callback
export const dynamic = 'force-dynamic';
export async function GET(req) {
  const user = await currentUser(), origin = new URL(req.url).origin;
  if (!user?.director) return NextResponse.redirect(`${origin}/ops/business?view=payroll&gusto=director`);
  if (!configured()) return NextResponse.redirect(`${origin}/ops/business?view=payroll&gusto=keys`);
  const state = sign({ g: crypto.randomBytes(8).toString('hex'), by: user.email }, 600);
  const res = NextResponse.redirect(authorizeUrl(origin, state));
  res.cookies.set('ep_gusto_state', state, { httpOnly: true, secure: origin.startsWith('https'), sameSite: 'lax', maxAge: 600, path: '/api/ops/gusto' });
  return res;
}
