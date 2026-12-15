import { tarkaPage } from './common';
import { loadTeam } from '@/lib/calendar';
import { canTarka } from '@/lib/ops/nav';
import { connected } from '@/lib/ops/substack';
import { Queue } from './Tarka';

export const dynamic = 'force-dynamic';

export default async function QueueView({ searchParams }) {
  const sp = (await searchParams) || {};
  return tarkaPage('Pieces picked for Tarka’s Substack. Prepare each one, then send it to Substack as a draft.', async () => {
    const team = await loadTeam().catch(() => []);
    return <Queue initial={sp.id || null} team={team.filter(canTarka).map(t => t.name).filter(Boolean)} connected={connected()} />;
  });
}
