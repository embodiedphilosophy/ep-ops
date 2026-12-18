import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canEditEvents } from '@/lib/ops/nav';
import { readPlain, updatePlain, ConflictError } from '@/lib/ops/store';
import { readRange, toObjects } from '@/lib/google';
import { refreshSite } from '@/lib/ops/refresh';
import { WHO, checkStep, checkPbStep, nameOf } from '@/lib/ops/workflows';
import { readWorkflows, saveStep, addStep, removeStep } from '@/lib/ops/workflowstab';
import { parse } from '@/lib/ops/launches';
import { customNames, renameKind, setHidden, setRunup } from '@/lib/ops/workflownames';
import { addKind, deleteKind } from '@/lib/ops/taskgroups';
import { syncTasksSoon } from '@/lib/ops/tasksoon';

export const dynamic = 'force-dynamic';

// Tasks & Workflows → Workflows (app/ops/programs/Workflows.js) and "+ Task › Add to a workflow" (app/ops/AddTask.js): add, change,
// switch off or remove a step of a kind of program, on the WORKFLOWS tab (lib/ops/workflowstab.js: conflict check against what the
// editor saw, Change Log). Never on Task Templates, which is a formula over the Workflows tab. The daily job does the rest: new and
// changed steps become tasks the next morning; a renamed, switched-off or removed step's open tasks are closed (lib/ops/tasks.js).
// POST { action: 'add', step }  |  { action: 'save', row, step, before }  |  { action: 'remove', row, before }
//   step: { track, task, assign_to, offset_days, details, phase?, anchor?, only_if?, active? }; row: the Workflows tab's row
// A launch playbook's steps (the Playbooks tab's steps_json, the whole list in one cell; before = that cell as the editor saw it):
//      { action: 'pb-add', id, step, before }  |  { action: 'pb-save', id, index, step, before }  |  { action: 'pb-remove', id, index, before }
// Kinds: { action: 'add-kind', name } → { code } | { action: 'delete-kind', track } (an added kind: its steps and the kind go; its programs go
//   back to their own track's) | { action: 'hide-kind', track } / { action: 'show-kind', track } (a Master Schedule track: its steps off, off the list)
// Run-up: { action: 'runup', track, playbook } (a Playbooks id, or 'none') — which launch run-up the kind's page shows and its launches follow
// Renaming: { action: 'rename', track, name } (a kind of program; empty name = back to its usual one) | { action: 'pb-rename', id, name, before }
// Launches already made keep their own copy of the steps: a change here is for launches made from now on.
const fail = (error, status = 400) => NextResponse.json({ error }, { status });
// The tracks, plus the kinds added on Tasks & Workflows (K-…), which can have steps of their own
const tracksNow = async () => [...await readRange(process.env.CALENDAR_SHEET_ID, "'Track Defaults'!A1:A50").then(v => toObjects(v).map(r => String(r.track).toUpperCase()).filter(Boolean)),
  ...Object.keys(await customNames({ fresh: true })).filter(k => /^K-/.test(k))];

