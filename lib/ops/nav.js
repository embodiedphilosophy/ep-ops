// The sidebar is light (EP Ops 2, board 22). 'pine' gives the solid Pine one: it adds one class to the shell.
export const SIDEBAR = 'light';

// Who sees which part of the ops dashboard. Teachers: Today and Events (plus a short People page linked
// from Today). Staff add Tasks, Publish and People. Directors add Business; directors and the two editors get Settings.
export const isTeacher = u => !u?.director && (u?.newTeacher || String(u?.type || '').toLowerCase() === 'teacher');
export const isStaff = u => !!u && !isTeacher(u);
// Who can edit events (Schedule and Event Details): directors, the general manager and the project manager
// Social posts: the editors above plus anyone with the Social role (approve, edit captions, libraries)
// Content v2 roles (Team tab → roles): Editor, Approver, Creator, Publisher, plus the older Social role.
const hasRole = (u, re) => (u?.roles || []).some(r => re.test(String(r).trim()));
export const canEditSocial = u => canEditEvents(u) || hasRole(u, /^(social|editor|creator|publisher|approver)$/i);
// Approve posts / override a flag: directors and editors, and the Approver role (Stephanie)
export const canApproveSocial = u => canEditEvents(u) || hasRole(u, /^(social|editor|approver)$/i);
// Schedule and publish: everyone who can approve, plus the Publisher role (Carolyn)
// No approval step since Dec 15 2026: everyone on the social team schedules their own posts
export const canPublishSocial = u => canEditSocial(u);
// Delete a Proposed post: its author, or anyone who schedules or approves (the Publisher manages the week's list)
export const canDeleteSocial = (u, createdBy = '') => canPublishSocial(u) || (!!createdBy && [u?.name, u?.email].some(x => x && String(x).toLowerCase() === String(createdBy).toLowerCase()));
// Teachers & Email: the editors above plus anyone on Marketing, Media or Social (Rebecka)
// Payroll: directors, and anyone a director gives the Payroll role (Payroll → Settings → Who can see payroll)
export const canPayroll = u => !!u?.director || hasRole(u, /^payroll$/i);
// Ads (Meta campaigns): directors and anyone with the Ads role on the Team tab (Jacob, Rebecka). Nobody else, whatever else they can edit.
export const canAds = u => !!u?.director || hasRole(u, /^ads$/i);
// Tarka (Republishing): directors and anyone with the Tarka role on the Team tab (Stephanie Corigliano, Floss Harry). Setup (the editorial vision, sources, Substack) is for directors.
// One-to-ones: directors (every mentor's bookings) and the mentors on Settings → Sahṛdaya Upāya → One-to-one mentors (their own; lib/ops/auth.js sets u.mentor)
export const canMentor = u => !!u && (!!u.director || !!u.mentor);
export const canTarka = u => !!u && (!!u.director || hasRole(u, /^tarka$/i));
// Director & GM: the people who see Staff, Settings and the money (the line in the sidebar). The GM is the Team tab's `manager` type.
export const isDirectorOrGM = u => !!u && (!!u.director || String(u.type || '').toLowerCase() === 'manager');
// The Handbook: every staff member reads it; the interim lead and the directors edit it (Jake's call to widen: see the PR)
export const canEditHandbook = u => isDirectorOrGM(u);
export const canEditEmail = u => canEditEvents(u) || hasRole(u, /^(marketing|media|social)$/i);
// The same three people edit the website content (Content → Website)
export const canEditSite = u => canEditEvents(u);
export const canEditEvents = u => !!u && (u.director || ['manager', 'projects'].includes(String(u.type || '').toLowerCase()));

