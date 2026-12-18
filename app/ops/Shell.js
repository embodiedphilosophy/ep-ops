import { Suspense, cache } from 'react';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/ops/auth';
import { listTasks } from '@/lib/ops/taskstore';
import { dedupe, needsYouFor } from '@/lib/ops/tasks';
import { navFor, isTeacher, isStaff, isDirectorOrGM, SIDEBAR, placeOf } from '@/lib/ops/nav';
import { clockAvailable } from '@/lib/ops/hours';
import ClockWidget from './ClockWidget';

// The signed-in user for an ops page, or off to sign in. `allow` narrows who may open the page.
export async function opsUser(allow = () => true) {
  const user = await currentUser();
  if (!user) redirect('/ops/login');
  if (!allow(user)) redirect('/ops');
  return user;
}

// Today's count: exactly the "Needs you" list on Today (late or due this week, or waiting on you)
const needsYouCount = cache(async function needsYouCount(user) {
  try { return needsYouFor(user, dedupe(await listTasks())).list.length; } catch { return 0; }
});

const initials = name => String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('');
const roleOf = u => u.director ? 'Director' : isTeacher(u) ? 'Teacher' : (String(u.type || '').replace(/^./, c => c.toUpperCase()) || 'Team');

// Invitations that need a reply (the badge on Teachers); light cached reads, and never a reason for a page not to load
const inboxCount = cache(async function inboxCount() {
  try {
    const [{ loadInvites }, { loadMessages }, { buildThreads, folderCounts }, { todayET }] = await Promise.all([import('@/lib/ops/faculty'), import('@/lib/ops/inbox'), import('@/lib/ops/inboxthreads'), import('@/lib/events')]);
    const [inv, msgs] = await Promise.all([loadInvites(), loadMessages()]);
    return folderCounts(buildThreads(inv, msgs, { today: todayET() })).needs;
  } catch { return 0; }
});
// A sidebar count, drawn after the page itself: the page never waits for it (Dec 2026: the two counts read the task list and the
// invitation inbox before every page, one after the other, so a slow sheet read held up the whole dashboard)
// Errors & Fixes: the reports still waiting, for the fixer and the directors (one light cached read)
const fixesCount = cache(async function fixesCount() {
  try { const { openFixCount } = await import('@/lib/ops/fixes'); return await openFixCount(); } catch { return 0; }
});
const BADGES = { home: needsYouCount, teachers: () => inboxCount(), fixes: u => (isDirectorOrGM(u) ? fixesCount() : 0) };
async function Badge({ which, user }) {
  const n = await BADGES[which](user);
  return n ? <span className="ops-badge" aria-label={`${n} need action`}>{n}</span> : null;
}
// A closed category's heading carries its places' counts added up, so nothing waiting is hidden by folding it away
async function CatBadge({ keys, user }) {
  const n = (await Promise.all(keys.map(k => BADGES[k](user)))).reduce((a, b) => a + (Number(b) || 0), 0);
  return n ? <span className="ops-badge" aria-label={`${n} need action`}>{n}</span> : null;
}
// Sidebar and page header shared by every ops page. A terra count shows only when something needs action.
// eyebrow: the small line over the page title (a date, a range, what the page covers).
// tabs: a place's views (Programs, Launches, Library…). Always the first row of the header, above the title, so it never moves between views;
// tabsBelow puts them just under the header's line instead (Tasks & Workflows, Dec 18 2026).
export default async function Shell({ user, current, title, titleEl, eyebrow, desc, head, tabs, tabsBelow = false, children }) {
  const items = navFor(user);
  const staff = isStaff(user);
  const link = i => (
    <a key={i.key} href={i.href} className={i.feat ? 'nav-start' : undefined} aria-current={i.key === placeOf(current) ? 'page' : undefined}>
      {i.label}
      {staff && BADGES[i.key] ? <Suspense fallback={null}><Badge which={i.key} user={user} /></Suspense> : null}
    </a>
  );
  const main = items.filter(i => i.group !== 'more'), more = items.filter(i => i.group === 'more');
  // Categories (Dec 15 2026): Programs, Marketing, Content, Support, each a drop-down. The one holding the page you're on starts open;
  // a closed one shows its counts on its heading. A category with only one place you can see is just that place (a teacher sees
  // Programs, not Programs › Programs).
  const here = placeOf(current), cats = [];
  for (const i of main) { const c = i.cat && cats.find(x => x.name === i.cat); if (c) c.items.push(i); else cats.push({ name: i.cat, items: [i] }); }
  const withHeads = cats.flatMap(c => {
    if (!c.name || c.items.length < 2) return c.items.map(link);
    const counted = staff ? c.items.filter(i => BADGES[i.key]).map(i => i.key) : [];
    return [
      <details key={`c-${c.name}`} className="ops-nav-cat" open={c.items.some(i => i.key === here) || undefined}>
        <summary>
          <span>{c.name}</span>
          {counted.length > 0 && <Suspense fallback={null}><CatBadge keys={counted} user={user} /></Suspense>}
        </summary>
        <div className="ops-nav-cat-items">{c.items.map(link)}</div>
      </details>,
    ];
  });
  return (
    <div className={`ops-shell${SIDEBAR === 'pine' ? ' pine' : ''}${here === 'programs' ? ' pd' : ''}`}>
      <aside className="ops-side">
        <a href="/ops" className="ops-brand"><img src={`/brand/ep-wordmark-${SIDEBAR === 'pine' ? 'white' : 'black'}.png`} alt="Embodied Philosophy" width={184} height={45} /></a>
        {items.length > 1 && <form action="/ops/search" className="ops-search" role="search"><input name="q" placeholder="Search" aria-label="Search the dashboard" /></form>}
        {items.length > 1 && <nav className="ops-nav" aria-label="Dashboard">{withHeads}</nav>}
        {more.length > 0 && <nav className="ops-nav more" aria-label="More">{more.map(link)}</nav>}
        {isStaff(user) && !user.director && clockAvailable() && <ClockWidget tags={user.roles || []} />}
        <div className="ops-me">
          <span className="av" aria-hidden="true">{initials(user.name)}</span>
          <span><b>{user.name}</b><small>{roleOf(user)} · <a href="/api/ops/logout">Sign out</a></small></span>
        </div>
      </aside>
      <main className="ops"><div className="ops-page">
        {(title || titleEl || head || tabs) && (
          <div className="ops-head">
            {(title || titleEl) && <div className="ttl">{eyebrow && <span className="ops-eyebrow">{eyebrow}</span>}{titleEl || <h1>{title}</h1>}{desc && <p className="ops-desc">{desc}</p>}</div>}
            {head}
            {tabs && !tabsBelow && <div className="ops-placetabs">{tabs}</div>}
          </div>
        )}
        {tabs && tabsBelow && <div className="ops-placetabs below">{tabs}</div>}
        {children}
      </div></main>
    </div>
  );
}
