// Every old /ops address and where it lives now (EP Ops 2). One shared table: next.config.mjs serves it as redirects (before any page
// runs) and scripts/ops-test/links.cjs visits every row. Query strings are kept (?show=, ?id=, ?event=, ?row=, ?s= ...): Next appends
// the incoming query to the destination. These are temporary (307) redirects, so a browser never caches a wrong turn while the
// reorganisation is still landing; they can be made permanent at the end.
// ?view= names a view (tab) inside a place: see VIEWS in lib/ops/nav.js and LOADERS in app/ops/place.js.
const tab = (value, key = 'tab') => [{ type: 'query', key, value }];
export const REDIRECTS = [
  { source: '/ops/programs', has: tab('workflows', 'show'), destination: '/ops/tasks?view=workflows' },
  // The Email calendar became the Marketing Calendar (Dec 17 2026): every address it ever had goes straight there
  ...['/ops/programs', '/ops/campaigns', '/ops/emails', '/ops/publish'].map(source => ({ source, has: tab('email-calendar', 'view'), destination: '/ops/marketing' })),
  // Marketing › Campaigns (Dec 15 2026): launches and promo emails left Programs, and the ad calendar, building ads and Next steps left
  // Ads (now Performance). Same view, new path; Ads' older Suggestions and Experiments are parts of Next steps.
  { source: '/ops/programs', has: tab('(?<v>launches|emails|compose-email|kit)', 'view'), destination: '/ops/emails?view=:v' },
  { source: '/ops/ads', has: tab('(?<v>calendar|campaigns|next)', 'view'), destination: '/ops/campaigns?view=:v' },
  { source: '/ops/ads', has: tab('(?<p>suggestions|experiments)', 'view'), destination: '/ops/campaigns?view=next&part=:p' },
  // Marketing (Dec 17 2026): launches and the promo-email tools moved on from Campaigns to Email Promotions; Performance's Live, What works and
  // Settings moved to Ad Campaigns (Live is a view; What works and Settings, now "Rules & automation", are its side panels).
  { source: '/ops/campaigns', has: tab('(?<v>launches|emails|compose-email|kit)', 'view'), destination: '/ops/emails?view=:v' },
  { source: '/ops/ads', has: tab('(?<v>live|overview)', 'view'), destination: '/ops/campaigns?view=live' },
  { source: '/ops/ads', has: tab('works', 'view'), destination: '/ops/campaigns?view=works' },
  { source: '/ops/ads', has: tab('settings', 'view'), destination: '/ops/campaigns?view=rules' },
  { source: '/ops/ads', has: tab('(?<p>learned|creative|library|insights|customers)', 'view'), destination: '/ops/campaigns?view=works&part=:p' },
  { source: '/ops/ads', has: tab('(?<p>safety|autonomy)', 'view'), destination: '/ops/campaigns?view=rules&part=:p' },
  // Ad Campaigns (Dec 18 2026): its side panels became pages in its own menu. Alerts and emails already sent say ?panel=…; ?part= is kept.
  { source: '/ops/campaigns', has: tab('(?<p>live|works|rules)', 'panel'), missing: [{ type: 'query', key: 'view' }], destination: '/ops/campaigns?view=:p' },
  // Programs
  // One program is its own page: /ops/events?event=E047 (a session or a program's key) opens it. Past/Cancelled/Done (?show=) stay lists.
  { source: '/ops/events', has: tab('(?<event>.+)', 'event'), missing: [{ type: 'query', key: 'show' }], destination: '/ops/programs/:event' },
  // (not with a ?view=: the email editor in Programs takes ?event= for the email's event)
  { source: '/ops/programs', has: tab('(?<event>.+)', 'event'), missing: [{ type: 'query', key: 'show' }, { type: 'query', key: 'view' }], destination: '/ops/programs/:event' },
  { source: '/ops/events', destination: '/ops/programs' },
  { source: '/ops/email/launches', destination: '/ops/emails?view=launches' },
  { source: '/ops/library', destination: '/ops/course-library' },
  { source: '/ops/library/:id', destination: '/ops/programs/library/:id' },
  { source: '/ops/landing', destination: '/ops/landing-pages' },
  { source: '/ops/email/media', destination: '/ops#replays' },
  { source: '/ops/social/campaigns', destination: '/ops/emails?view=launches#coming-up' }, // Coming up & campaigns now lives on Launches
  // People (one directory, one record per person: /ops/staff/[id], the id is the person's email)
  { source: '/ops/email/teachers', has: tab('(?<email>.+)', 'email'), destination: '/ops/staff/:email?tab=profile' },
  { source: '/ops/team', has: tab('onboarding'), destination: '/ops/teachers?view=onboarding' }, // ?email= is kept: the picker opens on that teacher
  { source: '/ops/team', destination: '/ops/staff' },
  { source: '/ops/email/teachers', destination: '/ops/staff?needs=profile' },
  // Staff and Teachers (Dec 2026): People became Staff (Director & GM); its invitations, onboarding and bio review moved to Teachers; Students became Helpdesk
  { source: '/ops/people', has: tab('(?<v>invitations|onboarding|review)', 'view'), destination: '/ops/teachers?view=:v' },
  { source: '/ops/staff', has: tab('(?<v>invitations|onboarding|review)', 'view'), destination: '/ops/teachers?view=:v' },
  { source: '/ops/people', has: tab('(?<t>invitations|onboarding)'), destination: '/ops/teachers' }, // the older ?tab= is read by the page
  { source: '/ops/people', has: tab('review'), destination: '/ops/teachers?view=review' },
  { source: '/ops/people', destination: '/ops/staff' },
  { source: '/ops/people/:id', destination: '/ops/staff/:id' },
  { source: '/ops/students', destination: '/ops/helpdesk' },
  // Tasks & Workflows (Dec 18 2026): All tasks left Today (it was its second tab, ?view=tasks) and Workflows left Program Design
  // (?show=workflows). ?show=, ?who=, ?event=, ?track= are kept.
  { source: '/ops', has: tab('tasks', 'view'), destination: '/ops/tasks' },
  // Publish
  { source: '/ops/social', destination: '/ops/publish' },
  { source: '/ops/social/this-week', destination: '/ops/publish?view=this-week' },
  { source: '/ops/social/library', destination: '/ops/publish?view=library' },
  { source: '/ops/social/review', destination: '/ops/publish?view=review' },
  { source: '/ops/social/published', destination: '/ops/publish?view=published' },
  { source: '/ops/social/compose', destination: '/ops/publish?view=compose' },
  { source: '/ops/social/sources', destination: '/ops/publish?view=library&s=quotes' },
  { source: '/ops/email', destination: '/ops/emails?view=emails' },
  { source: '/ops/email/emails', destination: '/ops/emails?view=kit' },
  { source: '/ops/email/calendar', destination: '/ops/marketing' },
  { source: '/ops/email/edit', destination: '/ops/emails?view=compose-email' },
  { source: '/ops/email/newsletter', destination: '/ops/scaffolding' },
  // Dec 2026: Publish became Social. Its email, newsletter, video and reminder views moved out; their older addresses follow them
  // (/ops/publish?view=... and the calendar's ?show=email). The destination's view= wins over the one in the old address.
  { source: '/ops/publish', has: tab('newsletter', 'view'), destination: '/ops/scaffolding' },
  { source: '/ops/publish', has: tab('video', 'view'), destination: '/ops/youtube' },
  { source: '/ops/publish', has: [...tab('compose', 'view'), ...tab('video', 'kind')], destination: '/ops/youtube?view=cut' },
  { source: '/ops/publish', has: [...tab('compose', 'view'), ...tab('email', 'kind')], destination: '/ops/emails?view=compose-email' },
  { source: '/ops/publish', has: tab('compose-email', 'view'), destination: '/ops/emails?view=compose-email' },
  { source: '/ops/publish', has: tab('email', 'show'), destination: '/ops/marketing' },
  { source: '/ops/publish', has: tab('promo', 'view'), destination: '/ops/emails?view=emails' },
  { source: '/ops/publish', has: tab('reminders', 'view'), destination: '/ops/programs?view=reminders' },
  { source: '/ops/publish', has: tab('email', 'view'), destination: '/ops/emails?view=kit' },
  { source: '/ops/publish', has: tab('week', 'view'), destination: '/ops/programs?view=email-week' },
  // Students
  { source: '/ops/support', destination: '/ops/helpdesk?view=support' },
  { source: '/ops/mentee-year', destination: '/ops/mentorship?view=year' },
  { source: '/ops/one-to-ones', destination: '/ops/mentorship?view=one-to-ones' },
  { source: '/ops/settings/pods', destination: '/ops/mentorship?view=pods' },
  { source: '/ops/settings/polls', destination: '/ops/mentorship?view=surveys' },
  { source: '/ops/settings/partners', destination: '/ops/mentorship?view=partners' },
  // Teacher reminders are only in Programs › Reminders (Dec 2026; once also under Teachers › People)
  // Settings sections that moved next to what they control (Dec 2026)
  { source: '/ops/settings', has: tab('signoffs', 's'), destination: '/ops/publish?view=settings' },
  { source: '/ops/settings', has: tab('social-rules', 's'), destination: '/ops/publish?view=settings&part=rules' },
  { source: '/ops/settings', has: tab('social-rules', 'view'), destination: '/ops/publish?view=settings&part=rules' },
  { source: '/ops/settings', has: tab('ads-library', 's'), destination: '/ops/campaigns?view=rules&part=library' },
  { source: '/ops/settings', has: tab('ads-safety', 's'), destination: '/ops/campaigns?view=rules&part=safety' },
  { source: '/ops/settings', has: tab('(?<t>rplaces|rcheckout)', 's'), destination: '/ops/retreats?t=:t' },
  { source: '/ops/settings', has: tab('(?<t>rplaces|rcheckout)', 't'), destination: '/ops/retreats?t=:t' },
  { source: '/ops/settings', has: tab('libitems', 's'), destination: '/ops/course-library' },
  { source: '/ops/settings', has: tab('libitems', 't'), destination: '/ops/course-library' },
  { source: '/ops/settings', has: tab('resources', 's'), destination: '/ops/handbook/links' },
  { source: '/ops/settings', has: tab('resources', 't'), destination: '/ops/handbook/links' },
  // Mentorship (Dec 2026): the Sahṛdaya Upāya pages left Helpdesk, and its tables left Settings › Website copy
  { source: '/ops/helpdesk', has: tab('mentee', 'view'), destination: '/ops/mentorship?view=year' },
  { source: '/ops/helpdesk', has: tab('(?<v>one-to-ones|pods)', 'view'), destination: '/ops/mentorship?view=:v' },
  { source: '/ops/helpdesk', has: tab('polls', 'view'), destination: '/ops/mentorship?view=surveys' },
  { source: '/ops/helpdesk', has: tab('partners', 'view'), destination: '/ops/mentorship?view=partners' },
  { source: '/ops/settings', has: tab('(?<t>mpolls|mbooks|mreadings|massignments|mfeedback|mmentors|mlaunches)', 's'), destination: '/ops/mentorship?view=content&t=:t' },
  { source: '/ops/settings', has: tab('(?<t>mpolls|mbooks|mreadings|massignments|mfeedback|mmentors|mlaunches)', 't'), destination: '/ops/mentorship?view=content&t=:t' },
  { source: '/ops/ce', destination: '/ops/helpdesk?view=ce' },
  // Business: Insights is Finance. Its Funnel block (an address with ?f=, the funnel's period) was Business › Audience; since Ads PR 5 the quiz funnel lives in Ads › Audience insights
  { source: '/ops/insights', has: tab('(?<period>.+)', 'f'), destination: '/ops/campaigns?view=works&part=insights' },
  { source: '/ops/insights', destination: '/ops/business?view=finance' },
  { source: '/ops/payroll', destination: '/ops/business?view=payroll' },
  { source: '/ops/business', has: tab('audience', 'view'), destination: '/ops/campaigns?view=works&part=insights' },
  { source: '/ops/business', has: tab('(?<period>.+)', 'f'), missing: [{ type: 'query', key: 'view' }], destination: '/ops/campaigns?view=works&part=insights' },
  // Ads › Quiz became its own place (Dec 2026)
  { source: '/ops/ads', has: tab('quiz', 'view'), destination: '/ops/quiz' },
  // Settings: four groups (Team and roles, Templates, Website copy, Connections and jobs); ?s= names the section. /ops/settings itself stays:
  // its older ?t=<table> and ?view=tables | social-rules | reminders addresses are read by the page (app/ops/place.js, lib/ops/settingsgroups.js)
  { source: '/ops/social/team', destination: '/ops/publish?view=settings' },
  { source: '/ops/social/rules', destination: '/ops/publish?view=settings&part=rules' },
  { source: '/ops/email/reminders', destination: '/ops/settings?view=templates&s=reminders' },
  // The older stubs, pointed straight at the final address (no link goes through two redirects)
  // /ops/admin and /ops/content?tab=social|website choose their target from the query, so their pages do the redirect themselves
  { source: '/ops/content', has: tab('email'), destination: '/ops/emails?view=emails' },
  { source: '/ops/content', has: tab('media'), destination: '/ops#replays' },
  { source: '/ops/content', has: tab('review'), destination: '/ops/teachers?view=review' },
  { source: '/ops/content', missing: [{ type: 'query', key: 'tab' }], destination: '/ops/publish' },
];
// next.config shape: every entry a temporary redirect
export const nextRedirects = () => REDIRECTS.map(r => ({ ...r, permanent: false }));
