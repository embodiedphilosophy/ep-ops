import { redirect } from 'next/navigation';
import { canEditEvents } from '@/lib/ops/nav';
import { readPlain } from '@/lib/ops/store';
import { readRange, toObjects } from '@/lib/google';
import { TAB, groupWorkflows } from '@/lib/ops/workflows';
import Shell, { opsUser } from '../Shell';
import WorkflowsEditor from './WorkflowsEditor';

// Program Design → Workflows (?show=workflows): what happens before and after each kind of program, who does it and how it ticks
// itself off. Edits the Task Templates tab through /api/ops/workflows, so nobody opens the sheet (Jake, 17 Dec 2026).
export default async function Workflows({ searchParams }) {
  const user = await opsUser();
  if (!canEditEvents(user)) redirect('/ops/programs');
  const sp = await searchParams;
  let kinds = [], error = '';
  try {
    const [tab, defaults] = await Promise.all([
      readPlain(TAB, { light: true }),
      readRange(process.env.CALENDAR_SHEET_ID, "'Track Defaults'!A1:Z50").then(toObjects).catch(() => []),
    ]);
    const tracks = defaults.map(r => String(r.track || '').toUpperCase()).filter(Boolean);
    const names = Object.fromEntries(defaults.filter(r => r.track).map(r => [String(r.track).toUpperCase(), String(r.program || r.public_title || '').trim()]).filter(([, n]) => n));
    kinds = groupWorkflows(tab.rows, { tracks, defaults: names });
  } catch (e) { error = e.message; }
  const pick = String(sp?.track || '').toUpperCase();
  return (
    <Shell user={user} current="programs" title="Workflows" eyebrow="Program Design"
      desc="What happens before and after each kind of program, who does it, and how it ticks itself off. Every session of that kind gets these steps as tasks.">
      {error ? <p className="ops-note">Couldn’t load the workflows right now ({error}).</p>
        : <WorkflowsEditor kinds={kinds} start={kinds.some(k => k.track === pick) ? pick : (kinds.find(k => k.steps.length)?.track || 'ALL')} />}
    </Shell>
  );
}
