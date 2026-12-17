#!/usr/bin/env bash
# Sheets read from the database copy first (SHEET_COPY_FIRST, Dec 17 2026), whole app on the mock: how many times Ops asks Google
# when people open pages, with the switch off and on. Starts its own run.sh twice (and a read counter). Run from the repo root.
cd "$(dirname "$0")/../.."
ok=0; bad=0; t() { if [ "$2" = 1 ]; then ok=$((ok+1)); echo "ok   $1"; else bad=$((bad+1)); echo "FAIL $1 ($3)"; fi; }
COUNT_LOG=1 node scripts/ops-test/sheetcount.mjs > scripts/ops-test/out/sheetcount.log & CP=$!
trap 'kill $CP 2>/dev/null; pkill -f "next start" 2>/dev/null; pkill -f mock.mjs 2>/dev/null' EXIT
B=http://localhost:3100; PAGES="/ops/schedule /ops/programs /ops /ops/teachers /ops/scaffolding /ops/marketing"
count() { curl -s localhost:4556/__count | python3 -c "import sys,json; print(json.load(sys.stdin)['$1'])"; }
visit() { C="ep_ops=$(sed 's/^ep_ops=//' scripts/ops-test/out/cookie.txt)"; for p in $PAGES; do curl -s -o /dev/null -b "$C" "$B$p"; done; }
start() { pkill -f "next start" 2>/dev/null; pkill -f mock.mjs 2>/dev/null; sleep 2; (env "$@" SHEETS_COUNT=1 bash scripts/ops-test/run.sh --no-build > scripts/ops-test/out/copy-first-run.log 2>&1 &); for i in $(seq 60); do curl -s -o /dev/null "$B/ops" && break; sleep 1; done; sleep 3; }

# A working session: open the pages, save something (a new practice email: a write to the Calendar sheet, then refreshSite), open them again.
# A save expires every cached sheet read, so with the switch off every page reads every tab again; with it on, that spreadsheet's copies
# are refreshed in one batch and pages keep reading the copy.
save() { C="ep_ops=$(sed 's/^ep_ops=//' scripts/ops-test/out/cookie.txt)"; curl -s -o /dev/null -b "$C" -H 'Content-Type: application/json' -X POST "$B/api/ops/email/plan" \
  -d '{"action":"create","subject":"Copy test","planned_date":"2027-03-01","planned_time_et":"10:00","event_id":"","type":"Promo","blocks":[{"type":"text","text":"Hi"}],"audience":{"include":[],"exclude":[]}}'; sleep 2; }
session() { visit; curl -s localhost:4556/__reset >/dev/null; for i in 1 2 3; do save; visit; done; }

start COPY_FIRST=0; session; OFF=$(count reads); OFFB=$(count batch); OFFM=$(count missing)
echo "     switch off: $OFF Google reads ($OFFM of them for tabs the practice data lacks, $OFFB batch) for 3 rounds of: save, then open ${PAGES// /, }"
start COPY_FIRST=1; session; ON=$(count reads); ONB=$(count batch); ONM=$(count missing)
echo "     switch on:  $ON Google reads ($ONM for tabs the practice data lacks) + $ONB batch reads for the same"
t "switch on: under half the Google reads of off, the saves' own fresh reads included (tabs the practice data lacks not counted)" $([ $((ON - ONM + ONB)) -le $(((OFF - OFFM) / 2)) ] && echo 1) "on=$((ON-ONM))+$ONB off=$((OFF-OFFM))"
# Opening pages with nothing saved: every tab comes from the copy
curl -s localhost:4556/__reset >/dev/null; visit; visit; echo "     no saves, switch on: $(curl -s localhost:4556/__count)"
# What's left are the few reads the code asks for fresh on purpose (Team, Mentee Mentors, the Scaffolding list, Email Plan formulas…):
# at most one per page opening, never one per tab. Six pages opened twice: at most 12.
t "switch on, no saves: opening six pages twice asks Google only for the few fresh reads (≤ 12)" $([ $(( $(count reads) - $(count missing) )) -le 12 ] && echo 1) "reads=$(count reads) missing=$(count missing)"

# The every-minute refresh
curl -s localhost:4556/__reset >/dev/null
start COPY_FIRST=1; visit; curl -s localhost:4556/__reset >/dev/null
R=$(curl -s "$B/api/ops/sheet-copy?key=mock-cron-secret")
echo "     refresh: $R"
t "the every-minute refresh answers ok" $(echo "$R" | python3 -c "import sys,json; print(1 if json.load(sys.stdin).get('ok') else 0)") "$R"
t "it refreshes every copy with a handful of batch reads" $(echo "$R" | python3 -c 'import sys,json; j=json.load(sys.stdin); print(1 if j["copies"] >= 10 and j["reads"] <= 12 else 0)') "$R"
t "without the key it refuses" $([ "$(curl -s -o /dev/null -w '%{http_code}' "$B/api/ops/sheet-copy")" = 401 ] && echo 1) "status"
echo "$ok passed, $bad failed"; [ $bad = 0 ]