// GET → the kinds of program a step can be added to ({ track, name }) and the usual roles, for "+ Task" › Add to a workflow
export async function GET() {
  const user = await currentUser();
  if (!user) return fail('Please sign in again', 401);
  if (!canEditEvents(user)) return fail('Only Jacob, Irene and Floss can change workflows', 403);
  try {
    const defs = await readRange(process.env.CALENDAR_SHEET_ID, "'Track Defaults'!A1:Z50").then(toObjects);
    const names = Object.fromEntries(defs.filter(r => r.track).map(r => [String(r.track).toUpperCase(), String(r.program || r.public_title || '').trim()]).filter(([, n]) => n));
    const [owners, custom] = await Promise.all([readWorkflows().then(w => w.owners).catch(() => []), customNames()]);
    const tracks = ['ALL', ...defs.map(r => String(r.track || '').toUpperCase()).filter(t => t && t !== 'ALL'), ...Object.keys(custom).filter(k => /^K-/.test(k))];
    return NextResponse.json({ kinds: [...new Set(tracks)].map(track => ({ track, name: nameOf(track, names, custom) })), who: owners.length ? owners : WHO });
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
    if (body.action === 'add-kind') {
      const name = String(body.name || '').replace(/\s+/g, ' ').trim();
      if (!name) return fail('Give the kind a name');
      if (name.length > 60) return fail('Keep the name under 60 characters');
      const names = await customNames({ fresh: true });
      const taken = [...await tracksNow(), ...Object.keys(names)];
      if (Object.values(names).some(n => n.toLowerCase() === name.toLowerCase())) return fail(`There’s already a kind called ${name}`);
      const code = await addKind(name, taken, who);
      refreshSite();
      return NextResponse.json({ ok: true, code, message: `Added ${name}. Give it steps for the program as a whole and for each session.` });
    }
    if (body.action === 'delete-kind' || body.action === 'hide-kind' || body.action === 'show-kind') {
      const track = String(body.track || '').toUpperCase();
      const added = /^K-/.test(track);
      if (!(await tracksNow()).includes(track) || track === 'ALL') return fail('Which kind?');
      if (body.action === 'show-kind') { await setHidden(track, false, who); refreshSite(); return NextResponse.json({ ok: true, message: 'Back on the list. Its steps are still off: switch on the ones you want.' }); }
      if (body.action === 'delete-kind' && !added) return fail('This kind comes from the Master Schedule, so it can only be hidden');
      // Its steps go first (an added kind's are removed; a track's are switched off, so they can come back), then the kind
      const steps = (await readWorkflows({ fresh: true })).steps.filter(st => st.track === track && (added || st.active));
      for (const st of steps) {
        if (added) await removeStep(st.row, { who });
        else await saveStep(st.row, { active: false }, { who });
      }
      let moved = 0;
      if (added) moved = await deleteKind(track, who); else await setHidden(track, true, who);
      refreshSite();
      syncTasksSoon(`Workflows: ${body.action}`); // its open tasks made from those steps are closed by the sync
      return NextResponse.json({ ok: true, message: added
        ? `Deleted, with its ${steps.length} step${steps.length === 1 ? '' : 's'}.${moved ? ` Its ${moved === 1 ? 'program goes' : `${moved} programs go`} back to ${moved === 1 ? 'its' : 'their'} track’s workflow.` : ''}`
        : `Hidden, and its ${steps.length} step${steps.length === 1 ? '' : 's'} switched off. Its sessions keep only the steps for every program.` });
    }
    if (body.action === 'runup') {
      const track = String(body.track || '').toUpperCase(), pb = String(body.playbook || '');
      if (!(await tracksNow()).includes(track)) return fail('Which kind?');
      if (pb !== 'none' && !(await readPlain('Playbooks')).rows.some(r => r.values.id === pb)) return fail('Pick a run-up from the list');
      await setRunup(track, pb, who);
      refreshSite();
      return NextResponse.json({ ok: true });
    }
    if (body.action === 'rename') {
      const name = String(body.name || '').trim();
      if (!/^[A-Z0-9_-]{1,20}$/i.test(String(body.track || ''))) return fail('Which kind of program?');
      if (name.length > 80) return fail('Keep the name under 80 characters');
      await renameKind(body.track, name, who);
      refreshSite();
      return NextResponse.json({ ok: true, message: name ? 'Renamed.' : 'Back to its usual name.' });
    }
    if (body.action === 'pb-rename') {
      const name = String(body.name || '').trim();
      if (!name) return fail('Give it a name');
      if (name.length > 80) return fail('Keep the name under 80 characters');
      const r = (await readPlain('Playbooks')).rows.find(x => x.values.id === String(body.id || ''));
      if (!r) return fail('That run-up isn’t here', 404);
      await updatePlain('Playbooks', r.row, { name }, { before: { name: String(body.before ?? r.values.name) }, who });
      refreshSite();
      return NextResponse.json({ ok: true, message: 'Renamed. Launches already set up keep the name they were made with.' });
    }
    if (String(body.action || '').startsWith('pb-')) return await playbook(body, who);
    const row = Number(body.row);
    if (body.action === 'remove') {
      if (!Number.isInteger(row) || row < 5) return fail('Which step?');
      await removeStep(row, { before: body.before || {}, who });
      refreshSite();
      return NextResponse.json({ ok: true, message: 'Step removed. Its open tasks close the next morning.' });
    }
    if (body.action !== 'add' && body.action !== 'save') return fail('Unknown action');
    if (body.action === 'save' && (!Number.isInteger(row) || row < 5)) return fail('Which step?');
    const [tracks, wf] = await Promise.all([tracksNow(), readWorkflows({ fresh: true })]);
    const step = body.step || {};
    const track = String(step.track || '').trim().toUpperCase();
    const cur = body.action === 'save' ? wf.steps.find(x => x.row === row) : null;
    if (body.action === 'save' && !cur) return fail('That step is gone. Refresh to see the list as it is now.', 404);
    const others = wf.steps.filter(x => x.row !== row && x.track === track);
    const r = checkStep({ ...(cur || {}), ...step, track: track || cur?.track }, { tracks, others });
    if (r.errors) return NextResponse.json({ error: 'Some fields need fixing', errors: r.errors }, { status: 400 });
    if (body.action === 'add') {
      // a new step takes its kind's usual cadence, and says where it came from
      const cadence = others.find(x => x.cadence)?.cadence || 'All';
      await addStep({ ...r.values, cadence, source: 'Ops' }, { who });
      refreshSite();
      return NextResponse.json({ ok: true, message: r.values.active && ['Each event', 'Whole program'].includes(r.values.anchor) && !r.values.only_if
        ? 'Step added. Its tasks are made the next morning: for every session of programs built in Program Design, and for other sessions within the next 30 days.' : 'Step added.' });
    }
    const { track: _t, ...changes } = r.values;
    const written = await saveStep(row, changes, { before: body.before || {}, who });
    refreshSite();
    if (!written.length) return NextResponse.json({ ok: true, message: 'Nothing to save.' });
    const msg = written.includes('active') && !changes.active ? 'Switched off. Its open tasks close the next morning.'
      : written.includes('task') ? 'Saved. Open tasks under the old name close, and new ones are made under this name, the next morning.'
      : 'Saved. Tasks follow from the next morning.';
    return NextResponse.json({ ok: true, message: msg });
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
