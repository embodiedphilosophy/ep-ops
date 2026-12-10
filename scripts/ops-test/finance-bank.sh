#!/bin/bash
# Business › Finance with the bank data behind: restarts the app with the sheet mock's bank data stopping two months ago, runs finance-bank.cjs, then restarts it as normal.
K=$(cd "$(dirname "$0")" && pwd); cd "$K/../.." || exit 1
[ "$1" = "--no-build" ] || npm run build >/dev/null || exit 1
CUR=$((10#$(date +%m))); STOPS=$(( CUR > 2 ? CUR - 2 : 1 ))
if [ "$CUR" -le 1 ]; then echo "skipped: needs a month before this one"; exit 0; fi
MOCK_BANK_STOPS=$STOPS bash "$K/run.sh" --no-build >/dev/null 2>&1
MOCK_BANK_STOPS=$STOPS node "$K/finance-bank.cjs"; bad=$?
bash "$K/run.sh" --no-build >/dev/null 2>&1
exit $bad
