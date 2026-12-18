# Point the app at the local mock (scripts/ops-test/mock.mjs) instead of Google, Kit, Motion, Make, Resend, Zoom.
# Usage: source scripts/ops-test/env.sh      (then build/start as usual; see README.md)
K="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
mkdir -p "$K/out"
[ -s "$K/out/ops_secret" ] || (umask 077; openssl rand -hex 32 > "$K/out/ops_secret")   # throwaway, local only
export M=http://localhost:4555
export GOOGLE_TOKEN_URL=$M/token SHEETS_BASE=$M CALENDAR_API_BASE=$M MOTION_BASE=$M/motion
# copy-first.sh counts the app's sheet reads through a small counter on :4556 (scripts/ops-test/sheetcount.mjs) in front of the mock
if [ -n "$SHEETS_COUNT" ]; then export SHEETS_BASE=http://localhost:4556; fi
export RESEND_BASE=$M/resend KIT_BASE=$M/kit/v4 KIT_API_KEY=mock ZOOM_API_BASE=$M/zoom ZOOM_OAUTH_BASE=$M/zoomauth ZOOM_ACCOUNT_ID=mock ZOOM_CLIENT_ID=mock ZOOM_CLIENT_SECRET=mock ZOOM_HOST_EMAIL=support@example.com
export SOCIAL_IMAGES_HOOK=$M/make-hook
# the team mailbox (Gmail API) is the mock's, and every reply goes to the test address
export GMAIL_API_BASE=$M/gmail TEAM_MAILBOX=team@example.com INBOX_TEST_TO=test-teacher@example.com
export ZENDESK_BASE=$M/zendesk ZENDESK_EMAIL=mock@example.com ZENDESK_API_TOKEN=mock KB_SHEET_ID=mock-kb
export CALENDLY_API_BASE=$M/calendly CALENDLY_TOKEN=mock
# Gusto (Payroll › Push to Gusto): the mock only. MOCK_GUSTO_LIVE=1 switches paying from Ops on (payments at the mock).
unset GUSTO_ENV GUSTO_REDIRECT_URI GUSTO_PAYMENTS
export GUSTO_API_BASE=$M/gusto GUSTO_CLIENT_ID=mock-gusto GUSTO_CLIENT_SECRET=mock-gusto-secret
[ "$MOCK_GUSTO_LIVE" = 1 ] && export GUSTO_PAYMENTS=live
# The bank feed: Plaid at the mock, never the real one (no real key is ever set here)
export PLAID_BASE=$M/plaid PLAID_CLIENT_ID=mock PLAID_SECRET=mock-plaid-secret
unset PLAID_ENV PLAID_REDIRECT_URI BANK_TOKEN_KEY
# Tasks and the time clock live in Neon when DATABASE_URL is set: unset it so tests never touch the real database
# (tasks then come read-only from Motion through the mock; the time clock shows as unavailable).
unset RESEND_API_KEY CIRCLE_API_TOKEN CRON_SECRET OPS_ORIGIN OPS_LIVE REVALIDATE_SECRET REPLAY_REPORT_KEY CIRCLE_EVENT_SYNC DATABASE_URL POSTGRES_URL TASKS_BACKEND SHEET_COPY_FIRST SHEETCOPY_TEST_DB TASKS_TEST_DB
# Ads database outage flows (ads-outage.sh): MOCK_DBFAIL=quota | auth | timeout makes every Ads database query throw what the real host says (honoured only with ADS_TEST_DB=pglite);
# MOCK_RESEND=1 gives the app a throwaway mail key (mail goes to the recorder in the mock, nowhere else); MOCK_FALLBACK_EMAIL sets ADS_ALERT_FALLBACK_EMAIL (made-up addresses).
unset ADS_TEST_DB_FAIL ADS_ALERT_FALLBACK_EMAIL
[ -n "$MOCK_DBFAIL" ] && export ADS_TEST_DB_FAIL=$MOCK_DBFAIL
[ "$MOCK_RESEND" = 1 ] && export RESEND_API_KEY=mock-resend-key-not-real
[ -n "$MOCK_FALLBACK_EMAIL" ] && export ADS_ALERT_FALLBACK_EMAIL=$MOCK_FALLBACK_EMAIL
# Ads (Meta): never inherit real settings. The base address points at the Meta mock (:4556) so even a stray call cannot reach Meta; the ads flows set the rest themselves.
unset META_ADS_TOKEN META_AD_ACCOUNT_ID META_PIXEL_ID META_PAGE_ID META_ADS_LIVE ADS_TEST_DB
export META_ADS_BASE=http://localhost:4556
# MOCK_ADS=dry | live (ads-settings.sh only): fake Meta settings so Settings shows the other modes. The token is a throwaway word; the mock accepts any.
if [ "$MOCK_ADS" = dry ] || [ "$MOCK_ADS" = live ]; then export META_ADS_TOKEN=mock-ads-token-for-the-settings-test META_AD_ACCOUNT_ID=act_MOCK1 META_PIXEL_ID=PIX1 META_PAGE_ID=PAGE1; fi
[ "$MOCK_ADS" = live ] && export META_ADS_LIVE=live
export OPS_SECRET="$(cat "$K/out/ops_secret")"
export CALENDAR_SHEET_ID=mock-sheet SOCIAL_SHEET_ID=mock-social
export MOCK_LOG="$K/out/mock.log"
# The mock accepts any signed token: without a real service account, sign with a throwaway local key
if [ -z "$GOOGLE_PRIVATE_KEY" ]; then
  [ -s "$K/out/test_key.pem" ] || (umask 077; openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out "$K/out/test_key.pem" 2>/dev/null)
  export GOOGLE_PRIVATE_KEY="$(cat "$K/out/test_key.pem")" GOOGLE_SERVICE_ACCOUNT_EMAIL=mock@test.local
