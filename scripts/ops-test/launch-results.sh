#!/usr/bin/env bash
# Launch results, end to end (the mocks only; nothing real is contacted): the pure rules and the email-link tags in node (launch-results.mjs), the designed world through the app (launch-results-api.mjs main), the page in a browser at 1360 and 390 px
# (launch-results.cjs), the email-link switch off / on / off (launch-results-api.mjs tags), and the Ads database being down (dbfail). Needs a build. Each part starts from a fresh run.sh.
cd "$(dirname "$0")/../.."
bad=0
bash scripts/ops-test/run.sh --no-build >/dev/null 2>&1; source scripts/ops-test/env.sh
node scripts/ops-test/launch-results.mjs || bad=1
MOCK_ADS=dry bash scripts/ops-test/run.sh --no-build >/dev/null 2>&1; MOCK_ADS=dry source scripts/ops-test/env.sh
node scripts/ops-test/launch-results-api.mjs main || bad=1
node scripts/ops-test/launch-results.cjs || bad=1
MOCK_ADS=dry bash scripts/ops-test/run.sh --no-build >/dev/null 2>&1; MOCK_ADS=dry source scripts/ops-test/env.sh
node scripts/ops-test/launch-results-api.mjs tags || bad=1
MOCK_ADS=dry MOCK_DBFAIL=quota bash scripts/ops-test/run.sh --no-build >/dev/null 2>&1; MOCK_ADS=dry MOCK_DBFAIL=quota source scripts/ops-test/env.sh
node scripts/ops-test/launch-results-api.mjs dbfail || bad=1
bash scripts/ops-test/run.sh --no-build >/dev/null 2>&1
exit $bad
