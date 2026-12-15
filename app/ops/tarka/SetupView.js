import { tarkaPage } from './common';
import { getSettings } from '@/lib/ops/tarka';
import { connected, PUB } from '@/lib/ops/substack';
import { Setup } from './Tarka';

export const dynamic = 'force-dynamic';

export default async function SetupView() {
  return tarkaPage('What the research scan looks for, and the connection to Tarka’s Substack.', async user => {
    const s = await getSettings();
    const { importList, ...settings } = s;
    return <Setup settings={settings} director={!!user.director} connected={connected()} pub={PUB().replace(/^https?:\/\//, '')} />;
  });
}
