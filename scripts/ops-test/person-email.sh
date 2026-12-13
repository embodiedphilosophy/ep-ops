#!/usr/bin/env bash
# Staff › a person › Change email (lib/ops/changeemail.js, /api/ops/person-email), against the mock. Fresh run.sh.
#   1. Floss (project manager) is refused; Irene (GM) may preview.
#   2. Preview writes nothing.
#   3. A plain change (Ryan → a new address): his Team row and his sessions' Teacher/Host Emails follow; the record opens at the new address.
#   4. A merge (Abha → Mary's address): Mary's Team row is kept, Abha's is cleared and taken off; sessions with both keep Mary once.
#   5. Same address and a bad address are refused.
set +u
cd "$(dirname "$0")/../.."
K=scripts/ops-test; source $K/env.sh
APP=http://localhost:3100; LOG=$K/out/mock.log
pass=0; fail=0
ok() { if eval "$2"; then echo "PASS $1"; pass=$((pass+1)); else echo "FAIL $1"; fail=$((fail+1)); fi; }
api() { curl -s -b "ep_ops=$(node $K/cookie.mjs "$1")" -H 'Content-Type: application/json' -X POST "$APP/api/ops/person-email" -d "$2"; }
code() { curl -s -o /dev/null -w '%{http_code}' -b "ep_ops=$(node $K/cookie.mjs "$1")" -H 'Content-Type: application/json' -X POST "$APP/api/ops/person-email" -d "$2"; }
J=jacob@embodiedphilosophy.com

ok "Floss is refused" '[ "$(code floss@example.com "{\"action\":\"preview\",\"from\":\"ryan@example.com\",\"to\":\"ryan.l@example.com\"}")" = 403 ]'
ok "Irene (GM) may preview" '[ "$(code irene@example.com "{\"action\":\"preview\",\"from\":\"ryan@example.com\",\"to\":\"ryan.l@example.com\"}")" = 200 ]'

before=$(grep -cE 'WROTE|APPENDED' $LOG)
P=$(api $J '{"action":"preview","from":"ryan@example.com","to":"ryan.l@example.com"}')
echo "preview: $P" | head -c 600; echo
ok "preview lists the Team tab" 'echo "$P" | grep -q "\"key\":\"team\""'
ok "preview is not a merge" 'echo "$P" | grep -q "\"merge\":false"'
ok "preview writes nothing" '[ "$(grep -cE "WROTE|APPENDED" $LOG)" = "$before" ]'

ok "same address refused" 'api $J "{\"action\":\"preview\",\"from\":\"ryan@example.com\",\"to\":\"Ryan@example.com\"}" | grep -q "already have"'
ok "bad address refused" 'api $J "{\"action\":\"preview\",\"from\":\"ryan@example.com\",\"to\":\"ryan\"}" | grep -q "valid new email"'

C=$(api $J '{"action":"change","from":"ryan@example.com","to":"ryan.l@example.com"}')
echo "change: $C"
ok "change done" 'echo "$C" | grep -q "\"ok\":true"'
ok "Team tab written" 'grep -E "WROTE" $LOG | grep -q "ryan.l@example.com"'
sleep 1
ok "record opens at the new address" '[ "$(curl -s -b "ep_ops=$(node $K/cookie.mjs $J)" "$APP/ops/staff/ryan.l%40example.com" | grep -c "can’t find that person")" = 0 ]'
ok "old address now unknown" 'curl -s -b "ep_ops=$(node $K/cookie.mjs $J)" "$APP/ops/staff/ryan%40example.com" | grep -q "can’t find that person"'

M=$(api $J '{"action":"preview","from":"abha@example.com","to":"mary@example.com"}')
echo "merge preview: $M" | head -c 600; echo
ok "merge detected" 'echo "$M" | grep -q "\"merge\":true"'
C2=$(api $J '{"action":"change","from":"abha@example.com","to":"mary@example.com"}')
echo "merge: $C2"
ok "merge done" 'echo "$C2" | grep -q "\"ok\":true"'
ok "old Team row taken off" 'grep -E "WROTE" $LOG | grep -q "Merged into mary@example.com"'
sleep 1
ok "Mary still opens" '[ "$(curl -s -b "ep_ops=$(node $K/cookie.mjs $J)" "$APP/ops/staff/mary%40example.com" | grep -c "can’t find that person")" = 0 ]'
ok "no session lists mary twice" '! grep -E "WROTE" $LOG | grep -qE "mary@example.com[^\"]*mary@example.com"'

