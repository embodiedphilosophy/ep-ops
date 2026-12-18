import { redirect } from 'next/navigation';
import { canEditEvents } from '@/lib/ops/nav';
import { readPlain } from '@/lib/ops/store';
import { readRange, toObjects } from '@/lib/google';
import { groupWorkflows, WHO } from '@/lib/ops/workflows';
import { readWorkflows } from '@/lib/ops/workflowstab';
import { parse, RETIRED_PLAYBOOKS, SEED_PLAYBOOKS, firstOfEach } from '@/lib/ops/launches';
import Shell, { opsUser } from '../Shell';
import WorkflowsEditor from './WorkflowsEditor';
import { customNames, hiddenKinds, runupChoices } from '@/lib/ops/workflownames';
import { PLAYBOOK_FOR } from '@/lib/ops/workflows';

// Programming › Tasks & Workflows › Workflows (/ops/tasks?view=workflows; was Program Design ?show=workflows): what happens before and after each kind of program, who does it and how it ticks
// itself off. Edits the Workflows tab through /api/ops/workflows (never Task Templates, a formula over it), so nobody opens the sheet.
export default async function Workflows({ searchParams }) {
  const user = await opsUser();
  if (!canEditEvents(user)) redirect('/ops/tasks?view=all');
  const sp = await searchParams;
  let kinds = [], playbooks = [], owners = WHO, error = '';
  try {
    const [tab, pbs, defaults, custom, hidden, runups] = await Promise.all([
      readWorkflows(),
      readPlain('Playbooks').catch(() => ({ rows: [] })), // a fresh read (one small tab); read only: the launch wizard makes the tab
      readRange(process.env.CALENDAR_SHEET_ID, "'Track Defaults'!A1:Z50").then(toObjects).catch(() => []),
      customNames({ fresh: true }),
      hiddenKinds({ fresh: true }),
      runupChoices({ fresh: true }),
    ]);
    // The tracks, then the kinds added on Tasks & Workflows (K-…), which can have steps of their own (lib/ops/kindsteps.js)
    const tracks = [...defaults.map(r => String(r.track || '').toUpperCase()).filter(Boolean), ...Object.keys(custom).filter(k => /^K-/.test(k))];
    const names = Object.fromEntries(defaults.filter(r => r.track).map(r => [String(r.track).toUpperCase(), String(r.program || r.public_title || '').trim()]).filter(([, n]) => n));
    // added: made on Tasks & Workflows (can be deleted); hidden: a track taken off the list (can be shown again)
    // runup: the launch run-up this kind's page shows (chosen there, else its usual one; '' = none)
    kinds = groupWorkflows(tab.steps, { tracks, defaults: names, custom }).map(k => ({ ...k, added: /^K-/.test(k.track), hidden: hidden.has(k.track),
      runup: runups[k.track] === 'none' ? '' : runups[k.track] || PLAYBOOK_FOR[k.track] || '' }));
    if (tab.owners.length) owners = tab.owners;
    const order = id => { const i = SEED_PLAYBOOKS.findIndex(p => p.id === id); return i < 0 ? 99 : i; };
    playbooks = firstOfEach(pbs.rows).map(r => ({ id: r.values.id, name: r.values.name, about: r.values.about, anchors: parse(r.values.anchors_json, []), steps: parse(r.values.steps_json, []), raw: r.values.steps_json || '' }))
      .filter(p => p.id && !RETIRED_PLAYBOOKS.includes(p.id)).sort((a, b) => order(a.id) - order(b.id));
  } catch (e) { error = e.message; }
  const pick = String(sp?.track || '').toUpperCase(), pickPb = String(sp?.playbook || '');
  return (
    <Shell user={user} current="tasks" title="Workflows" eyebrow="Programming"
      desc="Each kind of program’s recipe: what happens for the program as a whole, and what happens around each of its sessions. Programs built in Program Design get these as tasks, one set per session they have. To add a step, pick the kind and the part it belongs to; one-off tasks go on This Week.">
      {error ? <p className="ops-note">Couldn’t load the workflows right now ({error}).</p>
        : <WorkflowsEditor kinds={kinds} playbooks={playbooks} owners={owners} start={kinds.some(k => k.track === pick) ? pick : pickPb && kinds.some(k => k.runup === pickPb) ? kinds.find(k => k.runup === pickPb).track : (kinds.find(k => k.track !== 'ALL' && !k.hidden && k.steps.some(st => st.active))?.track || 'ALL')} />}
    </Shell>
  );
}
