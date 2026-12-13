import Shell, { opsUser } from '../Shell';
import { canYouTube } from '@/lib/ops/nav';
import { studio, problems, SERIES, PRIVACY } from '@/lib/ops/youtube';
import { Cut } from './Studio';
import '../social/social.css';
import '../email/email.css';
import '../publish/publish.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'YouTube cut — Embodied Philosophy', robots: { index: false, follow: false } };
const first = v => (Array.isArray(v) ? v[0] : v) || '';

// YouTube › one cut (Dec 2026, was Publish › Compose › Video cut): the Cut editor with its checks; ?id= picks the cut
export default async function Page({ searchParams } = {}) {
  const user = await opsUser(canYouTube);
  const sp = (await searchParams) || {};
  const s = await studio().catch(() => null), id = first(sp.id);
  const cuts = s ? [...s.review, ...s.published] : [], cut = cuts.find(c => c.id === id);
  return (
    <Shell user={user} current="youtube">
      <div className="pub-compose k-video">
        <div className="soc-compose">
          <header className="soc-head">
            <div><span className="eyebrow">YouTube · Cut</span><h1>{cut ? 'Edit' : 'Choose a'} <em>video cut</em></h1><p>Cuts are made from the Vimeo talks and go to YouTube from here.</p></div>
            <div className="soc-act"><a className="soc-btn" href="/ops/youtube">← YouTube</a></div>
          </header>
          {!s && <p className="ops-err" role="alert">Couldn’t load the YouTube records.</p>}
          {cut ? <Cut c={cut} series={SERIES} privacy={PRIVACY} checks={cut.status === 'published' ? [] : problems(cut)} />
            : <section className="soc-panel" aria-label="Cuts"><div className="ph"><h2>Cuts</h2><span className="sub">Pick one to edit and push to YouTube.</span></div>
              {!cuts.length ? <p className="ops-empty">No cuts yet. Approve a proposal on <a href="/ops/youtube">YouTube</a> and its cut appears here.</p>
                : <ul className="pub-list">{cuts.map(c => <li key={c.id}><a className="soc-btn small" href={`/ops/youtube?view=cut&id=${encodeURIComponent(c.id)}`}>{c.yt_title || c.source_title || c.id}</a><span className="sub">{c.status === 'published' ? 'On YouTube' : c.status === 'review' ? 'Ready for review' : 'Being worked on'}</span></li>)}</ul>}
            </section>}
        </div>
      </div>
    </Shell>);
}
