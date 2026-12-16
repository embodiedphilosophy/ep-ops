import Shell, { opsUser } from '../Shell';
import { isStaff, canEditEvents } from '@/lib/ops/nav';
import PublishCalendar from './PublishCalendar';
import '../social/social.css';
import './publish.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Social — Embodied Philosophy', robots: { index: false, follow: false } };
const first = v => (Array.isArray(v) ? v[0] : v) || '';

// Social (Dec 15 2026): the preset week of seven posts. A post (Compose) and This Week at EP open as popups over it; their addresses
// (?view=compose&…, ?view=this-week) open the page with that popup already open.
export default async function Page({ searchParams, compose = false, thisWeek = false } = {}) {
  const user = await opsUser(isStaff);
  const sp = (await searchParams) || {};
  const open = compose ? { row: first(sp.row), type: first(sp.type), date: first(sp.date), kind: first(sp.kind), concept: first(sp.concept), seeded: !!sp.seed, make: first(sp.make), full: !!sp.full } : thisWeek ? { thisWeek: true, date: first(sp.date) } : null;
  return (
    <Shell user={user} current="publish">
      <PublishCalendar compose={open} canSchedule={canEditEvents(user)} />
    </Shell>
  );
}
