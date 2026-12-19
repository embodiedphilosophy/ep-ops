import { notFound } from 'next/navigation';
import Shell, { opsUser } from '../Shell';
import { isStaff } from '@/lib/ops/nav';
import SocialEngine from '../content/SocialEngine';
import LibraryPage from '../social/LibraryPage';
import { canEditSocial, canAds } from '@/lib/ops/nav';
import '../social/social.css';

export const dynamic = 'force-dynamic';

// The libraries and tables behind the posts, each on its own page (design: Library, Sources, Published & insights; the Rules are in Settings › Templates)
const SECTIONS = {
  library: { nav: 'social-library', title: 'Library', em: '', desc: 'One place for art, video, designs and the words that go with them.' },
  published: { nav: 'social-published', title: 'Published', em: '& insights', desc: 'What went out on Instagram, newest first.', keys: ['history'] },
};

export default async function Page({ params, searchParams }) {
  const { section: asked } = await params;
  const sp = await searchParams;
  // The Library holds its words and tables as tabs (Dec 19 2026): ?s=quotes, captions, texts, categories or sources opens that tab
  const section = asked === 'sources' ? 'library' : asked;
  const cfg = SECTIONS[section];
  if (!cfg) notFound();
  const user = await opsUser(u => isStaff(u) && (!cfg.director || u.director));
  if (section === 'library') return <Shell user={user} current={cfg.nav}><LibraryPage canEdit={canEditSocial(user)} director={!!user.director} ads={canAds(user)} initialTab={sp?.s || (asked === 'sources' ? 'quotes' : 'art')} /></Shell>;
  return (
    <Shell user={user} current={cfg.nav}>
      <div className="soc">
        <header className="soc-head">
          <div><span className="eyebrow">Content · Social</span><h1>{cfg.title} {cfg.em && <em>{cfg.em}</em>}</h1><p>{cfg.desc}</p></div>
          <div className="soc-act"><a className="soc-btn" href="/ops/publish">← Calendar</a></div>
        </header>
        <SocialEngine director={!!user.director} keys={cfg.keys} initial={sp?.s} base={`/ops/publish?view=${section}`} />
      </div>
    </Shell>
  );
}
