import { tarkaPage } from './common';
import { Republished } from './Tarka';

export const dynamic = 'force-dynamic';

export default async function RepublishedView() {
  return tarkaPage('Everything that has run on Tarka’s Substack through Ops.', async (user, c) => <Republished counts={c} />);
}
