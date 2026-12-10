#!/usr/bin/env bash
# Payroll: the payroll admin edited on the Payroll page, and the Team tab (Settings › Team and roles) following it.
# Needs a fresh run.sh. Mock only.
cd "$(dirname "$0")/../.."; source scripts/ops-test/env.sh
B=http://localhost:3100; ok=0; bad=0; MO=2026-12
ck() { node scripts/ops-test/cookie.mjs "$1"; }
J=$(ck jacob@embodiedphilosophy.com); ST=$(ck stephanie@example.com)
P() { curl -s -H "Cookie: ep_ops=${2:-$J}" -H 'Content-Type: application/json' -X POST "$B/api/ops/payroll" -d "$1"; }
G() { curl -s -H "Cookie: ep_ops=${1:-$J}" "$B/api/ops/payroll?month=$MO"; }
t() { if [ "$2" = "$3" ]; then ok=$((ok+1)); echo "ok   $1"; else bad=$((bad+1)); echo "FAIL $1: got [$2] want [$3]"; fi; }
q() { python3 -c "import sys,json; d=json.load(sys.stdin); print($1)"; }

r=$(P '{"action":"settings","admin_name":"Irene Barber","admin_email":"irenebarber@gmail.com"}')
t "saved with a different email than her team one" "$(echo "$r" | q "d['settings']['admin_email']")" "irenebarber@gmail.com"
t "matched to Irene on the team by name" "$(echo "$r" | q "d['settings']['member']['email']")" "irene@example.com"
t "Irene now has the Payroll Admin role" "$(G | q "d['settings']['member']['roles']")" "General Manager, Payroll Admin"
t "the staff list is offered to pick from" "$(G | q "any(s['email']=='floss@example.com' for s in d['staff'])")" "True"
r=$(P '{"action":"settings","admin_name":"Floss","admin_email":"floss@example.com","access":true}')
t "matched by email" "$(echo "$r" | q "d['settings']['member']['name']")" "Floss Harry"
m=$(G)
t "Floss gets Payroll Admin and Payroll" "$(echo "$m" | q "d['settings']['member']['roles']")" "Project Manager, Course Host, Payroll Admin, Payroll"
t "Floss can now see payroll" "$(echo "$m" | q "[a['payroll'] for a in d['access'] if a['email']=='floss@example.com'][0]")" "True"
t "Irene lost Payroll Admin (only one at a time)" "$(grep 'Change Log.*"Irene Barber","roles"' scripts/ops-test/out/mock.log | tail -1 | grep -o '"General Manager"]]')" '"General Manager"]]'
r=$(P '{"action":"settings","admin_name":"Bookkeeper","admin_email":"books@example.invalid"}')
t "someone not on the team: saved, nobody marked" "$(echo "$r" | q "(d['settings']['admin_email'], d['settings']['member'])")" "('books@example.invalid', None)"
t "Floss keeps the Payroll role (access isn't taken away)" "$(G | q "[a['payroll'] for a in d['access'] if a['email']=='floss@example.com'][0]")" "True"
t "a name with no email is refused" "$(P '{"action":"settings","admin_name":"X","admin_email":""}' | q "'email' in d['error']")" "True"
t "the Payroll role (not a director) can't change it" "$(P '{"action":"settings","admin_name":"Y","admin_email":"y@example.invalid"}' "$ST" | q "d['error']")" "Only a director changes this"
t "and doesn't get the staff list" "$(G "$ST" | q "d['staff']")" "None"
t "every Team change is in the Change Log" "$(grep -c 'Payroll Admin' scripts/ops-test/out/mock.log | awk '{print ($1>0)?"yes":"no"}')" "yes"
echo "$ok passed, $bad failed"; [ $bad -eq 0 ]