fi
# Course Library: a fake Circle (read only), a stand-in website sheet (the mock serves every sheet id) and site refresh
export CIRCLE_API_TOKEN=mock CIRCLE_API_BASE=$M/circle WEBSITE_SHEET_ID=mock-website SITE_URL=$M/site COURSES_REVALIDATE_SECRET=mock-secret REVALIDATE_SECRET=mock-secret REPLAY_REPORT_KEY=mock-replay-key
export KALIGHAT_COVER_URL=$M/img/kalighat.png
# Landing Pages: the website's /api/landing-pages feed comes from the mock (MOCK_NOLP=1 makes it a 404)
export LANDING_PAGES_URL=$M/site/api/landing-pages
# CE credits ledger (/ops/ce): the website's CE admin API comes from the mock
export CE_ADMIN_KEY=mock-ce
# YouTube: dispatches go to the mock's fake GitHub; the pipeline's calls use a throwaway secret; no Blob (thumbnails kept in memory)
unset BLOB_READ_WRITE_TOKEN
export GITHUB_API_BASE=$M/github GITHUB_PIPELINE_TOKEN=mock-gh OPS_PIPELINE_SECRET=mock-pipeline-secret-0123456789abcdef
# Videos › Instagram clips (clips.cjs): MOCK_VIMEO=1 points Vimeo reads at the mock's two course videos
if [ "$MOCK_VIMEO" = 1 ]; then export VIMEO_API_BASE=$M/vimeo VIMEO_TOKEN=mock-vimeo; fi
# Content v2: Instagram (read only) and Drive uploads against the mock; a local-only cron key for /api/ops/social-sync
export META_GRAPH_URL=$M/graph META_ACCESS_TOKEN=mock META_IG_USER_ID=IG1 META_APP_ID=1 META_APP_SECRET=mock
export DRIVE_API_BASE=$M/gdrive DRIVE_UPLOAD_USER=jacob@embodiedphilosophy.com SOCIAL_UPLOADS_FOLDER_ID=mockfolder0123456789
export CRON_SECRET=mock-cron-secret OPS_LIVE=${MOCK_OPS_LIVE:-1}   # MOCK_OPS_LIVE=0: the app starts as it does on a project where the jobs are paused (final-sweep-crons.sh)
export SOCIAL_INGEST_SECRET=mock-ingest-secret-0123456789
# Ads PR 2 (campaign drafts): copy drafting goes to the mock Anthropic on :4555, with a throwaway key; the real key is never used (unset first). Pictures are kept inline
# (no Blob) and Ads tables live in PGlite, an in-process Postgres, so no test touches a real database. All three switches are inert unless set, and are not set in production.
unset ANTHROPIC_API_KEY ANTHROPIC_BASE
export ANTHROPIC_BASE=$M/anthropic ANTHROPIC_API_KEY=mock-anthropic-key-not-real ADS_TEST_BLOB=inline ADS_TEST_DB=pglite
if [ "$MOCK_NOKEY" = 1 ]; then unset ANTHROPIC_API_KEY; fi   # ads-drafts.sh: a run with no drafting key
# Tarka › Republishing: the old site's archive, Tarka's Substack and the scan's research model are the tarka mock (:4558), with a throwaway sign-in only it accepts.
# MOCK_NOSUBSTACK=1: no sign-in (Push off, Copy for Substack only).
export TARKA_ARCHIVE_ORIGIN=http://localhost:4558 TARKA_SUBSTACK_URL=http://localhost:4558 TARKA_SCAN_BASE=http://localhost:4558/anthropic TARKA_SUBSTACK_SID=mock-substack-sid-not-real TARKA_SUBSTACK_USER_ID=42
[ "$MOCK_NOSUBSTACK" = 1 ] && unset TARKA_SUBSTACK_SID
true
# Ads PR 4 (the Practice Report link): never the real quiz database. REPORT_TEST_DB=pglite (MOCK_REPORT=1, ads-library.sh only) gives a synthetic quiz in an in-process Postgres;
# otherwise the link is not connected. Inert unless set; not set in production.
unset REPORT_DATABASE_URL REPORT_TEST_DB REPORT_TEST_SET
if [ "$MOCK_REPORT" = 1 ]; then export REPORT_TEST_DB=pglite; fi
# Real leads (lib/ops/adsrealleads.js): the quiz's finished-quiz totals come from the mock's /__leads/rows (set with /__leads), so a test can choose them.
# ads-realleads.mjs unsets it to read the synthetic quiz instead. Inert unless set; not set in production.
export REPORT_TEST_LEADS_URL=$M/__leads/rows
# Alerts (Ads safety net): text and WhatsApp go through Twilio. Never inherit real settings; TWILIO_BASE points at the Twilio mock (:4557) so even a stray call cannot reach Twilio.
# MOCK_TWILIO=sms | both | template (alert flows only) gives the app throwaway settings so the alert channels have something to send through (at the mock only).
unset TWILIO_ACCOUNT_SID TWILIO_AUTH_TOKEN TWILIO_SMS_FROM TWILIO_WHATSAPP_FROM TWILIO_WHATSAPP_TEMPLATE_SID
export TWILIO_BASE=http://localhost:4557
if [ "$MOCK_TWILIO" = sms ] || [ "$MOCK_TWILIO" = both ] || [ "$MOCK_TWILIO" = template ]; then export TWILIO_ACCOUNT_SID=ACmocktwilioaccount0000000000000000 TWILIO_AUTH_TOKEN=mock-twilio-token-not-real TWILIO_SMS_FROM=+15005550006; fi
if [ "$MOCK_TWILIO" = both ] || [ "$MOCK_TWILIO" = template ]; then export TWILIO_WHATSAPP_FROM=+14155238886; fi
[ "$MOCK_TWILIO" = template ] && export TWILIO_WHATSAPP_TEMPLATE_SID=HXmocktemplate00000000000000000000
# MOCK_META=ready (alert flows only): the Meta key, ad account and pixel set (the safety switch stays OFF: reads need only the key) so the watchdog has an account to read at the mock.
if [ "$MOCK_META" = ready ]; then export META_ADS_TOKEN=mock-ads-token-for-the-safety-test META_AD_ACCOUNT_ID=act_MOCK1 META_PIXEL_ID=PIX1 META_PAGE_ID=PAGE1; fi
# Ads PR 5 (Audience insights, ads-insights.sh only): switch a source off by taking its key away (the Circle and Kit keys are throwaway words that only the mock accepts).
# MOCK_NOCIRCLE=1: no Circle key. MOCK_NOKIT=1: no Kit key. (MOCK_NOKEY=1 above: no Anthropic key; MOCK_REPORT=1 above: the synthetic quiz.)
[ "$MOCK_NOCIRCLE" = 1 ] && unset CIRCLE_API_TOKEN
[ "$MOCK_NOKIT" = 1 ] && unset KIT_API_KEY
# Ads › What we've learned (ads-learned.sh): MOCK_HISTORY_BUDGET=<ms> shortens one history run's time budget and MOCK_HISTORY_GUARD=<ms> the server's "answer anyway" time, so a big synthetic account must stop part-way.
unset ADS_HISTORY_BUDGET_MS ADS_HISTORY_GUARD_MS
[ -n "$MOCK_HISTORY_BUDGET" ] && export ADS_HISTORY_BUDGET_MS=$MOCK_HISTORY_BUDGET
[ -n "$MOCK_HISTORY_GUARD" ] && export ADS_HISTORY_GUARD_MS=$MOCK_HISTORY_GUARD
# Business › Finance › Free trials: a fake Stripe (read only) with a throwaway key only the mock accepts. MOCK_NOSTRIPE=1: no key (the card's "not connected" note).
export STRIPE_API_BASE=$M/stripe STRIPE_TRIALS_KEY=mock-stripe-key
[ "$MOCK_NOSTRIPE" = 1 ] && unset STRIPE_TRIALS_KEY
true
# Month forecast (forecast.sh): MOCK_FORECAST_KEY=1 gives the app a throwaway forecast key (otherwise none, so the API fails closed); MOCK_FORECAST_WRITE=live switches the daily sheet tab on (at the mock only).
unset FORECAST_API_KEY FORECAST_SHEET_WRITE
[ "$MOCK_FORECAST_KEY" = 1 ] && export FORECAST_API_KEY=mock-forecast-key-not-real
[ "$MOCK_FORECAST_WRITE" = live ] && export FORECAST_SHEET_WRITE=live
true
# Quiz (the quiz site's dashboard, lib/ops/quizadmin.js): the quiz site is the mock (/quiz), with a throwaway key only the mock accepts. MOCK_NOQUIZ=1: no key (the "not connected" note).
export QUIZ_REPORT_URL=$M/quiz QUIZ_ADMIN_KEY=mock-quiz-key-not-real
[ "$MOCK_NOQUIZ" = 1 ] && unset QUIZ_ADMIN_KEY
true
# Page visits (lib/ops/pagevisits.js): Vercel Web Analytics answered by the mock's /vercel (set with /__visits). Test only.
export VERCEL_API_BASE=$M/vercel
export VERCEL_ANALYTICS_TOKEN=mock-vercel-token
# Sheets read from the database copy first (lib/ops/sheetcopy.js, Dec 17 2026): COPY_FIRST=1 run.sh switches it on, with the copy in an
# in-process Postgres (never Neon). Off by default, as in production until SHEET_COPY_FIRST=1 is set there.
if [ "$COPY_FIRST" = 1 ]; then export SHEET_COPY_FIRST=1 SHEETCOPY_TEST_DB=pglite CRON_SECRET=mock-cron-secret; fi
# Tasks in an in-process Postgres (lib/ops/taskdb.js, Dec 18 2026): TASKS_DB=1 run.sh, so task flows can be tested with real saves.
if [ "$TASKS_DB" = 1 ]; then export TASKS_TEST_DB=pglite; fi
