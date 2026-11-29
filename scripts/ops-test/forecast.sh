#!/usr/bin/env bash
# Business › Forecast, end to end on the mocks (nothing real is contacted; the Meta mock must see no write):
#   0. forecast-math.mjs (the arithmetic by hand and against an independent oracle), forecast-gusto.mjs (Gusto report to monthly totals only), forecast-widen.mjs (Room to widen), forecast-rules.mjs (the morning rules ON and OFF; the setting), in node
#   1. app with a throwaway forecast key: forecast-api.mjs main (roles, the key, the schema, the figures against the oracle, stale bank list, payroll unavailable, no Budget, no sales, the sheet down, privacy, the settings switch, the sheet job's dry run)
#      then forecast.cjs (the page at 1360 and 390 px)
#   2. app with NO forecast key: forecast-api.mjs nokey (the API fails closed: only a signed-in director)
#   3. app with FORECAST_SHEET_WRITE=live: forecast-api.mjs live (the daily job makes and fills the "Forecast (Ops)" tab through store.js, with the Change Log, and touches no other tab)
# Needs a build. Restarts the app normally at the end.
cd "$(dirname "$0")/../.."
bad=0
quiet() { grep -v "Warning\|Reparsing\|eliminate\|trace-warn"; }
bash scripts/ops-test/run.sh --no-build >/dev/null 2>&1; source scripts/ops-test/env.sh
for f in forecast-math forecast-gusto forecast-widen forecast-rules; do node scripts/ops-test/$f.mjs 2>&1 | quiet; [ "${PIPESTATUS[0]}" = 0 ] || bad=1; done
MOCK_FORECAST_KEY=1 bash scripts/ops-test/run.sh --no-build >/dev/null 2>&1; MOCK_FORECAST_KEY=1 source scripts/ops-test/env.sh
node scripts/ops-test/forecast-api.mjs main || bad=1
node scripts/ops-test/forecast.cjs || bad=1
bash scripts/ops-test/run.sh --no-build >/dev/null 2>&1; source scripts/ops-test/env.sh
node scripts/ops-test/forecast-api.mjs nokey || bad=1
MOCK_FORECAST_WRITE=live bash scripts/ops-test/run.sh --no-build >/dev/null 2>&1; MOCK_FORECAST_WRITE=live source scripts/ops-test/env.sh
node scripts/ops-test/forecast-api.mjs live || bad=1
bash scripts/ops-test/run.sh --no-build >/dev/null 2>&1
exit $bad
