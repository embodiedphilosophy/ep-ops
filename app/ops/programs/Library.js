import { canEditSite } from '@/lib/ops/nav';
import { listOfferings, listAccessMap } from '@/lib/ops/offerings';
import { readTopicOrder } from '@/lib/ops/catalog';
import { bucketOf, circleChanges, onboardingChanges, missingCount, label, PROGRAMMES, FIELD_NAMES } from '@/lib/ops/library';
import { SITE_PROGRAMME } from '@/lib/ops/librarymove';
import Shell, { opsUser } from '../Shell';
import CourseList, { AddByLink, AccessMap } from './Desk';
import { TopicOrder, AddLibraryItem, MoveOldLibrary } from './LibraryAdmin';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Course Library — Embodied Philosophy', robots: { index: false, follow: false } };

// Website › Course Library (Dec 15 2026, Jake: one library). Every course and space EP runs in one list; each row says where it is (the
// website, the member Library, Circle) and what's missing, and opens its one form (app/ops/programs/library/[id]). The member Library's
// topic order, items only for the Library and the Circle paywall map sit underneath, folded.
const SHOW = [['all', 'All'], ['new', 'Being built'], ['published', 'Live'], ['changed', 'Changed'], ['skipped', 'Off']];

export default async function Library({ searchParams }) {
  const user = await opsUser(canEditSite);
  const sp = await searchParams;
  const show = SHOW.some(s => s[0] === sp?.show) ? sp.show : (sp?.tab && SHOW.some(s => s[0] === sp.tab) ? sp.tab : 'all');
  const [all, map, order] = await Promise.all([listOfferings().catch(() => []), listAccessMap().catch(() => []), readTopicOrder().catch(() => [])]);
  const topicOf = o => o.library === 'hide' ? '' : o.library_topic || SITE_PROGRAMME[o.programme] || 'Courses';
  const rows = all.map(o => {
    const bucket = bucketOf(o), live = o.status === 'published';
    return {
      id: o.offering_id, title: o.title || 'Untitled', cover: o.cover_override || o.cover_url, bucket, missing: missingCount(o), next: o.next_date || '',
      programme: label(PROGRAMMES, o.programme),
      website: o.library === 'only' ? { word: 'Not on the website', cls: 'none' } : live ? { word: 'Live', cls: 'ok' } : bucket === 'skipped' ? { word: 'Off', cls: 'none' } : { word: 'Not yet', cls: 'soon' },
      library: !live || o.library === 'hide' ? { word: o.library === 'hide' ? 'Not shown' : 'Not yet', cls: o.library === 'hide' ? 'none' : 'soon' } : { word: topicOf(o), cls: 'ok' },
      circle: !o.circle_home && !(o.circle_course_id || o.circle_space_id) ? { word: 'Course or space?', cls: 'soon' }
        : { word: `${o.circle_home === 'space' ? 'Space' : 'Course'} · ${o.circle_course_id || o.circle_space_id ? 'built' : 'not built yet'}`, cls: o.circle_course_id || o.circle_space_id ? 'ok' : 'soon' },
      changed: [...circleChanges(o), ...onboardingChanges(o)].map(f => FIELD_NAMES[f] || f),
    };
  });
  const count = k => k === 'all' ? rows.filter(r => r.bucket !== 'skipped').length : rows.filter(r => r.bucket === k).length;
  // Being built first (soonest first), then everything live A to Z
  const rank = r => ({ new: 0, changed: 1, published: 2, skipped: 3 }[r.bucket] ?? 4);
  const shown = rows.filter(r => show === 'all' ? r.bucket !== 'skipped' : r.bucket === show)
    .sort((a, b) => rank(a) - rank(b) || (a.bucket === 'new' ? String(a.next || '9').localeCompare(String(b.next || '9')) : 0) || a.title.localeCompare(b.title));
  const used = [...new Set(all.filter(o => o.status === 'published').map(topicOf).filter(Boolean))];
  const topics = [...order.filter(t => used.includes(t)), ...used.filter(t => !order.includes(t))];
  const moved = all.some(o => o.library_topic || o.library === 'only' || o.library === 'hide');
  const paywalls = [...new Map(all.filter(o => o.circle_paywall_id).map(o => [o.circle_paywall_id, { id: o.circle_paywall_id, title: o.title }])).values()]
    .map(p => ({ ...p, ...(map.find(m => m.circle_id === p.id) || {}) }));
  return (
    <Shell user={user} current="course-library" eyebrow="Website" title="Course Library"
      desc="Every course and space EP runs, in one place. Each has one form for its card on the website, its place in the member Library and its home in Circle. Programs get theirs when they’re made in Program Design."
      head={<div className="ops-actions"><AddByLink /></div>}>
      {!moved && <MoveOldLibrary />}
      <nav className="ops-filters" aria-label="Show">
        {SHOW.map(([k, name]) => <a key={k} href={k === 'all' ? '/ops/course-library' : `/ops/course-library?show=${k}`} aria-current={k === show ? 'page' : undefined}>{name} <span className="chipn mono">{count(k)}</span></a>)}
      </nav>
      <CourseList rows={shown} show={show} />
      <details className="ops-done ops-lib-more">
        <summary>Topics in the member Library, in order</summary>
        <p className="ops-more">The headings members see on the Library page in Circle. Each course’s topic is set on its own form.</p>
        <TopicOrder initial={order.length ? order : topics} />
      </details>
      <details className="ops-done ops-lib-more">
        <summary>Add something only for the member Library</summary>
        <p className="ops-more">For what isn’t a course on the website: a learning pathway, a season’s space, a recording collection.</p>
        <AddLibraryItem topics={topics} />
      </details>
      {paywalls.length > 0 && <details className="ops-done ops-lib-more"><summary>Circle paywalls and access levels</summary><AccessMap paywalls={paywalls} /></details>}
    </Shell>
  );
}
