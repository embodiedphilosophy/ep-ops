#!/usr/bin/env bash
# Ads › Autonomy in the app. The app is restarted three times (Meta, the mock Revenue & Metrics sheet and the mail recorder are the mocks on :4556 / :4555; nothing real is contacted):
#   a. jobs live, the Meta switch ON at the mock (MOCK_ADS=live):   ads-autonomy-api.mjs a, then ads-autonomy.cjs (the browser, desktop and phone)
#   b. jobs paused (MOCK_OPS_LIVE=0), the Meta switch off (MOCK_ADS=dry):   ads-autonomy-api.mjs b   (both lamps closed)
#   c. the database out of use (MOCK_DBFAIL=quota), a mail key and a fallback address:   ads-autonomy-api.mjs c   (nothing automatic happens)
# The decision rules, the limits, the kill switch trip, the alerts and the track record maths are in ads-autonomy.mjs (node, run on its own). Needs a build. Restarts the app normally at the end.
cd "$(dirname "$0")/../.."
bad=0
for ph in a b c; do
  case $ph in
    a) export MOCK_ADS=live MOCK_OPS_LIVE=1 MOCK_DBFAIL= MOCK_RESEND= MOCK_FALLBACK_EMAIL=;;
    b) export MOCK_ADS=dry MOCK_OPS_LIVE=0 MOCK_DBFAIL= MOCK_RESEND= MOCK_FALLBACK_EMAIL=;;
    c) export MOCK_ADS=live MOCK_OPS_LIVE=1 MOCK_DBFAIL=quota MOCK_RESEND=1 MOCK_FALLBACK_EMAIL=backup.ops@example.test;;
  esac
  echo "== phase $ph"
  bash scripts/ops-test/run.sh --no-build >/dev/null 2>&1
  source scripts/ops-test/env.sh
  node scripts/ops-test/ads-autonomy-api.mjs $ph || bad=1
  [ $ph = a ] && { node scripts/ops-test/ads-autonomy.cjs || bad=1; }
done
export MOCK_ADS= MOCK_OPS_LIVE= MOCK_DBFAIL= MOCK_RESEND= MOCK_FALLBACK_EMAIL=
bash scripts/ops-test/run.sh --no-build >/dev/null 2>&1
exit $bad
