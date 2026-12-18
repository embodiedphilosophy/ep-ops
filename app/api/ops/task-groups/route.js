import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canEditEvents } from '@/lib/ops/nav';
import { loadCalendar } from '@/lib/calendar';
import { refreshSite } from '@/lib/ops/refresh';
import { syncTasksSoon } from '@/lib/ops/tasksoon';
import { customNames } from '@/lib/ops/workflownames';
import { kindList, addKind, assignProgram, programKey, eventKey, deleteKind } from '@/lib/ops/taskgroups';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Tasks & Workflows › All tasks: kinds of program and the programs in them (lib/ops/taskgroups.js). A grouping for tasks only: the
// Master Schedule's tracks never change here. Saves through lib/ops/store.js (Change Log).
// POST { action: 'add-kind', name }  → { code }
// POST { action: 'delete-kind', code }  → a kind added here goes; its programs go back to their own kind (their tasks stay)
// POST { action: 'assign', key, kind }  key: series:<series> | event:<id> (a program or a lone session); kind: '' = back to its track's
const fail = (error, status = 400) => NextResponse.json({ error }, { status });

export async function POST(req) {
  const user = await currentUser();
  if (!user) return fail('Please sign in again', 401);
  if (!canEditEvents(user)) return fail('Only Jacob, Irene and Floss can change how programs are grouped', 403);
  const who = user.name || user.email;
  const body = await req.json().catch(() => ({}));
  try {
    const [cal, names] = await Promise.all([loadCalendar(), customNames({ fresh: true })]);
    const kinds = kindList(cal, names);
    if (body.action === 'add-kind') {
      const name = String(body.name || '').replace(/\s+/g, ' ').trim();
      if (!name) return fail('Give the kind a name');
      if (name.length > 60) return fail('Keep the name under 60 characters');
      if (kinds.some(k => k.name.toLowerCase() === name.toLowerCase())) return fail(`There’s already a kind called ${name}`);
      const code = await addKind(name, kinds.map(k => k.key), who);
      refreshSite();
      return NextResponse.json({ ok: true, code });
    }
    if (body.action === 'delete-kind') {
      const code = String(body.code || '').toUpperCase();
      if (!kinds.some(k => k.key === code && k.added)) return fail('Only kinds added here can be deleted; the others come from the Master Schedule');
      const moved = await deleteKind(code, who);
      refreshSite();
      if (moved) syncTasksSoon('Tasks & Workflows: kind deleted');
      return NextResponse.json({ ok: true, moved });
    }
    if (body.action === 'assign') {
      const key = String(body.key || ''), kind = String(body.kind || '').toUpperCase();
      if (!cal.some(e => programKey(e) === key || eventKey(e) === key)) return fail('That program isn’t on the calendar');
      if (kind && !kinds.some(k => k.key === kind)) return fail('Pick a kind from the list');
      // Back to its own track: no row needed
      const own = cal.find(e => programKey(e) === key || eventKey(e) === key);
      await assignProgram(key, kind === String(own.track || '').toUpperCase() ? '' : kind, who);
      refreshSite();
      syncTasksSoon('Tasks & Workflows: program moved to a kind'); // its tasks follow its new kind's workflow
      return NextResponse.json({ ok: true });
    }
    return fail('Unknown action');
  } catch (e) {
    console.error('Task groups save failed', body.action, e.message);
    return fail('Couldn’t save that. Try again shortly.', 502);
  }
}
