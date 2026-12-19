import { canEditSite } from '@/lib/ops/nav';
import { listOfferings, listAccessMap } from '@/lib/ops/offerings';
import { readTopicOrder } from '@/lib/ops/catalog';
import { bucketOf, circleChanges, onboardingChanges, missingCount, label, PROGRAMMES, TOPICS, FIELD_NAMES, programmeKey, inNewNames } from '@/lib/ops/library';
import Shell, { opsUser } from '../Shell';
import CourseList, { AddByLink, AccessMap } from './Desk';
import { TopicOrder, AddLibraryItem, MoveOldLibrary, Resort } from './LibraryAdmin';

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
  const topicOf = o => o.library === 'hide' ? '' : o.library_topic || label(PROGRAMMES, programmeKey(o.programme)) || 'Courses';
  const rows = all.map(o => {
    const bucket = bucketOf(o), live = o.status === 'published';
    return {
      cat: programmeKey(o.programme), topics: inNewNames(o).topics,
      id: o.offering_id, title: o.title || 'Untitled', cover: o.cover_override || o.cover_url, bucket, missing: missingCount(o), next: o.next_date || '',
      programme: label(PROGRAMMES, programmeKey(o.programme)),
      website: o.library === 'only' ? { word: 'Not on the website', cls: 'none' } : live ? { word: 'Live', cls: 'ok' } : bucket === 'skipped' ? { word: 'Off', cls: 'none' } : { word: 'Not yet', cls: 'soon' },
      library: !live || o.library === 'hide' ? { word: o.library === 'hide' ? 'Not shown' : 'Not yet', cls: o.library === 'hide' ? 'none' : 'soon' } : { word: topicOf(o), cls: 'ok' },
      circle: !o.circle_home && !(o.circle_course_id || o.circle_space_id) ? { word: 'Course or space?', cls: 'soon' }
        : { word: `${o.circle_home === 'space' ? 'Space' : 'Course'} · ${o.circle_course_id || o.circle_space_id ? 'built' : 'not built yet'}`, cls: o.circle_course_id || o.circle_space_id ? 'ok' : 'soon' },
      changed: [...circleChanges(o), ...onboardingChanges(o)].map(f => FIELD_NAMES[f] || f),
    };
  });
  // Browse by category and topic (Dec 19 2026), on top of the status filter
  const cat = PROGRAMMES.some(p => p[0] === sp?.cat) ? sp.cat : '', topic = TOPICS.includes(sp?.topic) ? sp.topic : '';
  const href = (over = {}) => { const q = new URLSearchParams(Object.entries({ show: show === 'all' ? '' : show, cat, topic, ...over }).filter(([, v]) => v)); return `/ops/course-library${q.size ? '?' + q : ''}`; };
  const count = k => k === 'all' ? rows.filter(r => r.bucket !== 'skipped').length : rows.filter(r => r.bucket === k).length;
  // Being built first (soonest first), then everything live A to Z
  const rank = r => ({ new: 0, changed: 1, published: 2, skipped: 3 }[r.bucket] ?? 4);
  const inStatus = rows.filter(r => show === 'all' ? r.bucket !== 'skipped' : r.bucket === show);
  const shown = inStatus.filter(r => (!cat || r.cat === cat) && (!topic || r.topics.includes(topic)))
    .sort((a, b) => rank(a) - rank(b) || (a.bucket === 'new' ? String(a.next || '9').localeCompare(String(b.next || '9')) : 0) || a.title.localeCompare(b.title));
  const used = [...new Set(all.filter(o => o.status === 'published').map(topicOf).filter(Boolean))];
  const topics = [...order.filter(t => used.includes(t)), ...used.filter(t => !order.includes(t))];
  // anything still under the names used before Dec 19 2026 (or never sorted) opens the re-sort fold
  const unsorted = all.filter(o => !o.skipped && o.library !== 'only' && (inNewNames(o).legacy || !o.programme || !o.kind)).length;
  const moved = all.some(o => o.library_topic || o.library === 'only' || o.library === 'hide');
  const paywalls = [...new Map(all.filter(o => o.circle_paywall_id).map(o => [o.circle_paywall_id, { id: o.circle_paywall_id, title: o.title }])).values()]
    .map(p => ({ ...p, ...(map.find(m => m.circle_id === p.id) || {}) }));
  return (
    <Shell user={user} current="course-library" eyebrow="Website" title="Course Library"
      desc="Every course and space EP runs, in one place. Each has one form for its card on the website, its place in the member Library and its home in Circle. Programs get theirs when they’re made in Program Design."
      head={<div className="ops-actions"><AddByLink /></div>}>
      {!moved && <MoveOldLibrary />}
      <nav className="ops-filters" aria-label="Show">
        {SHOW.map(([k, name]) => <a key={k} href={href({ show: k === 'all' ? '' : k })} aria-current={k === show ? 'page' : undefined}>{name} <span className="chipn mono">{count(k)}</span></a>)}
      </nav>
      <nav className="ops-filters ops-lib-cats" aria-label="Category">
        <a href={href({ cat: '' })} aria-current={!cat ? 'page' : undefined}>Every category</a>
        {PROGRAMMES.map(([k, name]) => <a key={k} href={href({ cat: k })} aria-current={k === cat ? 'page' : undefined}>{name} <span className="chipn mono">{inStatus.filter(r => r.cat === k).length}</span></a>)}
      </nav>
      <nav className="ops-filters ops-lib-cats" aria-label="Topic">
        <a href={href({ topic: '' })} aria-current={!topic ? 'page' : undefined}>Every topic</a>
        {TOPICS.map(t => <a key={t} href={href({ topic: t })} aria-current={t === topic ? 'page' : undefined}>{t} <span className="chipn mono">{inStatus.filter(r => r.topics.includes(t)).length}</span></a>)}
      </nav>
      <details className="ops-done ops-lib-more" open={unsorted > 0}>
        <summary>Re-sort into the categories, kinds and topics{unsorted > 0 && <> <span className="chipn mono">{unsorted}</span></>}</summary>
        <p className="ops-more">Categories: {PROGRAMMES.map(p => p[1]).join(' · ')}. Ops suggests a category, kind and topics for every course from its old ones, its title and its description. Check each one, change what’s wrong, then save the ones you’ve ticked. Live courses update on the website straight away.</p>
        <Resort />
      </details>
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
