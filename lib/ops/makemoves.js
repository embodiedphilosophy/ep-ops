// Moving off Make: each Make scenario that now runs here or on the website instead, for Settings › Connections and
// jobs. Whether each one is live is read from Vercel settings by name (never the value); the last run is what the job
// itself saved (lib/ops/socialhealth.js). Read only: nothing here runs or switches anything.
import { getHealth } from './socialhealth';
import { jobsHere } from '../crongate';
import { listRecordings } from './recordingplayer';

const MOVES = [
  {
    key: 'ledger_sync', name: 'Payments → revenue sheet', make: '“Stripe → EP Ledger”, “Circle Stripe → EP Ledger” and “PayPal Daily Sync → EP Ledger”', where: 'This dashboard, every 15 minutes',
    what: 'Adds each new Stripe (EP and Circle) and PayPal payment to the Transactions tab, the same columns and categories as Make, and keeps refunds up to date. It asks Stripe and PayPal rather than waiting to be told, so a missed message can’t lose a sale, and never adds a payment twice.',
    mode: () => (process.env.LEDGER_SYNC === 'live' && jobsHere() ? 'live' : 'dry'),
    switchOn: 'Add STRIPE_LEDGER_KEY, STRIPE_CIRCLE_LEDGER_KEY, PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET in Vercel (ep-ops). Once the dry run matches the sheet, set LEDGER_SYNC to live and switch off the three Make scenarios in the same minute (Make doesn’t check for a payment already on the sheet).',
  },
  {
    key: 'video_pipeline', name: 'Replay videos: Zoom → trimmed → Vimeo', make: '“EP Zoom recording → trim + EP trailer (CloudConvert)” and “EP trimmed recording → Vimeo → Ops waiting list”', where: 'This dashboard, every 10 minutes',
    what: 'Picks up each finished Zoom recording that matches a session on the calendar, finds where the session itself begins, has CloudConvert cut the waiting-room time and put the EP trailer in front (joining a second part if Zoom split it), then sends it to Vimeo with its title and card. The Circle-player job above posts it. A recording that isn’t on the calendar gets a note to Jacob in Motion.',
    mode: () => (process.env.VIDEO_PIPELINE === 'live' && jobsHere() ? (process.env.CLOUDCONVERT_API_KEY ? 'live' : 'dry') : 'dry'),
    switchOn: 'Add CLOUDCONVERT_API_KEY in Vercel (ep-ops; CloudConvert › Dashboard › API keys, with “task.read” and “task.write”). Then, when no session has just ended, set VIDEO_PIPELINE to live and switch off the five Make replay scenarios in the same minute. Recordings that started earlier are left to Make.',
  },
  {
    key: 'video_late_starts', name: 'Replay videos: late-start check', make: '“Replays · daily check for late starts → auto-chop” and “Replay chop 1/2” and “2/2”', where: 'This dashboard, daily',
    what: 'Checks the newest Vimeo uploads for more than a minute of waiting-room time after the trailer and chops it off, as a new version of the same video so Circle lessons keep working; a note goes to Jacob in Motion. One video can also be chopped by hand (ask Claude).',
    mode: () => (process.env.VIDEO_PIPELINE === 'live' && jobsHere() && process.env.CLOUDCONVERT_API_KEY ? 'live' : 'dry'),
    switchOn: 'Switched on with the replay videos job (VIDEO_PIPELINE).',
  },
  {
    key: 'mm_link', name: 'Meditation Mondays: weekly Zoom link', make: '“Meditation Mondays · weekly fresh Zoom link → Circle event + calendar sheet”', where: 'This dashboard, Mondays after the session',
    what: 'Makes next Monday’s own Zoom meeting and puts the link on the Circle event and on that Monday’s row in the calendar sheet, where the website’s “we begin in one hour” email finds it.',
    mode: () => (process.env.MM_JOBS === 'live' && jobsHere() ? 'live' : 'dry'),
    switchOn: 'Set MM_JOBS to live in Vercel (ep-ops) and switch off the three Make Meditation Mondays scenarios in the same minute. On the website, add the drop-in tag (25266398) to MM_REMINDER_TAG_IDS so drop-ins get the website’s email.',
  },
  {
    key: 'mm_tags', name: 'Meditation Mondays: drop-in and Pass tags', make: 'the tagging half of “Meditation Mondays · weekly link email + Pass/drop-in tagging”', where: 'This dashboard, Monday mornings',
    what: 'Before the 11am ET email, tags this week’s drop-ins and Meditation Pass members in Kit from their Circle groups, and takes last week’s drop-in tag off. The email itself now comes only from the website (Make was sending a second copy).',
    mode: () => (process.env.MM_JOBS === 'live' && jobsHere() ? 'live' : 'dry'),
    switchOn: 'Switched on with the Zoom link job (MM_JOBS).',
  },
  {
    key: 'mm_cards', name: 'Meditation Pass: replay cards', make: '“Meditation Pass · branded card for any replay lesson without a thumbnail”', where: 'This dashboard, every 6 hours',
    what: 'Gives each Meditation Pass replay lesson without a picture the website’s branded card for its stream, teacher and date.',
    mode: () => (process.env.MM_JOBS === 'live' && jobsHere() ? 'live' : 'dry'),
    switchOn: 'Switched on with the Zoom link job (MM_JOBS).',
  },
  {
    key: 'ss_access', name: 'Sādhana School access (SamCart, Kit tags, Circle)', make: 'the five Sādhana School access scenarios (SamCart → engine, the engine, Kit tags → Circle groups, Navarātri, Circle paywall → Kit tag)', where: 'This dashboard, the moment SamCart, Kit or Circle sends word',
    what: 'A Sādhana School order, refund, cancellation or plan change from SamCart opens or closes the right Circle spaces, sets the Kit tags, starts the welcome or win-back emails and logs a line on the Members tab. Kit’s season tags open and close the Circle access groups; the Navarātri tag sends the Circle invitation and the welcome emails; the Circle paywall tags buyers in Kit. Staff are never removed from anything.',
    mode: () => (process.env.SS_ACCESS === 'live' ? 'live' : 'dry'),
    switchOn: 'Set SS_ACCESS to live in Vercel (ep-ops) and redeploy. Then point each sender at this dashboard (Claude can do the Kit and Circle ones): SamCart’s notification URL, the 13 Kit webhooks and the Circle paywall workflow keep everything after “hook.us2.make.com/”, which becomes “ops.embodiedphilosophy.com/api/ops/samcart/”, “…/api/ops/kit-hook/” and “…/api/ops/circle-hook/”. Switch the five Make scenarios off once nothing points at them.',
  },
  {
    key: 'circle_hooks', name: 'Circle workflows → Members tab and Kit', make: '“Circle → EP Members”, “Circle any checkout → Kit” and “Circle subscription canceled → Kit”', where: 'This dashboard, the moment a Circle workflow fires',
    what: 'Adds a row to the Members tab for each Circle workflow event; puts each Circle buyer in Kit tagged “Stage: Customer”; and when someone cancels, tags them “Stage: Lapsed”, takes their member tags off and starts the win-back emails (unless that workflow says not to).',
    mode: () => (process.env.CIRCLE_HOOKS === 'live' ? 'live' : 'dry'),
    switchOn: 'Set CIRCLE_HOOKS to live in Vercel (ep-ops) and redeploy. Then in each Circle workflow, change the start of its webhook address from “hook.us2.make.com/” to “ops.embodiedphilosophy.com/api/ops/circle-hook/” and leave the rest as it is. Switch the three Make scenarios off once no workflow points at Make any more.',
  },
  {
    key: 'ledger_kit', name: 'New sales → buyer profile in Kit', make: '“Ledger → Kit: purchase source + customer profile”', where: 'This dashboard, every 15 minutes',
    what: 'Writes Source and Campaign on each new sale in the revenue sheet, tags the buyer “Stage: Customer” in Kit and updates their purchase history there.',
    mode: () => (process.env.LEDGER_KIT === 'live' && jobsHere() ? 'live' : 'dry'),
    switchOn: 'In Make, switch off “Ledger → Kit: purchase source + customer profile”; in the same minute set LEDGER_KIT to live in Vercel (ep-ops). Both at once, or each sale is added twice to the buyer’s total.',
  },
  {
    key: 'recording_player', name: 'Recordings → Circle player', make: '“EP recording → Circle player”', where: 'This dashboard, every 10 minutes',
    what: 'Waits for Vimeo to finish each recording, then posts it in Circle with the player (never a plain link), leaves Jacob a note in Motion and marks the session’s replay as done.',
    mode: () => (process.env.RECORDING_PLAYER === 'live' && jobsHere() ? 'live' : 'dry'),
    switchOn: 'Add VIMEO_TOKEN and RECORDINGS_KEY in Vercel (ep-ops), set RECORDING_PLAYER to live, then point the Make scenario “EP trimmed recording → Vimeo” at this dashboard instead of Make’s waiting list. Switch the old Make checker off once its waiting list is empty.',
  },
  {
    key: 'social_publish', name: 'Scheduled posts → Instagram and Facebook', make: '“EP Social: Publish approved posts”', where: 'This dashboard, every 10 minutes',
    what: 'Posts each approved post at its time: the Facebook Page, and Instagram feed posts, carousels, Reels and Stories (Make could only post single pictures). Marks it Posted with its links, or Failed with the reason.',
    mode: () => (process.env.SOCIAL_AUTOPUBLISH === 'live' && process.env.META_PUBLISH === 'live' && jobsHere() ? 'live' : 'dry'),
    switchOn: 'Set META_PUBLISH and SOCIAL_AUTOPUBLISH to live in Vercel (ep-ops) and switch off the Make scenario “EP Social: Publish approved posts” in the same minute, or a post could go out twice.',
  },
  {
    key: 'social_images', name: 'Social pictures ↔ Drive', make: '“EP Social: Dashboard images ↔ Drive”', where: 'This dashboard, when someone uploads or crops a picture',
    what: 'Saves new and cropped pictures straight to the Dashboard images folder in Drive. Make is now only asked for older pictures it saved itself.',
    mode: () => (process.env.DRIVE_UPLOAD_USER ? 'live' : 'make'),
    switchOn: 'Already on wherever the Drive upload account is set. Keep the Make scenario on for a few weeks for older pictures, then switch it off.',
  },
  {
    key: '', name: 'Kit purchases → course, follow-up emails and Meta', make: 'the five “Kit purchase → …” scenarios', where: 'The website, as each sale comes in and every 10 minutes',
    what: 'Adds the buyer to their course in Circle, starts the pay-what-you-can follow-up in Kit and tells Meta about the sale.',
    mode: () => 'website',
    switchOn: 'Switched on in the website’s Vercel project (PURCHASE_PIPELINE=live) once its dry run looks right; then the Make purchase webhooks are removed in Kit.',
  },
];
export const MODE_LABEL = { live: 'Live', dry: 'Dry run (changes nothing yet)', make: 'Still through Make', website: 'Runs on the website' };

// recordings: what's waiting for a Circle player and what was posted lately (empty if the database can't be read)
export async function makeMoves() {
  const recordings = await listRecordings().catch(() => []);
  const moves = await Promise.all(MOVES.map(async m => ({
    key: m.key, name: m.name, make: m.make, where: m.where, what: m.what, switchOn: m.switchOn, mode: m.mode(),
    last: m.key ? await getHealth(`job_${m.key}`).catch(() => null) : null,
  })));
  return { moves, recordings };
}
