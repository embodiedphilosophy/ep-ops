import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { saveAway } from '@/lib/ops/away';
import { refreshSite } from '@/lib/ops/refresh';

export const dynamic = 'force-dynamic';
const DATE = /^(\d{4}-\d{2}-\d{2})?$/;

// POST { active, who, from, until, possibly_until, covering, rule }: set who is away and who covers (directors only; logged in the Change Log)
export async function POST(req) {
  const user = await currentUser();
  if (!user?.director) return NextResponse.json({ error: 'Only directors can change this' }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  if (![b.from, b.until, b.possibly_until].every(d => DATE.test(String(d || '')))) return NextResponse.json({ error: 'Dates look like 2027-01-23' }, { status: 400 });
  if (b.active && !String(b.who || '').trim()) return NextResponse.json({ error: 'Say who is away' }, { status: 400 });
  if (b.from && b.until && b.until < b.from) return NextResponse.json({ error: '“Until” comes before “from”' }, { status: 400 });
  try { await saveAway(b, user.name || user.email); refreshSite(); return NextResponse.json({ ok: true }); }
  catch (e) { console.error('Saving the away setting failed', e.message); return NextResponse.json({ error: 'Couldn’t save that. Try again shortly.' }, { status: 502 }); }
}
