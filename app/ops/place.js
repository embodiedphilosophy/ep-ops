import { redirect, forbidden } from 'next/navigation';
import Shell from './Shell';
import AdsNav from './marketing/AdsNav';
import { currentUser } from '@/lib/ops/auth';
import { viewsFor, canSupport, canEditSite, isDirectorOrGM } from '@/lib/ops/nav';
import { oldSettingsAddress } from '@/lib/ops/settingsgroups';

// One of the places. A place is a page with views (tabs); each view shows what the old page showed, using that page's own
// components, data and API calls (the old page runs and its content is placed inside the one shared shell). Nothing is re-implemented.
// Settings: the four groups are one page given the group's name (app/ops/settings/Group.js)
const group = g => async () => { const { default: Group } = await import('./settings/Group'); return { default: p => Group({ group: g, ...p }) }; };
// The programs list as Master Schedule (a fixed layout) or Program Design's "Needs filling in"
const idx = (mode, layout) => async () => { const { default: Index } = await import('./programs/Index'); return { default: p => Index({ ...p, mode, layout }) }; };
const LOADERS = {
  // Master Schedule and Program Design (Dec 15 2026): the programs list (programs/Index.js) in a fixed layout, or as "Needs filling in"
  schedule: { calendar: idx('schedule', 'calendar'), programs: idx('schedule', ''), sessions: idx('schedule', 'sessions') },
  programs: {
    todo: idx('design', ''),
    reminders: () => import('./publish/RemindersView'), 'email-week': () => import('./publish/WeekView'),
  },
  // Website (Dec 15 2026): the Course Library (with the member Library in Circle) and the landing pages, once Program Design › Library & pages
  'course-library': { library: () => import('./programs/Library') },
  // Programming › Tasks & Workflows (Dec 18 2026): All tasks (was Today's second tab) and Workflows (was a link in Program Design)
  tasks: { all: () => import('./today/TasksView'), workflows: () => import('./programs/Workflows') },
  // Support › Retreat Bookings (Dec 17 2026, was a Program Design tab)
  retreats: { bookings: () => import('./programs/RetreatsView') },
  enrollments: { now: () => import('./enrollments/EnrollmentsView') },
  'landing-pages': { landing: () => import('./programs/Landing') },
  // Marketing (Dec 17 2026): the calendar, Email Promotions (with the launch and promo-email tools that were under Campaigns), Ad Campaigns
  // (with Live, the plan's table, building by hand and ideas; Rules & automation and What works open as its side panels) and Performance
  marketing: { month: () => import('./marketing/CalendarView') },
  emails: {
    promotions: () => import('./marketing/EmailsView'),
    launches: () => import('./programs/LaunchesView'), emails: () => import('./content/page'),
    'compose-email': () => import('./programs/EmailComposeView'), kit: () => import('./publish/EmailsView'),
  },
  campaigns: {
    overview: () => import('./marketing/AdsView'), live: () => import('./ads/LiveView'), works: () => import('./ads/WorksView'), rules: () => import('./ads/SettingsView'),
    how: () => import('./marketing/AdsHow'),
    build: () => import('./marketing/BuildView'), calendar: () => import('./ads/CalendarView'), campaigns: () => import('./ads/CampaignsView'), next: () => import('./ads/NextView'),
    uploads: () => import('./ads/UploadsView'),
  },
  teachers: { reminders: () => import('./teachers/RemindersView'), planning: () => import('./teachers/PlanningView'), directory: () => import('./teachers/DirectoryView'), sessions: () => import('./teachers/SessionsView'), invitations: () => import('./staff/InvitationsView'), onboarding: () => import('./staff/OnboardingView'), review: () => import('./staff/ReviewView'), match: () => import('./teachers/MatchView') },
  staff: { directory: () => import('./staff/Directory'), hours: () => import('./staff/Hours') },
  publish: {
    calendar: () => import('./publish/CalendarView'), compose: () => import('./publish/ComposeView'), 'this-week': () => import('./publish/ThisWeekView'), create: () => import('./publish/CreateView'), media: () => import('./publish/MediaView'),
    library: () => import('./publish/LibraryView'), review: () => import('./publish/CalendarView'), published: () => import('./publish/CalendarView'),
    settings: () => import('./publish/CalendarView'),
  },
  youtube: { studio: () => import('./publish/VideoView'), cut: () => import('./youtube/CutView') },
  scaffolding: { issues: () => import('./publish/NewsletterView') },
  helpdesk: { overview: () => import('./helpdesk/Overview'), support: () => import('./helpdesk/SupportView'), ce: () => import('./helpdesk/CeView') },
  // Mentorship (Dec 2026): the Sahṛdaya Upāya pages that were in Helpdesk, and the mentee tables that were in Settings. Surveys and Partners are
  // the mentee year page opened on that part (?tab=), so their old links keep working.
  mentorship: {
    overview: () => import('./mentorship/Overview'), year: () => import('./mentorship/MenteeView'), 'one-to-ones': () => import('./mentorship/OneToOnesView'),
    content: () => import('./mentorship/ContentView'), pods: () => import('./mentorship/PodsView'),
    surveys: () => import('./mentorship/MenteeView'), partners: () => import('./mentorship/MenteeView'),
  },
  // Performance (Dec 17 2026): emails, the Practice Report and ads together. Its older tabs moved to Ad Campaigns (movedTo below).
  ads: { results: () => import('./marketing/ResultsView') },
  tarka: { archive: () => import('./tarka/ArchiveView'), discover: () => import('./tarka/DiscoverView'), queue: () => import('./tarka/QueueView'), substack: () => import('./tarka/SubstackView'), republished: () => import('./tarka/RepublishedView'), setup: () => import('./tarka/SetupView') },
  business: { finance: () => import('./business/FinanceView'), forecast: () => import('./business/ForecastView'), payroll: () => import('./business/PayrollView') },
  settings: { team: group('team'), templates: group('templates'), website: group('website'), connections: group('connections') },
};
// What each Ad Campaigns view is for, under its title (the older ads pages carry their own words from when they were Ads tabs)
const CAMPAIGN_DESC = {
  live: 'What is running in your Meta account, whether it is making money, and the buttons to pause or change it.',
  next: 'Ideas that can become drafts, and tests worth running.',
  works: 'Read from the ads already run: patterns, not proof. Nothing here changes anything in Meta.',
  uploads: 'Pictures and videos for the ads. Upload them here with a note; whoever builds the ads uses them and marks them used.',
  rules: 'What changes by itself each morning, who does it, and the defaults every new campaign gets.',
};
const RENAME = { campaigns: { title: 'Ad Campaigns', eyebrow: 'Marketing' }, ads: { title: 'Performance', eyebrow: 'Marketing' }, emails: { title: 'Email Promotions', eyebrow: 'Marketing' } };
const first = v => (Array.isArray(v) ? v[0] : v) || '';
const ADS_OLD = { suggestions: ['next', 'suggestions'], experiments: ['next', 'experiments'], learned: ['works', 'learned'], creative: ['works', 'creative'], library: ['works', 'library'],
  insights: ['works', 'insights'], customers: ['works', 'customers'], safety: ['settings', 'safety'], autonomy: ['settings', 'autonomy'] };

