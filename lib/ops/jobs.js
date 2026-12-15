// The jobs that run on their own, for Settings › Connections and jobs. The schedule is read from vercel.json (so the list cannot drift from
// what really runs); the plain-English name and what each one does are written here. Read only: nothing here runs a job.
import vercel from '../../vercel.json';

const JOBS = {
  '/api/zoom/sync': ['Zoom meetings', 'Makes or updates the Zoom meeting for each session on the sheet, so every session has its join link.'],
  '/api/ops/daily': ['The daily job', 'Makes the tasks from the templates and the repeating tasks, sends the day’s nudges and puts Jacob’s overview in Motion.'],
  '/api/ops/auto': ['Ticking things off', 'Ticks off tasks the calendar proves are done, and looks after the time clock (a reminder at ten hours; shifts left open past midnight are closed).'],
  '/api/scaffolding': ['Weekly Scaffolding draft', 'Builds the Sunday newsletter as a draft in Kit and emails the directors. It never sends: the send button stays with a person.'],
  '/api/ops/library-sync': ['Course Library', 'Reads Circle and updates the Course Library. It only reads.'],
  '/api/ops/mentee-digest': ['Sahṛdaya Upāya Monday note', 'One email to Jacob with what needs him in the mentee year this week.'],
  '/api/ops/social-sync': ['Instagram sync', 'Brings Instagram posts, likes and comments back into Published, and marks matching plan rows Posted.'],
  '/api/ops/bank-sync': ['Bank feed', 'Reads the connected bank (Relay, through Plaid) every hour: writes the cash balance and each new payment out to the Revenue & Metrics sheet (Config and Expenses), so Finance shows today’s cash and operating profit. It only reads the bank; it never moves money.'],
  '/api/ops/ads-sync': ['Ad results', 'Reads how each Meta campaign is doing and keeps it for the campaign pages. It only reads; it never changes anything in Meta. In the same run, Ops reads experiments and launched suggestions that are due and, if you switched it On, builds the unsent draft of a past winner for a person to approve (it never launches anything).'],
  '/api/ops/ads-rules': ['Ad rules and digest', 'Applies each campaign’s automatic rules (as a dry run unless every safety lock is open), then emails the ad digest to the people who run ads.'],
  '/api/ops/ads-audiences': ['Audience library', 'Brings the Audience library up to date from the ad results: each audience’s result in each campaign, its standing, and any new audience a campaign used. It only reads; it never changes anything in Meta.'],
  '/api/ops/ads-insights': ['Audience insights', 'Every Monday it reads last week from the Practice Report, the ad results, Circle and Kit, writes a short read with every claim checked against its numbers, and suggests course topics. It only reads; nothing is sent, posted or changed in Meta.'],
  '/api/ops/ads-history': ['Ad history', 'Every hour it reads a few more weeks of the ads already run in your Meta account, until all the history is read, then keeps the latest weeks fresh. It only reads; nothing is changed in Meta.'],
  '/api/ops/ads-funnels-sync': ['Course funnels', 'Every day it reads the purchases in Kit and Circle and keeps only those of the pay-what-you-can course funnels (the course, and the offer on its thank-you page), as a scrambled code per person, never an email or a name, so Ads › Customer value › Course funnels can show how many buyers took the offer and what a buyer is worth. It only reads; nothing is sent or changed anywhere.'],
  '/api/ops/ads-customers-sync': ['Customer value', 'Every day it reads the purchases in Kit and Circle into a private ledger (people are kept only as a scrambled code, never an email or a name) so Ads › Customer value can show what a customer is worth over time. The first read takes several days. It only reads; nothing is sent, changed or uploaded anywhere.'],
  '/api/ops/ads-research': ['Outside research', 'Every Monday it looks outside for what could matter to the ads and the courses: which ad approaches are working, which course topics are growing, how courses are priced, how ad costs are moving this season, and what Meta changed or announced in the last 60 days, using a web search. Every fact must carry a link the search really returned or it is dropped. It then writes a few suggestions from those facts and our own totals, each checked against what it cites. It only informs: it changes no rule and no ad. Uses one search run and one short write-up on our Anthropic account.'],
  '/api/ops/ads-watch': ['Ad safety net', 'Reads your whole Meta ad account every hour (never changes it) and warns you by email, text and WhatsApp about overspending, ads left running, broken tracking and payment trouble. If it can’t read Meta, that is itself an alert.'],
  '/api/ops/forecast-sheet': ['Month forecast tab', 'Every day it puts the month forecast (what is coming in against what is going out) on the “Forecast (Ops)” tab of the revenue sheet, for the chat agents. It writes only when FORECAST_SHEET_WRITE is live; otherwise it just says what it would write.'],
  '/api/ops/ledger-kit': ['New sales → Kit', 'Writes Source and Campaign on each new sale in the revenue sheet and updates the buyer’s purchase history in Kit (replaces a Make scenario). A dry run until LEDGER_KIT is live.'],
  '/api/ops/recordings/check': ['Recordings → Circle', 'Checks each recording waiting on Vimeo; once Vimeo has finished, posts it in Circle with the player (never a plain link) and marks the session’s replay as done (replaces a Make scenario). A dry run until RECORDING_PLAYER is live.'],
  '/api/ops/social-publish': ['Scheduled posts', 'Posts each approved post to Instagram and the Facebook Page when its time comes (replaces a Make scenario). A dry run until SOCIAL_AUTOPUBLISH is live.'],
  '/api/ops/video': ['Replay videos', 'Picks up each finished Zoom recording, finds where the session begins, has CloudConvert trim it and add the EP trailer, then puts it on Vimeo for its Circle player (replaces three Make scenarios). A dry run until VIDEO_PIPELINE is live.'],
  '/api/ops/video/late-starts': ['Late-start check', 'Once a day, checks the newest Vimeo uploads for waiting-room time at the start and chops it off, as a new version of the same video so lessons keep working (replaces three Make scenarios). A dry run until VIDEO_PIPELINE is live.'],
  '/api/ops/mm-link': ['Meditation Mondays Zoom link', 'Every Monday after the session, makes next Monday’s own Zoom meeting and puts the link on the Circle event and the calendar sheet (replaces a Make scenario). A dry run until MM_JOBS is live.'],
  '/api/ops/mm-tags': ['Meditation Mondays tags', 'Monday mornings, before the 11am email: tags this week’s drop-ins and Meditation Pass members in Kit from their Circle groups, and takes last week’s drop-in tag off (replaces a Make scenario). A dry run until MM_JOBS is live.'],
  '/api/ops/mm-cards': ['Meditation Pass replay cards', 'Gives each Meditation Pass replay lesson without a picture its branded card (stream, teacher and date) (replaces a Make scenario). A dry run until MM_JOBS is live.'],
  '/api/ops/ledger-sync': ['Payments → revenue sheet', 'Adds new Stripe (EP and Circle) and PayPal payments to the revenue sheet’s Transactions tab and keeps refunds up to date (replaces three Make scenarios). Never adds a payment twice. A dry run until LEDGER_SYNC is live.'],
  '/api/ops/vimeo-embed': ['Videos play on the website', 'Once a day, checks every Vimeo video the website shows (events, course pages, landing pages, course funnels) and fixes any whose Vimeo settings would stop it playing there: it is hidden from vimeo.com and allowed on EP’s pages. It never makes a video public.'],
  '/api/ops/reminders': ['Student reminders', 'Turns each reminder rule that is switched on into the Kit emails for the next 14 days. Drafts unless the rule schedules itself.'],
};
const DAYS = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays'];
const clock = (h, m) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')} UTC`;