// The sidebar's places. Sub-pages are views (tabs) inside a place, not sidebar entries. Each place and each view keeps the role check
// its old page had. group 'more' sits under a divider.
const ITEMS = [
  // Dec 15 2026: the sidebar is grouped. Today and EP A–Z stand on their own at the top; the rest sit in categories that open and
  // close, in this order (Dec 17 2026): Content, Programming, Marketing, Website, Support, then the Director & GM line. `cat` names the category; Shell.js draws each one as a
  // drop-down, open when it holds the page you're on, with its badges added up on the heading when it's closed.
  // Dec 18 2026 (Jake): "This Week" (was Today). It holds the calendar now, so Programming › Calendar left the sidebar: /ops/schedule
  // sends you here with the same month or day (app/ops/schedule/page.js); its hidden Programs and All Sessions lists still open there.
  { key: 'home', href: '/ops', label: 'This Week', who: () => true },
  // EP A–Z (Dec 2026, was Handbook): everything the team needs to know, and what to do when something breaks. Second in the list and
  // tinted (feat: the nav-start class) so it reads as the place to start, above all while Jake is away. The address stays /ops/handbook.
  { key: 'handbook', href: '/ops/handbook', label: 'EP A–Z', who: isStaff, feat: true },
  // Content: what EP publishes. Social keeps the address /ops/publish so every older link keeps working.
  { key: 'publish', href: '/ops/publish', label: 'Social Media', who: isStaff, cat: 'Content' },
  { key: 'youtube', href: '/ops/youtube', label: 'Videos', who: u => canYouTube(u), cat: 'Content' },
  { key: 'scaffolding', href: '/ops/scaffolding', label: 'The Scaffolding', who: isStaff, cat: 'Content' },
  // Tarka (Dec 2026): Republishing for Tarka's Substack (lib/ops/tarka.js). Directors and the Tarka role (Stephanie, Floss).
  { key: 'tarka', href: '/ops/tarka', label: 'Tarka', who: u => canTarka(u), cat: 'Content' },
  // Programs: what EP runs, who teaches it, and the mentorship
  // Dec 15 2026 (Jake): Master Schedule is when things happen (the month calendars, every program, every session; teachers see their own
  // sessions here); Program Design is building them: what still needs filling in, student reminders, retreat bookings.
  // Dec 19 2026 (Jake): Enrollments, the first link under Programming: every membership level and each program launching now, with
  // their enrollments counted live from Kit (lib/ops/enrollments.js). Read only.
  { key: 'enrollments', href: '/ops/enrollments', label: 'Enrollments', who: isStaff, cat: 'Programming' },
  { key: 'schedule', href: '/ops/schedule', label: 'Calendar', who: () => true, cat: 'Programming', hidden: true },
  { key: 'programs', href: '/ops/programs', label: 'Program Design', who: u => isStaff(u) || canEditEvents(u), cat: 'Programming' },
  // Teachers (Dec 2026): invitations, who is teaching what, and what teachers are asked for.
  { key: 'teachers', href: '/ops/teachers', label: 'Teacher Outreach', who: isStaff, cat: 'Programming' },
  // Dec 18 2026 (Jake): Workflows is where every kind of program's recurring work is shaped ("adding a task here is adding something to a
  // workflow"); one-off tasks are added on This Week, whose All tasks list (/ops/tasks?view=all) is this place's hidden view
  { key: 'tasks', href: '/ops/tasks', label: 'Workflows', who: canEditEvents, cat: 'Programming' },
  // Marketing (Dec 17 2026, Jake's "Marketing portal redesign" canvas): one calendar of everything that starts, goes out or needs
  // starting; every promotional email by state; the ads (a timeline of what runs, what each coming campaign needs, the rules and the
  // lessons as side panels); Practice Report as it was; and one Performance page for emails, the quiz and ads together.
  // Launches and the promo-email tools moved from Campaigns to Email Promotions; Live, Settings and What works moved from Performance to Ad Campaigns.
  { key: 'marketing', href: '/ops/marketing', label: 'Marketing Calendar', who: isStaff, cat: 'Marketing' },
  { key: 'emails', href: '/ops/emails', label: 'Email Promotions', who: isStaff, cat: 'Marketing' },
  { key: 'campaigns', href: '/ops/campaigns', label: 'Ad Campaigns', who: u => isStaff(u) && canAds(u), cat: 'Marketing' },
  { key: 'quiz', href: '/ops/quiz', label: 'Practice Report', who: u => isStaff(u) && canAds(u), cat: 'Marketing' },
  { key: 'ads', href: '/ops/ads', label: 'Performance', who: u => isStaff(u) && canAds(u), cat: 'Marketing' },
  // Website (Dec 15 2026): what the public site and Circle show. The Course Library (the website's catalog, and the member Library in Circle)
  // and the /lp/ landing pages; both were Program Design › Library & pages.
  { key: 'course-library', href: '/ops/course-library', label: 'Course Library', who: u => canEditSite(u), cat: 'Website' },
  { key: 'landing-pages', href: '/ops/landing-pages', label: 'Landing Pages', who: isStaff, cat: 'Website' },
  // Dec 19 2026 (Jake): a straight link to the Media library (art, video, finished designs), which opens as the popup over Social Media's week.
  // It is a link, not a place: the page it opens still belongs to Social Media, so that is the entry that lights up.
  { key: 'media-library', href: '/ops/publish?view=media', label: 'Media Library', who: isStaff, cat: 'Website' },
  // Support: Customer Service was Helpdesk (student support and CE credits); Tech Issues was Errors & Fixes (anyone reports what isn't
  // working; it becomes a task for the fixer). The addresses stay /ops/helpdesk and /ops/fixes.
  { key: 'helpdesk', href: '/ops/helpdesk', label: 'Customer Service', who: u => isStaff(u), cat: 'Support' },
  { key: 'fixes', href: '/ops/fixes', label: 'Tech Issues', who: isStaff, cat: 'Support' },
  // Dec 17 2026 (Jake): Mentorship (was under Programming) and Retreat Bookings (was a Program Design tab) live under Support.
  // Mentorship: the Sahṛdaya Upāya mentorship. A guest mentor who teaches rather than works on staff (Mary Reilly Nichols) sees it too, with only their own one-to-ones.
  { key: 'mentorship', href: '/ops/mentorship', label: 'Mentorship', who: u => isStaff(u) || (isTeacher(u) && !!u?.mentor), cat: 'Support' },
  { key: 'retreats', href: '/ops/retreats', label: 'Retreat Bookings', who: canEditEvents, cat: 'Support' },
  // Under the line: Director & GM. Staff is the old People place (Directory and Hours).
  { key: 'staff', href: '/ops/staff', label: 'Staff', who: isDirectorOrGM, group: 'more' },
  { key: 'business', href: '/ops/business', label: 'Business', who: u => !!u?.director || canPayroll(u), group: 'more' },
  { key: 'settings', href: '/ops/settings', label: 'Settings', who: u => canEditSite(u), group: 'more' },
];

