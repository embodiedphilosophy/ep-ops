import { NextResponse } from 'next/server';
import { currentUser, verify } from '@/lib/ops/auth';
import { finishConnect } from '@/lib/ops/gusto';

// Gusto sends the director back here after signing in. The state must be the one we set (same browser, ten minutes).
export const dynamic = 'force-dynamic';
export async function GET(req) {
  const u = new URL(req.url), origin = u.origin, back = r => `${origin}/ops/business?view=payroll&gusto=${r}#gusto`;
  const user = await currentUser(), state = u.searchParams.get('state') || '';
  const ok = user?.director && state && state === req.cookies.get('ep_gusto_state')?.value && verify(state)?.by === user.email;
  if (!ok) return NextResponse.redirect(back('expired'));
  if (!u.searchParams.get('code')) return NextResponse.redirect(back('declined'));
  let r = 'connected';
  try { await finishConnect(origin, u.searchParams.get('code'), user.name || user.email); }
  catch (e) { console.error('Gusto connect failed', e.message); r = 'failed'; }
  const res = NextResponse.redirect(back(r));
  res.cookies.delete({ name: 'ep_gusto_state', path: '/api/ops/gusto' });
  return res;
}
