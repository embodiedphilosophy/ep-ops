#!/usr/bin/env bash
# The revenue floor, end to end on the mocks (nothing real is contacted; the Meta mock must see no write):
#   0. in node: floor-math.mjs (the floor's arithmetic by hand and against an independent oracle), floor-ads.mjs (where the ads' numbers come from: real sales or Meta's number, the one setting, the old shaping gone, the digest)
#   a. app with the jobs live, the Meta switch ON at the mock only, a mail key and a throwaway forecast key (MOCK_ADS=live MOCK_OPS_LIVE=1 MOCK_RESEND=1 MOCK_FORECAST_KEY=1):
#        floor-api.mjs a (roles, the schema, the figures against the oracle, bare or target, real against Meta, the return under 1.2, covered / Meta down / no Subscriptions tab / sheet down, the morning route's digest
#        and once-a-day alert), then floor.cjs (the Forecast card and the Autonomy line in a browser at 1360 and 390 px)
#   c. the database out of use (MOCK_DBFAIL=quota): floor-api.mjs c
# Needs a build. Restarts the app normally at the end.
cd "$(dirname "$0")/../.."
bad=0
quiet() { grep -v "Warning\|Reparsing\|eliminate\|trace-warn"; }
bash scripts/ops-test/run.sh --no-build >/dev/null 2>&1; source scripts/ops-test/env.sh
for f in floor-math floor-ads; do node scripts/ops-test/$f.mjs 2>&1 | quiet; [ "${PIPESTATUS[0]}" = 0 ] || bad=1; done
for ph in a c; do
  case $ph in
    a) export MOCK_ADS=live MOCK_OPS_LIVE=1 MOCK_DBFAIL= MOCK_RESEND=1 MOCK_FORECAST_KEY=1 MOCK_FALLBACK_EMAIL=;;
    c) export MOCK_ADS=live MOCK_OPS_LIVE=1 MOCK_DBFAIL=quota MOCK_RESEND=1 MOCK_FORECAST_KEY=1 MOCK_FALLBACK_EMAIL=backup.ops@example.test;;
  esac
  echo "== phase $ph"
  bash scripts/ops-test/run.sh --no-build >/dev/null 2>&1
  source scripts/ops-test/env.sh
  node scripts/ops-test/floor-api.mjs $ph || bad=1
  [ $ph = a ] && { node scripts/ops-test/floor.cjs || bad=1; }
done
export MOCK_ADS= MOCK_OPS_LIVE= MOCK_DBFAIL= MOCK_RESEND= MOCK_FORECAST_KEY= MOCK_FALLBACK_EMAIL=
bash scripts/ops-test/run.sh --no-build >/dev/null 2>&1
exit $bad