# 6. Payroll: a duplicate's line repeating the real person's is marked removed, its own line moves, a finalized month is left alone,
#    the duplicate's usual rate is cleared (the real one kept) and the payroll admin address follows.
MOCK=http://localhost:4555
LH='["key","month","kind","name","email","what","date","hours","rate","amount","fixed","pay_via","paid_on","note","removed","updated_by","updated_at"]'
curl -s -X POST $MOCK/__tabs -H 'Content-Type: application/json' -d "{\"tabs\":{
 \"Payroll\":[$LH,
  [\"f:E900:dup@example.com\",\"2026-12\",\"faculty\",\"Dup\",\"dup@example.com\",\"Talk\",\"2026-12-01\",\"1\",\"\",\"150\",\"yes\",\"manual\",\"\",\"\",\"\",\"\",\"\"],
  [\"f:E900:real@example.com\",\"2026-12\",\"faculty\",\"Real\",\"real@example.com\",\"Talk\",\"2026-12-01\",\"1\",\"\",\"150\",\"yes\",\"manual\",\"\",\"\",\"\",\"\",\"\"],
  [\"f:E901:dup@example.com\",\"2026-12\",\"faculty\",\"Dup\",\"dup@example.com\",\"Other talk\",\"2026-12-03\",\"1\",\"\",\"300\",\"yes\",\"manual\",\"\",\"\",\"\",\"\",\"\"],
  [\"f:E800:dup@example.com\",\"2026-11\",\"faculty\",\"Dup\",\"dup@example.com\",\"Old talk\",\"2026-11-03\",\"1\",\"\",\"300\",\"yes\",\"manual\",\"\",\"\",\"\",\"\",\"\"]],
 \"Payroll Months\":[[\"month\",\"status\",\"total\",\"lines\",\"finalized_at\",\"finalized_by\",\"sent_at\",\"sent_by\",\"sent_to\"],[\"2026-11\",\"sent\",\"300\",\"1\",\"\",\"\",\"\",\"\",\"\"]],
 \"Payroll People\":[[\"email\",\"name\",\"kind\",\"rate\",\"monthly\",\"session_rate\",\"sessions\",\"recurring\",\"only_month\",\"pay_via\",\"note\"],[\"dup@example.com\",\"Dup\",\"faculty\",\"90\",\"\",\"\",\"\",\"\",\"\",\"manual\",\"\"],[\"real@example.com\",\"Real\",\"faculty\",\"100\",\"\",\"\",\"\",\"\",\"\",\"manual\",\"\"]],
 \"Payroll Settings\":[[\"key\",\"value\"],[\"admin_name\",\"Dup\"],[\"admin_email\",\"dup@example.com\"]]}}" > /dev/null
: > $LOG
P3=$(api $J '{"action":"preview","from":"dup@example.com","to":"real@example.com"}')
echo "payroll preview: $P3"
ok "finalized month noted" 'echo "$P3" | grep -q "1 in finalized months stay as they were"'
C3=$(api $J '{"action":"change","from":"dup@example.com","to":"real@example.com"}')
echo "payroll change: $C3"
ok "payroll change done" 'echo "$C3" | grep -q "\"ok\":true"'
ok "repeated line marked removed (row 2)" 'grep -q "'"'"'Payroll'"'"'!O2 \[\[\"yes\"\]\]" $LOG'
ok "own line moved with its key (row 4)" 'grep -q "'"'"'Payroll'"'"'!E4 \[\[\"real@example.com\"\]\]" $LOG && grep -q "f:E901:real@example.com" $LOG'
ok "finalized month untouched (row 5)" '! grep -q "'"'"'Payroll'"'"'![A-Z]5 " $LOG'
ok "duplicate usual rate cleared" 'grep -q "merged into real@example.com" $LOG'
ok "payroll admin follows" 'grep -q "'"'"'Payroll Settings'"'"'!B3 \[\[\"real@example.com\"\]\]" $LOG'
curl -s "$MOCK/__tabs?reset=1" > /dev/null

echo "---- $pass passed, $fail failed"; [ $fail = 0 ]
