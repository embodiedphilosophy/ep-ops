import Shell, { opsUser } from '../Shell';
import { isStaff } from '@/lib/ops/nav';
import SignOffs from '../settings/SignOffs';
import SocialEngine from '../content/SocialEngine';
import '../social/social.css';

const first = v => (Array.isArray(v) ? v[0] : v) || '';

// Social › Settings (Dec 2026): who drafts, approves and publishes, and the posting rules. Both were in Settings (Team and roles › Social roles
// and sign-offs; Templates › Social rules); they live beside the posts they govern now. The rules are for directors, as before.
export default async function SocialSettings({ searchParams }) {
  const user = await opsUser(isStaff);
  const sp = await searchParams, part = user.director && first(sp?.part) === 'rules' ? 'rules' : 'signoffs';
  const parts = [['signoffs', 'Roles and sign-offs'], ...(user.director ? [['rules', 'Posting rules']] : [])];
  return (
    <Shell user={user} current="publish" eyebrow="Social" title="Social settings"
      head={parts.length > 1 && <nav className="ops-filters" aria-label="Social settings">{parts.map(([k, l]) => <a key={k} href={`/ops/publish?view=settings${k === 'rules' ? '&part=rules' : ''}`} aria-current={part === k ? 'page' : undefined}>{l}</a>)}</nav>}>
      {part === 'rules' ? <div className="soc"><SocialEngine director keys={['rules']} base="/ops/publish?view=settings&part=rules" /></div> : await SignOffs()}
    </Shell>
  );
}