// Which place an old page's `current` key belongs to (so a page that still names itself lights the right place)
const PLACE_PREFIX = [[/^enrol/, 'enrollments'], [/^marketing/, 'marketing'], [/^(emails$|email-launches)/, 'emails'], [/^campaigns/, 'campaigns'], [/^(course-library|library)/, 'course-library'], [/^landing/, 'landing-pages'], [/^schedule/, 'schedule'], [/^(events|email-media|programs)/, 'programs'], [/^(team|hours|people|staff)/, 'staff'],
  [/^(social-rules|social-team|settings|email-reminders)/, 'settings'], [/^youtube/, 'youtube'], [/^email-newsletter/, 'scaffolding'], [/^(email|content)/, 'programs'], [/^(social|publish)/, 'publish'],
  [/^(mentee-year|one-to-ones|mentorship)/, 'mentorship'], [/^retreat/, 'retreats'], [/^(support|ce|students|helpdesk)/, 'helpdesk'], [/^(insights|payroll|business)/, 'business'], [/^ads/, 'ads'], [/^quiz/, 'quiz'], [/^tarka/, 'tarka'], [/^(tasks|workflows)/, 'tasks'], [/^fixes/, 'fixes'], [/^home/, 'home'], [/^search/, 'search']];
export const placeOf = key => (PLACE_PREFIX.find(([re]) => re.test(String(key || ''))) || [])[1] || String(key || '');

