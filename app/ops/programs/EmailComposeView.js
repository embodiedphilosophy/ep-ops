import Shell, { opsUser } from '../Shell';
import { isStaff } from '@/lib/ops/nav';
import { EmailEditor } from '../email/EmailEditor';
import '../social/social.css';
import '../email/email.css';
import '../publish/publish.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Email — Embodied Philosophy', robots: { index: false, follow: false } };

// Programs › Launch emails › one email (Dec 2026, was Publish › Compose › Email). The editor is unchanged; ?id=, ?event= and ?date= still work.
export default async function Page() {
  const user = await opsUser(isStaff);
  return (
    <Shell user={user} current="programs">
      <div className="pub-compose k-email"><EmailEditor /></div>
    </Shell>);
}
