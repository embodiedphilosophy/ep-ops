import Shell, { opsUser } from '../Shell';
import { isStaff } from '@/lib/ops/nav';
import ComposePage from '../social/ComposePage';
import '../social/social.css';
import '../email/email.css';
import './publish.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Compose — Embodied Philosophy', robots: { index: false, follow: false } };
const first = v => (Array.isArray(v) ? v[0] : v) || '';

// Social › Compose: a social post (the Post composer, unchanged; ?row=, ?type=, ?date= and ?seed= still work). Emails are written in
// Programs › Launch emails and video cuts in YouTube; their older ?kind=email|video addresses are sent there (lib/ops/redirects.mjs).
export default async function Page({ searchParams } = {}) {
  const user = await opsUser(isStaff);
  const sp = (await searchParams) || {};
  const row = first(sp.row);
  return (
    <Shell user={user} current="publish">
      <div className="pub-compose k-post">
        <div className="soc-compose">
          <header className="soc-head">
            <div><span className="eyebrow">Social · Post</span><h1>{row ? 'Edit' : 'New'} <em>post</em></h1></div>
            <div className="soc-act"><a className="soc-btn" href="/ops/publish">← Calendar</a></div>
          </header>
          <ComposePage row={row} type={first(sp.type)} date={first(sp.date)} seeded={!!sp.seed} />
        </div>
      </div>
    </Shell>
  );
}
