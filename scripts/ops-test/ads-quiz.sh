#!/usr/bin/env bash
# Ads › Quiz in the app. Restarts the app for each case (nothing real is contacted: the quiz database is an in-process Postgres holding made-up people, or a connection string to the loopback):
#   0. ads-quiz.mjs: reportdata.js and quizsay.js in node against the synthetic quiz (expected numbers from quiz-expected.json, worked out in quiz-expected.py)
#   off    MOCK_QUIZ unset: not connected                        rich   MOCK_QUIZ=rich: 300 people, every question     basic  MOCK_QUIZ=basic: the same people on the first view only
#   tiny   MOCK_QUIZ=tiny: 12 people                             empty  MOCK_QUIZ=empty: nobody                          broken MOCK_QUIZ=broken: a database that cannot be reached
# Each case runs ads-quiz-api.mjs <case>, and ads-quiz.cjs <case> in a browser (1360px and 390px). Needs a build. Restarts the app normally at the end.
cd "$(dirname "$0")/../.."
bad=0
source scripts/ops-test/env.sh
node scripts/ops-test/ads-quiz.mjs || bad=1
for c in off rich basic tiny empty broken; do
  if [ $c = off ]; then bash scripts/ops-test/run.sh --no-build >/dev/null 2>&1; else MOCK_QUIZ=$c bash scripts/ops-test/run.sh --no-build >/dev/null 2>&1; fi
  source scripts/ops-test/env.sh
  echo "== $c"; node scripts/ops-test/ads-quiz-api.mjs $c || bad=1
  node scripts/ops-test/ads-quiz.cjs $c || bad=1
done
bash scripts/ops-test/run.sh --no-build >/dev/null 2>&1
exit $bad
