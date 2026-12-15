import Shell, { opsUser } from '../Shell';
import SiteEditor from '../content/SiteEditor';
import { canEditSite } from '@/lib/ops/nav';
import { MENTEE_TABLES } from '@/lib/ops/sitetables';

const first = v => (Array.isArray(v) ? v[0] : v) || '';

// Mentorship › Content: what mentees read on their pages, table by table (polls, reading list, weekly reading, assignments, teaching feedback,
// who mentors when, coming soon). Once Settings › Website copy › Sahṛdaya Upāya; the same editor and the same tabs on the calendar sheet.
export default async function ContentView({ searchParams }) {
  const user = await opsUser(canEditSite);
  const sp = await searchParams, keys = MENTEE_TABLES.map(t => t.key);
  const t = keys.includes(first(sp?.t)) ? first(sp.t) : keys.includes(first(sp?.s)) ? first(sp.s) : keys[0];
  return (
    <Shell user={user} current="mentorship" eyebrow="Sahṛdaya Upāya" title="What mentees see"
      desc="The tables behind the mentee pages. A change shows to mentees within a few minutes.">
      <SiteEditor key={t} only={keys} initial={t} base="/ops/mentorship?view=content&" />
    </Shell>
  );
}
