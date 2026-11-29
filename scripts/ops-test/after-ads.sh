#!/usr/bin/env bash
# Business › Finance › After ad costs, end to end (nothing real is contacted: the sheet is the mock's designed 14-month Transactions tab and its P&L, the customer ledger is an in-process Postgres).
# The app is restarted for each phase, so no read is left over from the one before:
#   ok         after-ads-api.mjs ok (roles, every month against the oracle, by hand, products, the reads, no person anywhere; the Customer value ledger reads the sheet; new customers and 90-day value), then after-ads.cjs ok (1360 and 390 px)
#   sheetdown  the sales tab refuses the sheet: after-ads-api.mjs sheetdown, after-ads.cjs sheetdown
#   dbdown     the database is out (MOCK_DBFAIL=quota): after-ads-api.mjs dbdown, after-ads.cjs dbdown
# Needs a build. Restarts the app normally at the end.
cd "$(dirname "$0")/../.."
bad=0
# run.sh waits only a second after stopping the app; wait until the port is really free, so the new app is not refused by the one that is still shutting down
stop_app() { pkill -f '^next-server' || true; pkill -f '^npm exec next start' || true; for _ in $(seq 30); do curl -s -o /dev/null --max-time 1 http://localhost:3100/ || break; sleep 0.5; done; }
for ph in ok sheetdown dbdown; do
  echo "== $ph"
  [ $ph = dbdown ] && export MOCK_DBFAIL=quota || export MOCK_DBFAIL=
  stop_app; bash scripts/ops-test/run.sh --no-build >/dev/null 2>&1; source scripts/ops-test/env.sh
  for _ in $(seq 40); do [ "$(curl -s -o /dev/null -w '%{http_code}' http://localhost:3100/api/ops/after-ad-costs)" = 403 ] && break; sleep 1; done   # wait until the app answers (this route says 403 to nobody)
  node scripts/ops-test/after-ads-api.mjs $ph || bad=1
  node scripts/ops-test/after-ads.cjs $ph || bad=1
done
export MOCK_DBFAIL=
stop_app; bash scripts/ops-test/run.sh --no-build >/dev/null 2>&1
exit $bad
