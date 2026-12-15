import { tarkaPage } from './common';
import { InSubstack } from './Tarka';

export const dynamic = 'force-dynamic';

export default async function SubstackView() {
  return tarkaPage('Drafts sent to Substack and not yet published.', async () => <InSubstack />);
}