// Which view the address asks for: ?view=, or the older query strings that used to pick a page. Returns the view and the query the view's
// page should see (a few older addresses are really a view plus a setting).
function wanted(place, sp) {
  const v = first(sp.view);
  // The task list's older addresses (/ops/tasks?show=late, ?who=…, ?event=…, ?kind=…) open All tasks, not Workflows
  if (place === 'tasks' && !v && ['show', 'who', 'event', 'kind'].some(k => first(sp[k]))) return { view: 'all', sp };
  // Teachers: the older Faculty and Teacher profiles addresses (?tab=invitations, ?tab=onboarding, ?needs=profile&tab=review)
  if (place === 'teachers' && !v) { const t = first(sp.tab); if (t === 'invitations' || t === 'onboarding') return { view: t, sp }; if (t === 'review' && first(sp.needs) === 'profile') return { view: 'review', sp }; }
  // Settings: the older ?t=<table> and ?view=tables | team | social-rules | reminders addresses open the right group and section
  if (place === 'settings') { const o = oldSettingsAddress(sp); if (o) return { view: o.view || '', sp: { ...sp, ...o } }; }
  // Ads: the older tabs (?view=safety, ?view=learned…) open their part of the new tab, so links in alerts and emails keep working
  if (place === 'campaigns' && ADS_OLD[v]?.[0] === 'next') return { view: 'next', sp: { ...sp, view: 'next', part: ADS_OLD[v][1] } };
  // Students: the older Surveys and Partners views are tabs of the Mentee year (the old Settings pages)
  // Mentorship › Surveys and Partners are the mentee year page on that part
  if (place === 'mentorship' && (v === 'surveys' || v === 'partners')) return { view: v, sp: { ...sp, tab: v } };
  if (place === 'mentorship' && v === 'year' && (first(sp.tab) === 'surveys' || first(sp.tab) === 'partners')) return { view: first(sp.tab), sp };
  return { view: v, sp };
}
// Which view an address with no ?view= opens: the first the role may see, except that someone whose work here is only Support (Ichha) opens on Support
// (Settings: a director opens on Templates, as the old All settings did; others on Website copy if they edit the site, else their first group)
const defaultView = (place, user, views) => views.length && ((place === 'helpdesk' && canSupport(user) && !canEditSite(user) && views.find(v => v.key === 'support'))
  || (place === 'settings' && (user.director ? views.find(v => v.key === 'templates') : views.find(v => v.key === 'website'))) || views.find(v => !v.hidden) || views[0]);
