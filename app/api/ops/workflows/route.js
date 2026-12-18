import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canEditEvents } from '@/lib/ops/nav';
import { readPlain, updatePlain, addPlain, removePlain, ensureColumns, ConflictError } from '@/lib/ops/store';
import { readRange, toObjects } from '@/lib/google';
import { refreshSite } from '@/lib/ops/refresh';
import { TAB, COLUMNS, WHO, checkStep, checkPbStep, nameOf } from '@/lib/ops/workflows';
import { parse } from '@/lib/ops/launches';

export const dynamic = 'force-dynamic';

// Program Design → Workflows (app/ops/programs/Workflows.js): add, change or remove a step of a kind of program, on the Task
// Templates tab, through lib/ops/store.js (conflict check against what the editor saw, Change Log, cached reads expired). The daily job does the rest:
// new and changed steps become tasks the next morning; a renamed or removed step's open tasks are closed (lib/ops/tasks.js).
// POST { action: 'add', step }  |  { action: 'save', row, step, before }  |  { action: 'remove', row, before }
// A launch playbook's steps (the Playbooks tab's steps_json, the whole list in one cell; before = that cell as the editor saw it):
//      { action: 'pb-add', id, step, before }  |  { action: 'pb-save', id, index, step, before }  |  { action: 'pb-remove', id, index, before }
// Launches already made keep their own copy of the steps: a change here is for launches made from now on.
const fail = (error, status = 400) => NextResponse.json({ error }, { status });
const tracksNow = () => readRange(process.env.CALENDAR_SHEET_ID, "'Track Defaults'!A1:A50").then(v => toObjects(v).map(r => String(r.track).toUpperCase()).filter(Boolean));

// GET → the kinds of program a step can be added to ({ track, name }) and the usual roles, for "+ Task" › Add to a workflow
export async function GET() {
  const user = await currentUser();
  if (!user) return fail('Please sign in again', 401);
  if (!canEditEvents(user)) return fail('Only Jacob, Irene and Floss can change workflows', 403);
  try {
    const defs = await readRange(process.env.CALENDAR_SHEET_ID, "'Track Defaults'!A1:Z50").then(toObjects);
    const names = Object.fromEntries(defs.filter(r => r.track).map(r => [String(r.track).toUpperCase(), String(r.program || r.public_title || '').trim()]).filter(([, n]) => n));
    const tracks = ['ALL', ...defs.map(r => String(r.track || '').toUpperCase()).filter(t => t && t !== 'ALL')];
    return NextResponse.json({ kinds: [...new Set(tracks)].map(track => ({ track, name: nameOf(track, names) })), who: WHO });
  } catch (e) {
    console.error('Workflow kinds failed', e.message);
    return fail('Couldn’t load the kinds of program. Try again.', 502);
  }
}

export async function POST(req) {
  const user = await currentUser();
  if (!user) return fail('Please sign in again', 401);
  if (!canEditEvents(user)) return fail('Only Jacob, Irene and Floss can change workflows', 403);
  const who = user.name || user.email;
  const body = await req.json().catch(() => ({}));
  try {
    if (String(body.action || '').startsWith('pb-')) return await playbook(body, who);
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

async function playbook({ action, id, index, step, before }, who) {
  const tab = await readPlain('Playbooks');
  const r = tab.rows.find(x => x.values.id === String(id || ''));
  if (!r) return fail('That playbook isn’t here', 404);
  const pb = { anchors: parse(r.values.anchors_json, []), steps: parse(r.values.steps_json, []) };
  const steps = [...pb.steps], i = Number(index);
  if (action !== 'pb-add' && !(Number.isInteger(i) && i >= 0 && i < steps.length)) return fail('Which step?');
  if (action === 'pb-remove') steps.splice(i, 1);
  else {
    const c = checkPbStep({ ...(action === 'pb-save' ? steps[i] : {}), ...(step || {}) }, pb);
    if (c.errors) return NextResponse.json({ error: 'Some fields need fixing', errors: c.errors }, { status: 400 });
    if (action === 'pb-add') steps.push(c.value); else if (action === 'pb-save') steps[i] = c.value; else return fail('Unknown action');
  }
  await updatePlain('Playbooks', r.row, { steps_json: JSON.stringify(steps) }, { before: { steps_json: String(before ?? r.values.steps_json) }, who });
  refreshSite();
  return NextResponse.json({ ok: true, message: `${action === 'pb-remove' ? 'Step removed' : 'Saved'}. Launches made from this playbook from now on follow it; launches already set up keep their own steps.` });
}
