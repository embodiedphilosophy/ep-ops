import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { isStaff } from '@/lib/ops/nav';
import { checkMeeting, createTeamMeeting } from '@/lib/ops/teamcal';

export const dynamic = 'force-dynamic';

// POST { title, date, start, end, guests: [email], meet, note, repeat, until } → a meeting on the team Google Calendar, guests invited by Google
// ("+ Meeting" on This Week, app/ops/AddMeeting.js; lib/ops/teamcal.js)
export async function POST(req) {
  const user = await currentUser();
  if (!isStaff(user)) return NextResponse.json({ error: 'Only the team can add meetings.' }, { status: 403 });
  const { meeting, error } = checkMeeting(await req.json().catch(() => ({})));
  if (error) return NextResponse.json({ error }, { status: 400 });
  const r = await createTeamMeeting(meeting, user);
  if (r.error) return NextResponse.json({ error: r.error }, { status: 502 });
  return NextResponse.json(r);
}