// "0 13 * * *" → "Every day at 13:00 UTC". Only the shapes vercel.json uses.
export function plainSchedule(cron) {
  const [m, h, dom, mon, dow] = String(cron).trim().split(/\s+/);
  if (/^\*\/\d+$/.test(m) && h === '*') return `Every ${m.slice(2)} minutes`;
  if (/^\d+$/.test(m) && h === '*' && dom === '*' && dow === '*') return `Every hour, at ${m} past`;
  if (/^\d+$/.test(m) && /^\d+$/.test(h) && dom === '*' && mon === '*') return dow === '*' ? `Every day at ${clock(h, m)}` : `${DAYS[Number(dow)]} at ${clock(h, m)}`;
  return cron;
}

export const scheduledJobs = () => (vercel.crons || []).map(c => ({ path: c.path, name: (JOBS[c.path] || [c.path])[0], what: (JOBS[c.path] || [])[1] || '', when: plainSchedule(c.schedule) }));

// The systems the dashboard talks to, in plain words. Whether each is answering right now is a later piece (a status check per system).
export const SYSTEMS = [
  ['Google Sheets', 'The calendar, team, templates and website copy: the sheets behind every page. Every save is written to the Change Log tab.'],
  ['Circle', 'Spaces, live sessions (made as drafts until you push them) and course access. The Course Library reads it every hour.'],
  ['Kit', 'Email drafts and schedules, tags and the newsletter. Promo emails carry the session’s code, like [E047].'],
  ['Instagram', 'Reads posts back into Published, and posts only when switched on.'],
  ['Meta ads', 'Where Ads will make and run Facebook and Instagram campaigns. Nothing is sent to Meta until a person presses a button and the safety switch says live.'],
  ['Alerts by text and WhatsApp', 'Twilio carries the urgent and important ad alerts to people’s phones. Email always works without it. Nothing is sent until a director adds a phone number in Settings.'],
  ['Zoom', 'Makes the meeting and the join link for every session on the sheet.'],
  ['Make', 'Fills the revenue sheet from Stripe, PayPal and Meta, and runs a few other jobs that are moving off it one by one (see “Moved off Make”).'],
  ['Plaid (the bank feed)', 'Reads the Relay accounts a director connected on Business › Finance: balances and payments, every hour, into the revenue sheet. Read only: it can’t move money.'],
  ['Motion', 'Receives only Jacob’s daily overview. Tasks and the time clock live in the dashboard’s own database.'],
];
