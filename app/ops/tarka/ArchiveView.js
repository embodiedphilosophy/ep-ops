import { tarkaPage } from './common';
import { getSettings } from '@/lib/ops/tarka';
import { Archive } from './Tarka';

export const dynamic = 'force-dynamic';

export default async function ArchiveView() {
  return tarkaPage('Every article from the old embodiedphilosophy.com. Pick the ones worth running again on Tarka’s Substack.', async user => {
    const s = await getSettings().catch(() => ({}));
    return <Archive director={!!user.director} imported={s.lastImport || null} />;
  });
}
