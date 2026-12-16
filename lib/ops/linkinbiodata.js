// Reading the link in bio's grid and buttons from the EP Social Engine sheet (light, cached reads: the page is public).
import { readPlain } from '@/lib/ops/store';
import { loadCalendar } from '@/lib/calendar';
import { etNow } from '@/lib/ops/socialengine';
import { bioFeed, buttonsOf } from '@/lib/ops/linkinbio';

const SHOW = { sheet: 'social', light: true };
export async function loadBio() {
  const [plan, lib, rules, cal] = await Promise.all([
    readPlain('Weekly Plan', SHOW),
    readPlain('Image Library', SHOW).catch(() => ({ rows: [] })),
    readPlain('Rules', SHOW).catch(() => ({ rows: [] })),
    loadCalendar().catch(() => []),
  ]);
  const library = Object.fromEntries(lib.rows.map(r => [r.values.image_id, r.values]).filter(([k]) => k));
  const events = Object.fromEntries(cal.map(e => [e.sched_id, e]).filter(([k]) => k));
  return { posts: bioFeed(plan.rows.map(r => r.values), { events, library, now: etNow() }), buttons: buttonsOf(rules.rows) };
}