// The views (tabs) inside each place, in order; the first the user may see is the default. who: the old page's own rule.
export const VIEWS = {
  // Programs (Dec 15 2026): four tabs. Programs (the schedule; retreat bookings open from its chips), Launches (with each launch's promo
  // emails and the email calendar as parts), Reminders (did it go out: student and teacher reminders, replays; was Delivery checks), Library & pages
  // (the Course Library and the /lp/ pages). `part`: shown as a chip at the top of its tab (app/ops/place.js); `under`: the tab it lights.
  // Master Schedule (Dec 15 2026): the month calendars first, then every program and every session (the programs list in a fixed layout,
  // app/ops/programs/Index.js). The Year timeline is gone.
  schedule: [
    // Dec 15 2026: the calendar is the page (month, week or day, with layers). The Programs and All Sessions lists are no longer
    // tabs; their old addresses still open them.
    { key: 'calendar', label: 'Calendar', who: () => true },
    { key: 'programs', label: 'Programs', who: () => true, hidden: true },
    { key: 'sessions', label: 'All Sessions', who: u => isStaff(u) || canEditEvents(u), hidden: true },
  ],
  // Program Design (Dec 15 2026): building the programs. What still needs filling in first (with any student emails that couldn't be set
  // up at the top), then the student reminders (did they go out) and retreat bookings. Replays aren't a tab: they post themselves, and one
  // that doesn't is a notice on Today. Teacher reminders are Teacher Outreach's; the Course Library and landing pages are Website's.
  programs: [
    // Dec 17 2026 (Jake): no tab row. Needs filling in is the page; Student reminders opens by address (from a program's checks, Today's
    // health notes, Settings) with a link back; Retreat Bookings moved to Support (/ops/retreats).
    { key: 'todo', label: 'Needs filling in', who: u => isStaff(u) || canEditEvents(u) },
    { key: 'reminders', label: 'Student reminders', who: isStaff, hidden: true, under: 'todo', back: true },
    { key: 'email-week', label: 'This week’s emails', who: isStaff, hidden: true, under: 'todo', back: true },
  ],
  tasks: [
    { key: 'workflows', label: 'Workflows', who: canEditEvents },
    // This Week › All tasks: opens from This Week (and old task-list links), not a tab here
    { key: 'all', label: 'All tasks', who: isStaff, hidden: true },
  ],
  retreats: [
    { key: 'bookings', label: 'Retreat Bookings', who: canEditEvents },
  ],
  'course-library': [
    { key: 'library', label: 'Course Library', who: u => canEditSite(u) },
  ],
  enrollments: [
    { key: 'now', label: 'Enrollments', who: isStaff },
  ],
  'landing-pages': [
    { key: 'landing', label: 'Landing pages', who: isStaff },
  ],
  // Marketing (Dec 17 2026). Each place is one page; the older tools open from links on it (hidden views with a way back).
  // Marketing Calendar: the month (?m=YYYY-MM).
  marketing: [
    { key: 'month', label: 'Marketing Calendar', who: isStaff },
  ],
  // Email Promotions: every promotional email by state. The launch builder, promo emails by event, the email calendar, the Ops email
  // editor and the full Kit list open from it; their view keys are the ones they had under Campaigns, so only the path changed.
  emails: [
    { key: 'promotions', label: 'Email Promotions', who: isStaff },
    { key: 'launches', label: 'Launches', who: isStaff, hidden: true, under: 'promotions', back: true },
    { key: 'emails', label: 'Promo emails by event', who: isStaff, hidden: true, under: 'promotions', back: true },
    { key: 'compose-email', label: 'Email', who: isStaff, hidden: true, under: 'promotions', back: true },
    { key: 'kit', label: 'Every email in Kit', who: isStaff, hidden: true, under: 'promotions', back: true },
  ],
  // Ad Campaigns (Dec 18 2026): one page per view, chosen from the place's own left-hand menu (app/ops/marketing/AdsNav.js) instead of a tab
  // row, so the first view (the check: do the ads need me?) stays short and everything else is one click away. All but the first are
  // `hidden` so no tab row is drawn; `group` is the menu heading each sits under. Rules & automation and What works were side panels until
  // now; their old ?panel= addresses redirect (app/ops/place.js).
  campaigns: [
    { key: 'overview', label: 'Check on the ads', who: u => canAds(u) },
    { key: 'live', label: 'Live in Meta', who: u => canAds(u), hidden: true, under: 'overview', group: 'Running' },
    { key: 'calendar', label: 'The plan', who: u => canAds(u), hidden: true, under: 'overview', group: 'Planning' },
    { key: 'uploads', label: 'Ad creative', who: u => canAds(u), hidden: true, under: 'overview', group: 'Planning' },   // pictures and videos for the ads (Dec 18 2026); also a Library tab since Dec 19, but opens inside Ad Campaigns
    { key: 'campaigns', label: 'Build a campaign', who: u => canAds(u), hidden: true, under: 'overview', group: 'Planning' },
    { key: 'build', label: 'Template', who: u => canAds(u), hidden: true, under: 'overview', toggleOf: 'campaigns' },   // Dec 19 2026: the campaign template, a toggle on Build a campaign (not in the menu)
    { key: 'next', label: 'Ideas to try', who: u => canAds(u), hidden: true, under: 'overview', group: 'Planning' },
    { key: 'works', label: 'What works', who: u => canAds(u), hidden: true, under: 'overview', group: 'Learning' },
    { key: 'how', label: 'How the ads work', who: u => canAds(u), hidden: true, under: 'overview', group: 'Learning' },
    { key: 'rules', label: 'Rules & automation', who: u => canAds(u), hidden: true, under: 'overview', group: 'Settings' },
  ],
  // Teachers (Dec 2026): one window, no tab row (design canvas "Teacher Inbox portal", board A). Inbox: every invitation to teach and every
  // reply, with a stage strip that filters it (a year's faculty plan opens from it). Gaps (sessions still needing a teacher), People (the
  // address book) and Teacher reminders open from the quiet links under the strip, and the rest by address; all light Inbox (`under`) and
  // show a "back to the Inbox" link (`back`). Keys keep their old names so every link already written (emails, digests, other pages) still lands.
  teachers: [
    { key: 'invitations', label: 'Inbox', who: canEditEvents },
    { key: 'sessions', label: 'Gaps', who: isStaff, hidden: true, under: 'invitations', back: true },
    { key: 'directory', label: 'People', who: isStaff, hidden: true, under: 'invitations', back: true },
    { key: 'reminders', label: 'Teacher reminders', who: isStaff, hidden: true, under: 'invitations', back: true },   // did each teacher's reminder go out (was Program Design › Reminders)
    // a year's teacher coordination and scheduling (Wisdom School lectures, Meditation Mondays; lib/ops/facultyplan.js), opened from the Inbox
    { key: 'planning', label: 'Faculty plan', who: canEditEvents, hidden: true, under: 'invitations', back: true },
    // a teacher's onboarding preview, bios waiting for a look, typed names to link
    { key: 'onboarding', label: 'Onboarding', who: canEditEvents, hidden: true, under: 'invitations', back: true },
    { key: 'review', label: 'Bios to review', who: isStaff, hidden: true, under: 'invitations', back: true },
    { key: 'match', label: 'Match names', who: canEditEvents, hidden: true, under: 'invitations', back: true },
  ],
  // Staff (Dec 2026, was People): Director & GM. One directory of staff and faculty, and one record per person (/ops/staff/[id]); everyone's hours.
  // Every staff member still reaches their own hours and record (/ops/hours sends them there), but not this place.
  staff: [
    { key: 'directory', label: 'Directory', who: isDirectorOrGM },
    { key: 'hours', label: 'Hours', who: isDirectorOrGM },
  ],
  // Social (EP Ops 2, step 6; Dec 2026 made social only): the social calendar, review, compose, the standing Sunday post, the library and what
  // went out. Compose with ?kind=email or ?kind=video, and the older ?view=newsletter, video, promo, reminders, email and week addresses, go
  // to their new places (lib/ops/redirects.mjs).
  publish: [
    // Dec 15 2026: one page. The week is preset (seven posts), and making a post, This Week at EP and the library all open as popups over it.
    // The older tabs' addresses still land here: ?view=this-week opens the This Week popup; review, published and settings open the week.
    { key: 'calendar', label: 'Calendar', who: isStaff },
    { key: 'compose', label: 'Compose', who: isStaff, hidden: true, under: 'calendar' },
    { key: 'this-week', label: 'This Week at EP', who: isStaff, hidden: true, under: 'calendar' },
    { key: 'create', label: 'Create a post', who: isStaff, hidden: true, under: 'calendar' },
    { key: 'media', label: 'Media', who: isStaff, hidden: true, under: 'calendar' },   // Dec 18 2026: the Library as a popup over the week (Media button)   // Dec 17 2026: Create Post's chooser, as a popup
    { key: 'review', label: 'Calendar', who: isStaff, hidden: true, under: 'calendar' },
    { key: 'published', label: 'Calendar', who: isStaff, hidden: true, under: 'calendar' },
    { key: 'settings', label: 'Calendar', who: isStaff, hidden: true, under: 'calendar' },
    { key: 'library', label: 'Library', who: isStaff, hidden: true, under: 'calendar' },   // the full library (uploads, bulk edits) by address only; posts search it from the popup
  ],
  // YouTube (Dec 2026, was Publish › Video): proposals, cuts and what has gone out; a cut opens on its own (?view=cut&id=)
  youtube: [
    { key: 'studio', label: 'Videos', who: u => canYouTube(u) },
    { key: 'cut', label: 'Cut', who: u => canYouTube(u), hidden: true },
  ],
  // The Scaffolding (Dec 2026, was Publish › Newsletter): the weekly issues; ?date= opens one
  scaffolding: [
    { key: 'issues', label: 'The Scaffolding', who: isStaff },
  ],
  // Marketing › Performance (Dec 17 2026): emails, the Practice Report and ads, side by side. The older Live, What works and Settings
  // addresses go to Ad Campaigns (app/ops/place.js, lib/ops/redirects.mjs).
  ads: [
    { key: 'results', label: 'Performance', who: u => canAds(u) },
  ],
  // Helpdesk (was Students): student support and CE credits. Someone whose job is only Support (Ichha) opens on Support (app/ops/place.js).
  helpdesk: [
    { key: 'overview', label: 'Overview', who: isStaff },
    { key: 'support', label: 'Support', who: u => canSupport(u) },
    { key: 'ce', label: 'CE credits', who: u => canEditSite(u) },
  ],
  // Mentorship (Dec 2026): the Sahṛdaya Upāya pages (once Helpdesk's Mentee year, One-to-ones and Pods) and the mentee tables (once Settings ›
  // Website copy › Sahṛdaya Upāya). Each keeps the role check it had. A guest mentor sees only One-to-ones (their own).
  mentorship: [
    { key: 'overview', label: 'This month', who: isStaff },
    { key: 'year', label: 'The year', who: isStaff },
    { key: 'one-to-ones', label: 'One-to-ones', who: u => canMentor(u) },   // directors see everyone's; a guest mentor only their own
    { key: 'content', label: 'Content', who: u => canEditSite(u) },
    { key: 'surveys', label: 'Surveys', who: u => canEditSite(u) },
    { key: 'partners', label: 'Partners', who: u => canEditSite(u) },
    { key: 'pods', label: 'Pods', who: u => canEditSite(u) },
  ],
  // Tarka › Republishing (Dec 2026; design: the "Tarka Republishing desk" canvas). Archive and Discover are the two sources; Queue, In Substack and
  // Republished follow each piece once someone picks it. Setup (the editorial vision, the scan's sources, the Substack connection) opens from the header.
  tarka: [
    { key: 'archive', label: 'Archive', who: canTarka },
    { key: 'discover', label: 'Discover', who: canTarka },
    { key: 'queue', label: 'Queue', who: canTarka },
    { key: 'substack', label: 'In Substack', who: canTarka },
    { key: 'republished', label: 'Republished', who: canTarka },
    { key: 'setup', label: 'Setup', who: canTarka, hidden: true },
  ],
  // Business (EP Ops 2, step 8): money. Finance is the old Insights page; Payroll is the old Payroll page. (The quiz funnel, once Audience here, moved to Ads › Audience insights in Ads PR 5.)
  // Finance: directors. Payroll: directors and anyone given the Payroll role.
  business: [
    { key: 'finance', label: 'Finance', who: u => !!u?.director },
    { key: 'forecast', label: 'Forecast', who: u => !!u?.director },
    { key: 'payroll', label: 'Payroll', who: u => canPayroll(u) },
  ],
  // Settings (EP Ops 2, step 8): four groups. Each group is a list of sections (lib/ops/settingsgroups.js holds each section's role rule: the
  // operations tables are directors only, the website tables are for those who edit the site, sign-offs and reminder rules are for staff).
  settings: [
    { key: 'team', label: 'Team and roles', who: isStaff },
    { key: 'templates', label: 'Templates', who: isStaff },
    { key: 'website', label: 'Website copy', who: u => canEditSite(u) },
    { key: 'connections', label: 'Connections and jobs', who: u => !!u?.director },
  ],
};
export const viewsFor = (place, u) => (VIEWS[place] || []).filter(v => v.who(u));

// Support desk (Zendesk tickets + the EP Support KB): directors, managers, and anyone with a customer/support role
export const canSupport = u => !!u && (u.director || ['manager', 'projects'].includes(String(u.type || '').toLowerCase())
  || (u.roles || []).some(r => /customer|support|happiness/i.test(r)));

// YouTube (Vimeo → YouTube cuts): directors and anyone with the Media or YouTube role (Jacob, Rebecka)
export const canYouTube = u => !!u && (u.director || (u.roles || []).some(r => /^(media|youtube)$/i.test(r)));

// hidden: still a place (its address and lists open, with their access check) but not drawn in the sidebar
export const navFor = u => ITEMS.filter(i => i.who(u) && !i.hidden);
// The Search page is reached from the top-bar search; it is not a place.
