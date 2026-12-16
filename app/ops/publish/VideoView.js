import { canYouTube } from '@/lib/ops/nav';
import { studio, dispatchConfigured, SERIES, PRIVACY } from '@/lib/ops/youtube';
import { todayET } from '@/lib/events';
import Shell, { opsUser } from '../Shell';
import { Review, Published, Skipped } from '../youtube/Studio';
import { Choose, ClipSets } from '../youtube/Videos';
import '../youtube/videos.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Videos — Embodied Philosophy', robots: { index: false, follow: false } };

// Videos (Dec 2026, was YouTube): two destinations, YouTube and Instagram. Staff choose a video (a recent course replay, a Monday
// suggestion or anything on Vimeo); it can be cut for YouTube, sent for Reel clips, or both. A chosen clip goes to the week's
// Reel on the Instagram Feed (the Reel maker opens with the clip in place).
const TABS = [['choose', 'Choose a video'], ['clips', 'Instagram clips'], ['review', 'YouTube review'], ['published', 'On YouTube'], ['skipped', 'Skipped']];
const DESCS = {
  choose: 'Pick this week’s videos. Any course video can become Reel clips for Instagram, a 15–20 minute cut for YouTube, or both.',
  clips: 'Vertical moments found in the videos you chose, each 30–75 seconds with word-by-word captions you can correct. Each goes to the Social library with a caption in the teacher’s words, ready for the Reel maker.',
  review: 'Finished YouTube cuts. Everything is editable: the stretch, the thumbnail’s words and all the text. Push to YouTube when it’s right.',
  published: 'Everything sent to YouTube from here.',
  skipped: 'Suggestions you passed on. They won’t be suggested again unless you bring them back.',
};
const addD = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

export default async function Videos({ searchParams }) {
  const user = await opsUser(canYouTube);
  const sp = await searchParams;
  const tab = TABS.some(t => t[0] === sp?.tab) ? sp.tab : 'choose';   // the old ?tab=week lands on Choose
  const s = await studio().catch(e => ({ error: e.message, proposals: [], earlier: [], review: [], published: [], skipped: [], clipsets: [], week: '' }));
  const today = todayET(), monday = addD(today, -((new Date(today + 'T12:00:00Z').getUTCDay() + 6) % 7));
  const thisWeek = iso => String(iso || '').slice(0, 10) >= monday;

  // This week's two slots
  const cutting = [...s.proposals, ...s.earlier].find(p => p.status === 'producing');
  const ytCut = [...s.published.filter(c => thisWeek(c.published_at)), ...s.review.filter(c => thisWeek(c.created_at))][0];
  const yt = ytCut ? { v: ytCut.yt_title || ytCut.source_title, sub: ytCut.status === 'published' ? 'On YouTube' : 'Waiting in YouTube review', href: '/ops/youtube?tab=' + (ytCut.status === 'published' ? 'published' : 'review') }
    : cutting ? { v: cutting.title, sub: 'Being cut for YouTube', href: '/ops/youtube?tab=review' } : null;
  const reelSet = s.clipsets.find(c => (c.clips || []).some(x => thisWeek(x.chosen_at)));
  const finding = s.clipsets.find(c => c.status === 'finding');
  const readySets = s.clipsets.filter(c => c.status === 'ready' && !(c.clips || []).some(x => x.drive_id));
  const reel = reelSet ? { v: reelSet.title, sub: 'Clip chosen · finish it in the Instagram Feed', href: '/ops/publish' }
    : readySets.length ? { v: `${readySets.length} set${readySets.length === 1 ? '' : 's'} of clips to choose from`, sub: 'Pick one for the week’s Reel', href: '/ops/youtube?tab=clips' }
    : finding ? { v: finding.title, sub: 'Finding clips…', href: '/ops/youtube?tab=clips' } : null;

  const count = { choose: s.proposals.filter(p => p.status === 'proposed').length, clips: s.clipsets.length, review: s.review.length, published: s.published.length, skipped: s.skipped.length };
  return (
    <Shell user={user} current="youtube" eyebrow={`Week of ${new Date(monday + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' })}`} title="Videos" desc={DESCS[tab]}>
      <div className="vid-week" aria-label="This week">
        {[['YouTube', yt], ['Instagram Reel', reel]].map(([k, slot]) => (
          <a key={k} className={`vid-slot${slot ? '' : ' empty'}`} href={slot?.href || '/ops/youtube?tab=choose'}>
            <span className="k">This week · {k}</span>
            <span className="v">{slot?.v || 'Nothing chosen yet'}</span>
            <span className="ops-help">{slot?.sub || 'Choose a video below'}</span>
          </a>))}
      </div>
      {s.error && <p className="ops-err" role="alert">Couldn’t load the video records: {s.error}</p>}
      {!dispatchConfigured() && <p className="ops-note">The video pipeline isn’t connected yet, so nothing here will start a cut or find clips. Add GITHUB_PIPELINE_TOKEN to the ep-ops project on Vercel.</p>}
      <nav className="ops-tabs" aria-label="Videos">
        {TABS.map(([k, name]) => <a key={k} href={`/ops/youtube?tab=${k}`} aria-current={k === tab ? 'page' : undefined}>{name}{count[k] ? <span className="chipn mono">{count[k]}</span> : null}</a>)}
      </nav>
      {tab === 'choose' && <Choose proposals={[...s.proposals, ...s.earlier]} series={SERIES} hasWeek={!!s.week} />}
      {tab === 'clips' && <ClipSets sets={s.clipsets} />}
      {tab === 'review' && <Review cuts={s.review} series={SERIES} privacy={PRIVACY} />}
      {tab === 'published' && <Published cuts={s.published} />}
      {tab === 'skipped' && <Skipped rows={s.skipped} series={SERIES} />}
      <p className="ops-note ops-foot">Suggestions for YouTube arrive every Monday and are transcribed straight away, so a cut usually takes 5–10 minutes. Reel clips take 10–15. Everything goes to YouTube as private unless you choose otherwise.</p>
    </Shell>
  );
}