// What the old page needs as its `params` (the social sections were one page with a section name)
const paramsFor = (place, view, sp, extra) => (place === 'publish' && view === 'library') ? { section: view }
  : extra || {};

// Views that moved to Marketing › Campaigns (Dec 15 2026). An older address (in an email, an alert, a task, a link inside another page)
// still lands: same view and query, new path. Ads' older Suggestions and Experiments addresses are parts of Next steps.
const MOVED = { programs: ['launches', 'emails', 'compose-email', 'kit'], campaigns: ['launches', 'emails', 'compose-email', 'kit'],
  ads: ['calendar', 'campaigns', 'next', 'suggestions', 'experiments', 'live', 'overview', 'works', 'settings', 'learned', 'creative', 'library', 'insights', 'customers', 'safety', 'autonomy'] };
// Dec 17 2026: Performance's older tabs live on Ad Campaigns. Live is a view there; What works and Settings are its side panels (Settings is
// "Rules & automation"); each older part (?view=learned, ?view=safety…) opens its panel on that part.
const PANEL_OF = { works: 'works', settings: 'rules', learned: 'works', creative: 'works', library: 'works', insights: 'works', customers: 'works', safety: 'rules', autonomy: 'rules' };   // (Dec 18 2026: pages of their own now, no longer panels)
// Dec 15 2026: Program Design's Library & pages became the Website group, its teacher reminders a Teacher Outreach tab, and its list's
// layouts (?layout=calendar|sessions|list|year) the Master Schedule's tabs (the Year timeline is gone: it opens the calendar)
const MOVED_TO = { 'course-library': { 'circle-library': ['course-library', ''] }, programs: { library: ['course-library', 'library'], 'circle-library': ['course-library', 'library'], landing: ['landing-pages', 'landing'], 'teacher-reminders': ['teachers', 'reminders'], index: ['schedule', ''], retreats: ['retreats', ''] } };
const LAYOUT_TO = { calendar: 'calendar', year: 'calendar', sessions: 'sessions', list: 'programs' };
function movedTo(place, sp) {
  const v = first(sp.view);
  // Dec 18 2026: the calendar is on This Week (/ops). /ops/schedule (its calendar view) goes there, keeping the month or day it showed;
  // its hidden Programs and All Sessions lists (?view=programs|sessions) still open here.
  if (place === 'schedule' && (!v || v === 'calendar')) {
    const q = new URLSearchParams(Object.entries({ cal: first(sp.cal), d: first(sp.d) }).filter(([, x]) => x)).toString();
    return `/ops${q ? `?${q}` : ''}`;
  }
  const qs = q => new URLSearchParams(Object.entries(q).filter(([, x]) => x)).toString();
  const all = () => Object.fromEntries(Object.entries(sp).map(([k, x]) => [k, first(x)]));
  // Replays stopped being a Program Design tab (Dec 15 2026): one that didn't post is a notice on Today
  if (place === 'programs' && v === 'recordings') return '/ops#replays';
  if (MOVED_TO[place]?.[v]) { const [to, view] = MOVED_TO[place][v]; const q = qs({ ...all(), view }); return `/ops/${to}${q ? `?${q}` : ''}`; }
  if (place === 'programs' && !v && (LAYOUT_TO[first(sp.layout)] || first(sp.by) === 'session')) {
    const q = qs({ ...all(), layout: first(sp.layout) === 'list' ? 'list' : '', by: '', view: first(sp.by) === 'session' ? 'sessions' : LAYOUT_TO[first(sp.layout)] });   // ?layout=list keeps the plain table
    return `/ops/schedule?${q}`;
  }
  if (!MOVED[place]?.includes(v)) return null;
  const q = { ...Object.fromEntries(Object.entries(sp).map(([k, x]) => [k, first(x)])) };
  const go = (path, o) => `${path}?${new URLSearchParams(Object.entries(o).filter(([, x]) => x)).toString()}`.replace(/\?$/, '');
  if (place === 'programs' || place === 'campaigns') return go('/ops/emails', q);
  if (PANEL_OF[v]) return go('/ops/campaigns', { ...q, view: PANEL_OF[v], part: q.part || (ADS_OLD[v] ? ADS_OLD[v][1] : '') });
  if (v === 'live' || v === 'overview') return go('/ops/campaigns', { ...q, view: 'live' });
  if (ADS_OLD[v]) Object.assign(q, { view: ADS_OLD[v][0], part: ADS_OLD[v][1] });
  return go('/ops/campaigns', q);
}

