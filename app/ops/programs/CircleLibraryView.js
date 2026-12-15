import Shell, { opsUser } from '../Shell';
import { canEditSite } from '@/lib/ops/nav';
import { listOfferings } from '@/lib/ops/offerings';
import { readTopicOrder } from '@/lib/ops/catalog';
import { readPlain } from '@/lib/ops/store';
import { PROGRAMMES, label } from '@/lib/ops/library';
import { SITE_PROGRAMME } from '@/lib/ops/librarymove';
import { TopicOrder, AddLibraryItem, MoveOldLibrary } from './LibraryAdmin';

export const dynamic = 'force-dynamic';

// Website › Course Library › Member Library (Dec 15 2026). The Library page in Circle reads the Course Library catalog alone: each
// entry says whether it shows there, under which topic and level (set on the entry's own page). Here: the order of the topics, items
// that are only in the Library (a pathway, a season's space), what each topic holds, and, once, the move off the two old sheets.
export default async function CircleLibraryView() {
  const user = await opsUser(canEditSite);
  const [all, order, oldItems] = await Promise.all([listOfferings().catch(() => []), readTopicOrder().catch(() => []), Promise.all(['Library Items', 'Library Topics'].map(t => readPlain(t, { light: true }).then(r => r.rows.length).catch(() => 0))).then(([a, b]) => a + b)]);
  // What the Library shows: published entries not set to "website only", under their topic (or their programme, as the website does)
  const shown = all.filter(o => o.status === 'published' && o.library !== 'hide');
  const topicOf = o => o.library_topic || SITE_PROGRAMME[o.programme] || 'Courses';
  const used = [...new Set(shown.map(topicOf))];
  const topics = [...order.filter(t => used.includes(t)), ...used.filter(t => !order.includes(t))];
  const moved = all.some(o => o.library_topic || o.library === 'only' || o.library === 'hide');
  return (
    <Shell user={user} current="course-library" eyebrow="Website · Course Library" title="Member Library"
      desc="What members find on the Library page in Circle. It reads the Course Library: each entry’s own page says whether it shows here, and under which topic and level.">
      {!moved && <MoveOldLibrary />}
      <section className="ops-col">
        <h2>Topics, in order</h2>
        <TopicOrder initial={order.length ? order : topics} />
      </section>
      <section className="ops-col">
        <h2>In the Library <span>{shown.length}</span></h2>
        {topics.length === 0 ? <p className="ops-empty">Nothing yet. Published Course Library entries show here, and items added below.</p> : topics.map(t => (
          <div key={t} className="ops-lib-topic">
            <h3 className="ops-o2o-h3">{t}</h3>
            <ul className="ops-my-grid">{shown.filter(o => topicOf(o) === t || o.library_topic_2 === t).sort((a, b) => a.title.localeCompare(b.title)).map(o => (
              <li key={o.offering_id}><span><a href={`/ops/programs/library/${encodeURIComponent(o.offering_id)}`}>{o.title}</a>{o.library_topic_2 === t && ' (also here)'}</span>
                <b>{o.library === 'only' ? 'Library only' : label(PROGRAMMES, o.programme) || 'On the website'}{o.library_level ? ` · ${o.library_level}` : ''}</b></li>))}</ul>
          </div>))}
      </section>
      <section className="ops-col">
        <h2>Add an item only for the Library</h2>
        <p className="ops-more">For something that isn’t a course on the website: a learning pathway, a season’s space, a recording collection. Courses on the website are added from Circle on the Course Library desk.</p>
        <AddLibraryItem topics={topics} />
      </section>
      {moved && oldItems > 0 && <p className="ops-more">The old “Library Items” and “Library Topics” sheets are no longer read. They’re kept as they were, for reference.</p>}
    </Shell>
  );
}
