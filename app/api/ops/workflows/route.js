import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canEditEvents } from '@/lib/ops/nav';
import { readPlain, updatePlain, addPlain, removePlain, ensureColumns, ConflictError } from '@/lib/ops/store';
import { readRange, toObjects } from '@/lib/google';
import { refreshSite } from '@/lib/ops/refresh';
import { TAB, COLUMNS, checkStep } from '@/lib/ops/workflows';

export const dynamic = 'force-dynamic';

// Program Design → Workflows (app/ops/programs/Workflows.js): add, change or remove a step of a kind of program, on the Task
// Templates tab, through lib/ops/store.js (conflict check against what the editor saw, Change Log, cached reads expired). The daily job does the rest:
// new and changed steps become tasks the next morning; a renamed or removed step's open tasks are closed (lib/ops/tasks.js).
// POST { action: 'add', step }  |  { action: 'save', row, step, before }  |  { action: 'remove', row, before }
const fail = (error, status = 400) => NextResponse.json({ error }, { status });
const tracksNow = () => readRange(process.env.CALENDAR_SHEET_ID, "'Track Defaults'!A1:A50").then(v => toObjects(v).map(r => String(r.track).toUpperCase()).filter(Boolean));

export async function POST(req) {
  const user = await currentUser();
  if (!user) return fail('Please sign in again', 401);
  if (!canEditEvents(user)) return fail('Only Jacob, Irene and Floss can change workflows', 403);
  const who = user.name || user.email;
  const body = await req.json().catch(() => ({}));
  try {
    const row = Number(body.row);
    if (body.action === 'remove') {
      if (!Number.isInteger(row) || row < 2) return fail('Which step?');
      await removePlain(TAB, row, { before: body.before || {}, who });
      refreshSite();
      return NextResponse.json({ ok: true, message: 'Step removed. Its open tasks close the next morning.' });
    }
    if (body.action !== 'add' && body.action !== 'save') return fail('Unknown action');
    if (body.action === 'save' && (!Number.isInteger(row) || row < 2)) return fail('Which step?');
    const [tracks, tab] = await Promise.all([tracksNow(), readPlain(TAB)]);
    const step = body.step || {};
    const track = String(step.track || '').trim().toUpperCase();
    const others = tab.rows.filter(r => r.row !== row && String(r.values.track || '').trim().toUpperCase() === track);
    const r = checkStep(step, { tracks, others: others.map(o => o.values) });
    if (r.errors) return NextResponse.json({ error: 'Some fields need fixing', errors: r.errors }, { status: 400 });
    // done_when (and windows) may be missing on an older tab: add the header on first save
    const missing = COLUMNS.filter(c => !tab.head.map(h => h.toLowerCase()).includes(c));
    if (missing.length) await ensureColumns(TAB, missing);
    if (body.action === 'add') {
      await addPlain(TAB, r.values, { who });
      refreshSite();
      return NextResponse.json({ ok: true, message: 'Step added. Its tasks are made the next morning, for sessions within the next 30 days.' });
    }
    const cur = tab.rows.find(x => x.row === row);
    if (!cur) return fail('That step is gone. Refresh to see the list as it is now.', 404);
    const changes = Object.fromEntries(Object.entries(r.values).filter(([k, v]) => k !== 'track' && String(cur.values[k] ?? '').trim() !== v));
    if (!Object.keys(changes).length) return NextResponse.json({ ok: true, message: 'Nothing to save.' });
    await updatePlain(TAB, row, changes, { before: body.before || {}, who });
    refreshSite();
    const renamed = 'task' in changes;
    return NextResponse.json({ ok: true, message: renamed ? 'Saved. Open tasks under the old name close, and new ones are made under this name, the next morning.' : 'Saved. Tasks follow from the next morning.' });
  } catch (e) {
    if (e instanceof ConflictError) return NextResponse.json({ error: 'Someone changed this step while you were editing', conflict: e.current }, { status: 409 });
    console.error('Workflow save failed', body.action, e.message);
    return fail(/^Sheets|^Google/.test(e.message) ? 'Could not save. Try again shortly.' : e.message, 502);
  }
}
