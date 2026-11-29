#!/usr/bin/env bash
# The ad safety net with the database out of use. First the node checks (ads-outage.mjs: failure words, the clock, recipients, the email), then the app restarted for each phase
# (Meta, Twilio and the mail recorder are the mocks; the failing database is PGlite made to throw, ADS_TEST_DB_FAIL, which only works with ADS_TEST_DB=pglite):
#   q  quota exceeded, Meta + Twilio + mail key + fallback address:  ads-outage-api.mjs q, then ads-outage.cjs (the page)
#   a  login refused    t  no answer    c  quota exceeded, NO Meta key    n  the database is fine (the normal path)
# Mock only; the real Meta, Twilio, Resend and Neon are never contacted. Needs a build. Restarts the app normally at the end.
cd "$(dirname "$0")/../.."
bad=0
bash scripts/ops-test/run.sh --no-build >/dev/null 2>&1; source scripts/ops-test/env.sh
node scripts/ops-test/ads-outage.mjs || bad=1
for ph in q a t c n; do
  case $ph in q) export MOCK_META=ready MOCK_TWILIO=both MOCK_RESEND=1 MOCK_DBFAIL=quota MOCK_FALLBACK_EMAIL=backup.ops@example.test;;
    a) export MOCK_META=ready MOCK_TWILIO=both MOCK_RESEND=1 MOCK_DBFAIL=auth MOCK_FALLBACK_EMAIL=backup.ops@example.test;;
    t) export MOCK_META=ready MOCK_TWILIO=both MOCK_RESEND=1 MOCK_DBFAIL=timeout MOCK_FALLBACK_EMAIL=backup.ops@example.test;;
    c) export MOCK_META= MOCK_TWILIO= MOCK_RESEND=1 MOCK_DBFAIL=quota MOCK_FALLBACK_EMAIL=backup.ops@example.test;;
    n) export MOCK_META=ready MOCK_TWILIO=both MOCK_RESEND=1 MOCK_DBFAIL= MOCK_FALLBACK_EMAIL=;; esac
  echo "== phase $ph"
  bash scripts/ops-test/run.sh --no-build >/dev/null 2>&1
  source scripts/ops-test/env.sh
  node scripts/ops-test/ads-outage-api.mjs $ph || bad=1
  [ $ph = q ] && { node scripts/ops-test/ads-outage.cjs || bad=1; }
done
export MOCK_META= MOCK_TWILIO= MOCK_RESEND= MOCK_DBFAIL= MOCK_FALLBACK_EMAIL=
bash scripts/ops-test/run.sh --no-build >/dev/null 2>&1
exit $bad
