#!/usr/bin/env bash
# Ads › Experiments, Findings and the Build 3 steps (auto-relaunch, reading experiments, reading launched suggestions), end to end on the mocks (nothing real is contacted):
#   0. in node: ads-experiments.mjs (the rules by hand: proposals, the verdict, findings as evidence and as a 90-day hold, then the engine in PGlite: each step Off / Recommend only / On, the kill switch, a person's "Read it now")
#   a. the Meta key set and the safety switch ON at the Meta mock only (MOCK_ADS=live): ads-experiments-api.mjs a (the build step in every state, the weekly limit, Make on AUTO, a person launching an automatically
#      built draft, two experiments planned, started by a person's Launch, read on their date, the findings; Meta sees no write from anything automatic), then ads-experiments.cjs in a browser (1360 and 390 px) on the same state
#   d. the safety switch OFF, no drafting key (MOCK_ADS=dry MOCK_NOKEY=1): nothing to propose, the hourly job as a dry run writes nothing
#   c. the database out of use (MOCK_DBFAIL=quota): a plain reason
# Needs a build. Restarts the app normally at the end.
cd "$(dirname "$0")/../.."
bad=0
bash scripts/ops-test/run.sh --no-build >/dev/null 2>&1; source scripts/ops-test/env.sh
node scripts/ops-test/ads-experiments.mjs 2>&1 | grep -v "Warning\|Reparsing\|eliminate\|trace-warn\|MODULE_TYPELESS"; [ "${PIPESTATUS[0]}" = 0 ] || bad=1
for ph in a d c; do
  case $ph in a) A="MOCK_ADS=live";; d) A="MOCK_ADS=dry MOCK_NOKEY=1";; c) A="MOCK_ADS=live MOCK_DBFAIL=quota";; esac
  echo "== phase $ph"
  env $A bash scripts/ops-test/run.sh --no-build >/dev/null 2>&1
  source scripts/ops-test/env.sh
  env $A node scripts/ops-test/ads-experiments-api.mjs $ph || bad=1
  [ $ph = a ] && { env $A node scripts/ops-test/ads-experiments.cjs || bad=1; }
done
bash scripts/ops-test/run.sh --no-build >/dev/null 2>&1
exit $bad
