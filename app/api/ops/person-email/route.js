import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { isDirectorOrGM } from '@/lib/ops/nav';
import { previewEmailChange, changeEmail } from '@/lib/ops/changeemail';
import { ConflictError } from '@/lib/ops/store';

export const dynamic = 'force-dynamic';
const fail = (error, status = 400) => NextResponse.json({ error }, { status });

// Staff › a person › Change email (directors and the GM)
// POST { action: 'preview', from, to } → what would move, nothing written
//      { action: 'change', from, to }  → moves everything filed under `from` to `to`
export async function POST(req) {
  const user = await currentUser();
  if (!user) return fail('Please sign in again', 401);
  if (!isDirectorOrGM(user)) return fail('Only a director or the general manager can change someone’s email', 403);
  const b = await req.json().catch(() => ({}));
  try {
    if (b.action === 'preview') return NextResponse.json({ ok: true, ...(await previewEmailChange(b.from, b.to)) });
    if (b.action === 'change') return NextResponse.json({ ok: true, ...(await changeEmail(b.from, b.to, user)) });
    return fail('Unknown action');
  } catch (e) {
    if (e instanceof ConflictError) return fail('Someone changed one of these rows a moment ago. Check again and try once more.', 409);
    return fail(e.message || 'Couldn’t change the email. Try again.');
  }
}
