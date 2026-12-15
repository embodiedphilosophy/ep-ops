import { canEditSite } from '@/lib/ops/nav';
import { listOfferings, listAccessMap } from '@/lib/ops/offerings';
import { bucketOf, circleChanges, onboardingChanges, progress, missingCount, FIELD_NAMES } from '@/lib/ops/library';
import Shell, { opsUser } from '../Shell';
import Desk, { AddByLink, AccessMap } from './Desk';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Course Library — Embodied Philosophy', robots: { index: false, follow: false } };

const TITLES = { new: 'Being built', changed: 'Changed since publishing', published: 'Live', skipped: 'Off' };
const DESCS = { new: 'Every program gets its entry when it’s made in Program Design. These are still being filled in: open one to see what’s missing for the website, the member Library and Circle.', changed: 'Listings whose teacher onboarding (or Circle price or cover) changed after you published them.', published: 'Live on the website’s Course Library, the member Library, or both.', skipped: 'Set aside, or taken off the website. Nothing here shows anywhere.' };
const TABS = [['new', 'Being built'], ['changed', 'Changed'], ['published', 'Live'], ['skipped', 'Off']];

export default async function Library({ searchParams }) {
  const user = await opsUser(canEditSite);
  const sp = await searchParams;
  const tab = TABS.some(t => t[0] === sp?.tab) ? sp.tab : 'new';
  const [all, map] = await Promise.all([listOfferings().catch(() => []), listAccessMap().catch(() => [])]);
  const rows = all.map(o => ({
    id: o.offering_id, title: o.title, cover: o.cover_override || o.cover_url, price: o.price_label, circleStatus: o.circle_status, found: o.found_at, bucket: bucketOf(o),
    prefilled: !!o.onboarding_id, done: progress(o), status: o.status, publishedAt: o.published_at,
    circleChanged: circleChanges(o).map(f => FIELD_NAMES[f] || f), onboardingChanged: onboardingChanges(o).map(f => FIELD_NAMES[f] || f),
    paywall: o.circle_paywall_id, access: o.access, autoHidden: !!o.auto_hidden, missing: missingCount(o), series: o.series || '',
  }));
  const count = b => rows.filter(r => r.bucket === b).length;
  const paywalls = [...new Map(all.filter(o => o.circle_paywall_id).map(o => [o.circle_paywall_id, { id: o.circle_paywall_id, title: o.title }])).values()]
    .map(p => ({ ...p, ...(map.find(m => m.circle_id === p.id) || {}) }));
  return (
    <Shell user={user} current="library" eyebrow="Website" title={TITLES[tab]} desc={DESCS[tab]}
      head={<div className="ops-actions"><AddByLink /></div>}>
      <div className="ops-tiles" role="list">
        {[[count('new'), 'Being built'], [rows.filter(r => r.bucket === 'new' && r.missing === 0).length, 'Ready to publish'], [count('changed'), 'Changed'], [count('published'), 'Live']].map(([n, l]) => <div className="ops-tile" role="listitem" key={l}><span className="n">{n}</span><span className="l">{l}</span></div>)}
      </div>
      <nav className="ops-tabs" aria-label="Course Library">
        {TABS.map(([k, name]) => <a key={k} href={`/ops/course-library?tab=${k}`} aria-current={k === tab ? 'page' : undefined}>{name}<span className="chipn mono">{count(k)}</span></a>)}
      </nav>
      <Desk rows={rows.filter(r => r.bucket === tab).sort((a, b) => String(a.found).localeCompare(String(b.found)))} tab={tab} />
      <AccessMap paywalls={paywalls} />
      <p className="ops-note ops-foot">Each program’s entry is made with the program in Program Design and filled in here or from the program’s page. The price, checkout link and cover still come from Circle. Items that are Off stay hidden until you bring them back.</p>
    </Shell>
  );
}
