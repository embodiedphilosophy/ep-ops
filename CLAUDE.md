# ep-ops: the EP team dashboard + teacher onboarding

Next.js 16 app on Vercel (project `ep-ops`, auto-deploys from `main`) at ops.embodiedphilosophy.com: the staff
dashboard at `/ops` (`app/ops/*`, APIs in `app/api/ops/*`, logic in `lib/ops/*`), teacher onboarding at `/teach`,
and the back-office crons (daily, auto, Zoom sync, Weekly Scaffolding). The public website is a separate repo and
project (`embodiedphilosophy/ep-website`); it reads the same sheets. Owner: Jacob Kyle (jacob@embodiedphilosophy.com).

**Read `docs/ops-handoff.md` first**: the dashboard's brief, architecture map, design rules and the backlog in
order. This file adds the safety rules and how to test.

## Ground rules
- **Spreadsheets are the hidden source of truth; the dashboard is the interface.** Staff never edit sheets directly.
  Every change goes through `lib/ops/store.js` (`updateRow` / `updatePlain` / `addPlain`): columns found by header
  name, formula columns never written, conflict check against the `before` values (409), every change logged to
  the Change Log tab, and `refreshSite()` after a save so cached reads expire.
- **The same sheets drive the public website** (ep-website). Never break it: don't rename tabs or columns the site
  reads (`lib/coursepages.js`, `lib/content.js`, `lib/events.js` in ep-website) without changing the site in the same
  breath. Libraries shared with the site (`lib/google.js`, `lib/calendar.js`, `lib/events.js`…) are copies: fix a bug
  in both repos. After a save, `refreshSite()` also expires the website's cache via its `/api/revalidate`.
- **Test with `scripts/ops-test/`** (synthetic mock, see its README). Never test by writing to real systems:
  no real sheet or database writes, emails, Motion tasks, Kit/Circle/Make changes, social posts, and no daily
  cron run. Crons only run for real with `OPS_LIVE=1` (`lib/crongate.js`).
  Real external writes (a test Instagram post, switching on `CIRCLE_EVENT_SYNC=live`) need Jacob's explicit OK.
- Google allows ~60 sheet reads a minute: display endpoints use light cached reads (`{ light: true }`), saves
  use fresh reads.
- Never print secrets or env values. Credentials are environment variables (Vercel and the cloud environment).
- One branch + PR per piece of work (Jacob merges). Before opening the PR: `npm run build`, the relevant
  `scripts/ops-test/` flows (`final-sweep.cjs` too: it fails on a file, export or CSS class nothing uses, and on an old address that no longer redirects once) and phone width. Say in the PR
  what you tested and what you couldn't.
- Write UI copy and messages in plain, warm English; no jargon in what staff read.

## Systems and sheets
- **EP-Programming-Calendar** (`CALENDAR_SHEET_ID`): Schedule + Event Details (header row 4, IDs `E###`) feed the
  Master Schedule formula view; also Team, Task Templates (with `done_when`), Track Defaults, Circle Groups,
  Resources, Teachers, Course Pages, Weekly Scaffolding, Site * tabs (website content), Change Log.
- **EP Social Engine** (`1IWmlLqZNPgmMuPgdM9HkVQagQNwPylAd0zi4YcUtEIM`): Weekly Plan, Image Library, Quote
  Library, Caption Bank, Rules… Make scenario "EP Social: Publish approved posts" publishes `Approved` rows at
  their time, downloading the picture **from Drive** (image_url must be an lh3 Drive link). New pictures (uploads,
  crops) go to Drive through the Make scenario "EP Social: Dashboard images ↔ Drive" (`SOCIAL_IMAGES_HOOK`).
- **EP Revenue & Metrics System (2026)** (`1gK_02Szjd76AYEUCNcUHAXZtJZh5PYIwSpzrek4OSYs`): Business (Finance and Audience) reads it
  (Make fills it from Stripe, PayPal, Meta).
- **Tarka Operations** (`1BYfIfwxeLiJ1cln855c5t8PVT1Hg6QPqdRYDhI8NShc`): the Tarka journal's tracker (Calendar,
  Tasks, Editorial Pipeline, Editions, Contacts, Targets, Team, Task Templates, Key). Planned Tarka area.
- **Tasks and the time clock** live in Neon Postgres (`DATABASE_URL`); always go through `lib/ops/taskstore.js`.
  Motion only gets Jacob's daily digest. Local tests unset `DATABASE_URL` (tasks then read from Motion, read only).
- **Kit** (email, `KIT_API_KEY`; read-only checks; promo broadcasts carry the
  event ID like `[E047] Promo #2`), **Circle** (community + live streams, `CIRCLE_API_TOKEN` = an Admin **V2** token; event sync is a dry
  run until `CIRCLE_EVENT_SYNC=live`. New Circle events are drafts until "Push to Circle" on the program page's Circle tab,
  `app/ops/events/CirclePanel.js`; standalone courses (track EVENT) get a hidden course space + live-sessions space
  from "Set up course in Circle", `lib/ops/circlecourse.js`), **Make** (automations), **Vercel Blob** (teacher uploads).
- **Ads has a safety net that must never go silent** (`lib/ops/adswatch.js`, `lib/ops/alerts.js`; hourly, read-only on Meta). Alerts carry **personal phone numbers** (Settings, directors only; Twilio): never print or log one, or put one in the Change Log.
- Being retired: Kajabi, Uscreen, Vimeo (the Vimeo ID only feeds the site's free-preview players).
- **Every Vimeo video the website shows must play there.** Wherever Ops saves a Vimeo id (events, the offer path
  editor's Module 1 video, landing pages), call `embedNote(id)` / `ensureEmbeddable(id)` from `lib/ops/vimeoembed.js` and show its
  note; the daily `/api/ops/vimeo-embed` sweep catches the rest. A Claude session showing a video on a preview address adds it
  with `/api/ops/vimeo-embed?key=CRON_SECRET&video=<id>&host=<preview host>`. It never makes a video public on vimeo.com.

## People and access (`lib/ops/nav.js`, Team tab)
Directors see everything incl. Settings (`/ops/settings`). Floss, Irene and Jacob edit events. The Social role edits Social.
Teachers see only their own work. Tarka (planned): Jacob, Stephanie Corigliano (Editor-in-Chief), Floss Harry.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