export async function renderPlace(place, { searchParams, params } = {}) {
  const sp0 = (await searchParams) || {}, user = await currentUser();
  if (!user) redirect('/ops/login');
  const moved = movedTo(place, sp0);
  if (moved) redirect(moved);
  const views = viewsFor(place, user);
  // Staff is for the Director and GM: anyone else gets a 403, not a redirect
  if (place === 'staff' && !isDirectorOrGM(user)) forbidden();
  if (!views.length) { if (place === 'business') forbidden(); redirect('/ops'); } // a teacher's sessions are on This Week's calendar
  const { view: want, sp } = wanted(place, sp0);
  const home = defaultView(place, user, views), view = views.find(v => v.key === want) || home;
  const mod = await LOADERS[place][view.key]();
  const props = { searchParams: Promise.resolve(sp), params: Promise.resolve(paramsFor(place, view.key, sp, await params)) };
  // the old pages that read ?tab= for their own tabs keep working: the Promo emails view is the Content page's email tab
  if (place === 'emails' && view.key === 'emails') props.searchParams = Promise.resolve({ ...sp, tab: 'email' });
  const el = await mod.default(props);
  const qs = o => new URLSearchParams(Object.entries(o).filter(([, v]) => v)).toString();
  // hidden views open by address only; a hidden view that is open lights the tab it belongs to (`under`). A hidden view whose tab the role
  // can't see is shown as a tab of its own, so nobody loses a page they could open before.
  const has = k => views.some(v => v.key === k && !v.hidden);
  const shown = views.filter(v => !v.hidden || (v.under && !has(v.under))), lit = view.hidden && view.under && has(view.under) ? view.under : view.key;
  const tabs = shown.length > 1 && (
    <nav className="ops-filters" aria-label={`${place} views`}>
      {shown.map(v => <a key={v.key} href={`/ops/${place}${v === home ? '' : `?${qs({ view: v.key })}`}`} aria-current={v.key === lit ? 'page' : undefined}>{v.label}</a>)}
    </nav>);
  // A tab with parts (hidden views marked `part`, under it): a row of chips at the top of the page, the tab's own page first (its `partLabel`)
  const parent = views.find(v => v.key === lit && !v.hidden), parts = parent ? views.filter(v => v.part && v.under === parent.key) : [];
  const subnav = parts.length > 0 && (
    <nav className="sf-chips ops-parts" aria-label={`In ${parent.label}`} key="parts">
      {[parent, ...parts].map(v => <a key={v.key} href={`/ops/${place}${v === home ? '' : `?${qs({ view: v.key })}`}`} aria-current={v.key === view.key ? 'page' : undefined}>{v === parent ? parent.partLabel || parent.label : v.label}</a>)}
    </nav>);
  // A view that opens from the Inbox's quiet links (`back`) has no tab row to return by: a small link goes back to the tab it lights
  const backTo = view.back && lit !== view.key ? views.find(v => v.key === lit) : null;
  const backLink = backTo && <p className="ops-back" key="back"><a href={`/ops/${place}${backTo === home ? '' : `?${qs({ view: backTo.key })}`}`}>← {backTo.label}</a></p>;
  // Unwrap: the old page returned <Shell ...>content</Shell>. Keep its content, title and own header actions; the place's tabs go in the
  // header's fixed tab row, so they sit in the same spot on every view
  if (el?.type === Shell) {
    const p = el.props;
    // Dec 15 2026: the ads views still call themselves "Ads". Under Campaigns and Performance they take the place's name, and the
    // small line above it says which category they're in.
    const named = RENAME[place] && (p.title === 'Ads' || p.title === 'Launches') ? { title: RENAME[place].title, eyebrow: RENAME[place].eyebrow } : {};
    // Ad Campaigns (Dec 18 2026): its own menu down the left of every view, the view's name as the title, and no back link (the menu is the way back)
    if (place === 'campaigns') {
      const own = { ...named, eyebrow: 'Ad Campaigns', title: view.key === 'overview' ? p.title : view.label, desc: CAMPAIGN_DESC[view.key] || p.desc };
      // Build a campaign and its Template are one menu entry with a toggle at the top (Dec 19 2026)
      const base = views.find(v => v.key === view.toggleOf) || view, pair = [base, ...views.filter(v => v.toggleOf === base.key)];
      const toggle = pair.length > 1 && (
        <nav className="sf-chips ops-parts" aria-label={base.label} key="toggle">
          {pair.map(v => <a key={v.key} href={`/ops/campaigns?${qs({ view: v.key })}`} aria-current={v.key === view.key ? 'page' : undefined}>{v === base ? 'Build' : v.label}</a>)}
        </nav>);
      if (view.toggleOf) own.title = base.label;
      return <Shell {...p} {...own} current={place}><div className="mk-sidewrap"><AdsNav views={views} current={base.key} /><div className="mk-sidemain">{toggle}{subnav}{p.children}</div></div></Shell>;
    }
    // All tasks belongs to This Week in the sidebar; Workflows is its own place under Programming
    const lights = place === 'tasks' && view.key === 'all' ? 'home' : place;
    return <Shell {...p} {...named} current={lights} tabs={tabs || undefined}>{backLink}{subnav}{p.children}</Shell>;
  }
  return el;
}
