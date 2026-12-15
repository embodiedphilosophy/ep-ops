import { tarkaPage } from './common';
import { Discover } from './Tarka';

export const dynamic = 'force-dynamic';

export default async function DiscoverView() {
  return tarkaPage('Essays from elsewhere that fit Tarka, found by the weekly research scan. They can run once the author says yes.', async () => <Discover canScan />);
}
