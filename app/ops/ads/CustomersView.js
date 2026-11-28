import Shell, { opsUser } from '../Shell';
import { canAds } from '@/lib/ops/nav';
import Customers from './Customers';
import '../social/social.css';
import './ads.css';

// Ads › Customer value: what a customer is worth over time, by their first campaign, source and product. Directors and the Ads role. For reading only; no person is ever shown, only groups of five or more.
export default async function CustomersView() {
  const user = await opsUser(canAds);
  return (
    <Shell user={user} current="ads" eyebrow="Ads · directors and the Ads role" title="Ads"
      desc="What a customer is worth over time, and which first campaign, source and product brings valuable customers. Groups only, never a person: nothing here changes anything in Kit, Circle or Meta.">
      <Customers />
    </Shell>
  );
}
