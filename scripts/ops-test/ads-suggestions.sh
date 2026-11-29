#!/usr/bin/env bash
# Ads › Suggestions, end to end on the mocks (nothing real is contacted):
#   0. in node: ads-suggestions.mjs (the rules by hand: which cards exist, the ranking, the floor, dismiss and the 30 days, built and launched, the pictures)
#   a. the Meta key set and the safety switch ON at the Meta mock only (MOCK_ADS=live): ads-suggestions-api.mjs a (campaigns built through the app, the cards against Room to widen, the draft builder, the review page's
#      saves, Launch blocked / refused at each step / for real in order, the model's "why" and its bad answers), then ads-suggestions.cjs in a browser (1360 and 390 px) on the same state
#   d. the safety switch OFF and no drafting key (MOCK_ADS=dry MOCK_NOKEY=1): placeholders, Launch blocked, then "Recorded only", Meta sees no write
#   c. the database out of use (MOCK_DBFAIL=quota): a plain reason
# Needs a build. Restarts the app normally at the end.
cd "$(dirname "$0")/../.."
bad=0
quiet() { grep -v "Warning\|Reparsing\|eliminate\|trace-warn\|MODULE_TYPELESS"; }
bash scripts/ops-test/run.sh --no-build >/dev/null 2>&1; source scripts/ops-test/env.sh
node scripts/ops-test/ads-suggestions.mjs 2>&1 | quiet; [ "${PIPESTATUS[0]}" = 0 ] || bad=1
for ph in a d c; do
  case $ph in a) A="MOCK_ADS=live";; d) A="MOCK_ADS=dry MOCK_NOKEY=1";; c) A="MOCK_ADS=live MOCK_DBFAIL=quota";; esac
  echo "== phase $ph"
  env $A bash scripts/ops-test/run.sh --no-build >/dev/null 2>&1
  source scripts/ops-test/env.sh
  env $A node scripts/ops-test/ads-suggestions-api.mjs $ph || bad=1
  [ $ph = a ] && { env $A node scripts/ops-test/ads-suggestions.cjs || bad=1; }
done
bash scripts/ops-test/run.sh --no-build >/dev/null 2>&1
exit $bad
