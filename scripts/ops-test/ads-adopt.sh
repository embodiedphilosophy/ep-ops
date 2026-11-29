#!/usr/bin/env bash
# Ads › Autonomy, Build 2 (adopting campaigns made outside Ops), in the app. The app is restarted for each phase (Meta, the mock Revenue & Metrics sheet and Kit are the mocks on :4556 / :4555; nothing real is contacted):
#   a. jobs live, the Meta switch ON at the mock (MOCK_ADS=live):   ads-adopt-api.mjs a, then ads-adopt.cjs (the browser: desktop and phone)
#   c. the database out of use (MOCK_DBFAIL=quota):                 ads-adopt-api.mjs c   (nothing automatic happens)
# The decision rules, the sync, Reverse, the limits and the Make comparison's maths are in ads-adopt.mjs (node, run on its own: fast.sh ads-adopt.mjs). Needs a build. Restarts the app normally at the end.
cd "$(dirname "$0")/../.."
bad=0
for ph in a c; do
  case $ph in
    a) export MOCK_ADS=live MOCK_OPS_LIVE=1 MOCK_DBFAIL= MOCK_RESEND= MOCK_FALLBACK_EMAIL=;;
    c) export MOCK_ADS=live MOCK_OPS_LIVE=1 MOCK_DBFAIL=quota MOCK_RESEND=1 MOCK_FALLBACK_EMAIL=backup.ops@example.test;;
  esac
  echo "== phase $ph"
  bash scripts/ops-test/run.sh --no-build >/dev/null 2>&1
  source scripts/ops-test/env.sh
  node scripts/ops-test/ads-adopt-api.mjs $ph || bad=1
  [ $ph = a ] && { node scripts/ops-test/ads-adopt.cjs || bad=1; }
done
export MOCK_ADS= MOCK_OPS_LIVE= MOCK_DBFAIL= MOCK_RESEND= MOCK_FALLBACK_EMAIL=
bash scripts/ops-test/run.sh --no-build >/dev/null 2>&1
exit $bad
