#!/usr/bin/env bash
# The newsletter's Sanskrit verse typed straight into the form (needs a fresh run.sh). Mock Kit only.
cd "$(dirname "$0")/../.."; source scripts/ops-test/env.sh
B=http://localhost:3100; ok=0; bad=0; LOG=scripts/ops-test/out/mock.log
ck() { node scripts/ops-test/cookie.mjs "$1"; }
NP() { curl -s -H "Cookie: ep_ops=$(ck floss@example.com)" -H 'Content-Type: application/json' -X POST "$B/api/ops/email/newsletter" -d "$1"; }
GT() { curl -s -H "Cookie: ep_ops=$(ck floss@example.com)" "$B/api/ops/email/newsletter?date=$SUN&fresh=1"; }
PV() { curl -s -H "Cookie: ep_ops=$(ck floss@example.com)" "$B/api/ops/email/newsletter?date=$SUN&preview=1"; }
t() { if [ "$2" = "$3" ]; then ok=$((ok+1)); echo "ok   $1"; else bad=$((bad+1)); echo "FAIL $1: got [$2] want [$3]"; fi; }
SUN=$(python3 -c "import datetime as D; d=D.date.today()+D.timedelta(days=36); print(d+D.timedelta(days=(6-d.weekday())%7))")
NP "{\"action\":\"create\",\"date\":\"$SUN\"}" >/dev/null
t "a blank verse is flagged" "$(GT | python3 -c "import sys,json; print('Sanskrit translation' in json.load(sys.stdin)['gaps'])")" "True"
r=$(NP "{\"action\":\"save\",\"date\":\"$SUN\",\"changes\":{\"sanskrit_devanagari\":\"स्वातन्त्र्यम्\",\"sanskrit_iast\":\"svātantryam ātmano rūpam\",\"sanskrit_translation\":\"Freedom is the nature of the Self.\",\"sanskrit_source\":\"Test source 1.1\"}}")
t "a typed verse saves" "$(echo "$r" | python3 -c "import sys,json; print(json.load(sys.stdin)['ok'])")" "True"
g=$(GT)
t "the transliteration keeps its diacritics" "$(echo "$g" | python3 -c "import sys,json; print(json.load(sys.stdin)['issue']['values']['sanskrit_iast'])")" "svātantryam ātmano rūpam"
t "the verse is no longer flagged" "$(echo "$g" | python3 -c "import sys,json; g=json.load(sys.stdin)['gaps']; print(any('Sanskrit' in x for x in g))")" "False"
h=$(PV)
t "the preview shows the transliteration" "$(echo "$h" | grep -c 'svātantryam ātmano rūpam')" "1"
t "and the translation" "$(echo "$h" | grep -c 'Freedom is the nature of the Self.')" "1"
t "the change is logged" "$(grep 'APPENDED Change Log' $LOG | grep -c '"Sanskrit Devanagari","","स्वातन्त्र्यम्"')" "1"
NP "{\"action\":\"save\",\"date\":\"$SUN\",\"changes\":{\"clear_verse\":true}}" >/dev/null
t "Remove the verse clears it" "$(GT | python3 -c "import sys,json; print(repr(json.load(sys.stdin)['issue']['values']['sanskrit_iast']))")" "''"
t "nothing scheduled or sent" "$(grep -ciE 'KIT (SENT|SEND)|/send' $LOG)" "0"
echo "$ok passed, $bad failed"; [ $bad = 0 ]
