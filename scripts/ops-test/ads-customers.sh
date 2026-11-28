#!/usr/bin/env bash
# Ads › Customer value, end to end (nothing real is contacted: the Kit and Circle mocks serve a designed set of synthetic buyers, an in-process Postgres keeps the ledger):
#   0. ads-customers.mjs: the whole ledger in node (identity key, privacy scans, idempotency, resuming, refunds, currencies, duplicates, window maths, suppression, spend, failing closed)
#   1. app, nothing read yet: ads-customers-api.mjs empty (roles, the cron's gates, a preview that asks nothing), ads-customers.cjs empty (the empty page, both widths)
#   3. app, with the designed revenue sheet (Transactions tab) as the source and Kit and Circle holding purchases they must not be asked for: ads-customers-ledger.mjs (node: headings by name, fallback, no double counting, refunds, resuming, Repeat buying by hand and against an oracle), ads-customers-api.mjs ledger, ads-customers.cjs ledger (the page, Repeat buying, 1360 and 390 px)
#   2. app, after one read of the designed world: ads-customers-api.mjs full (the read, the answers, no person anywhere), ads-customers.cjs full (the page at 1360 and 390 px), ads-customers.cjs states (crafted answers: not set up, not connected, first read part-way, spend, errors)
# Needs a build. Restarts the app normally at the end.
cd "$(dirname "$0")/../.."
bad=0
bash scripts/ops-test/run.sh --no-build >/dev/null 2>&1; source scripts/ops-test/env.sh
node scripts/ops-test/ads-customers.mjs || bad=1
node scripts/ops-test/ads-customers-ledger.mjs || bad=1
bash scripts/ops-test/run.sh --no-build >/dev/null 2>&1; source scripts/ops-test/env.sh
node scripts/ops-test/ads-customers-api.mjs empty || bad=1
node scripts/ops-test/ads-customers.cjs empty || bad=1
node scripts/ops-test/ads-customers-api.mjs full || bad=1
node scripts/ops-test/ads-customers.cjs full || bad=1
node scripts/ops-test/ads-customers.cjs states || bad=1
bash scripts/ops-test/run.sh --no-build >/dev/null 2>&1; source scripts/ops-test/env.sh
node scripts/ops-test/ads-customers-api.mjs ledger || bad=1
node scripts/ops-test/ads-customers.cjs ledger || bad=1
bash scripts/ops-test/run.sh --no-build >/dev/null 2>&1
exit $bad
