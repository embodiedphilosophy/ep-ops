#!/usr/bin/env bash
# The launch playbooks on a Playbooks tab made before the seven (Dec 2026): the five old starters stay in the tab but leave the picker,
# the seven are added once, a playbook saved from a launch is kept. Mock only; needs a fresh run.sh and no Playbooks tab yet.
cd "$(dirname "$0")/../.."; source scripts/ops-test/env.sh
B=http://localhost:3100; ok=0; bad=0; LOG=scripts/ops-test/out/mock.log
ck() { node scripts/ops-test/cookie.mjs "$1"; }
G() { curl -s -H "Cookie: ep_ops=$(ck $1)" "$B/api/ops/email/launches$2"; }
P() { curl -s -H "Cookie: ep_ops=$(ck $1)" -H 'Content-Type: application/json' -X POST "$B/api/ops/email/launches" -d "$2"; }
t() { if [ "$2" = "$3" ]; then ok=$((ok+1)); echo "ok   $1"; else bad=$((bad+1)); echo "FAIL $1: got [$2] want [$3]"; fi; }
q() { python3 -c "import sys,json; d=json.load(sys.stdin); print($1)"; }
J=floss@example.com
# the old tab, as the live sheet has it: the five first starters and one saved from a launch
S='[{\"type\":\"email\",\"step\":\"Promo #1\",\"anchor\":\"event\",\"days\":-7}]'
A='[[\"event\",\"The event\"]]'
curl -s -X POST "$M/v4/spreadsheets/$CALENDAR_SHEET_ID:batchUpdate" -H 'Content-Type: application/json' -d '{"requests":[{"addSheet":{"properties":{"title":"Playbooks"}}}]}' >/dev/null
curl -s -X POST "$M/v4/spreadsheets/$CALENDAR_SHEET_ID/values:batchUpdate" -H 'Content-Type: application/json' -d "{\"data\":[{\"range\":\"'Playbooks'!A1:E7\",\"values\":[[\"id\",\"name\",\"about\",\"anchors_json\",\"steps_json\"],
 [\"PB-event\",\"Event promo\",\"\",\"$A\",\"$S\"],[\"PB-enrol\",\"Enrollment\",\"\",\"$A\",\"$S\"],[\"PB-countdown\",\"Countdown to a day\",\"\",\"$A\",\"$S\"],
 [\"PB-festival\",\"Festival or season\",\"\",\"$A\",\"$S\"],[\"PB-offer\",\"Offer week\",\"\",\"$A\",\"$S\"],[\"PB-mine\",\"Enrollment, my way\",\"Saved from a launch\",\"$A\",\"$S\"]]}]}" >/dev/null
r=$(G $J)
t "the picker offers the seven, then the saved one" "$(echo "$r" | q "[p['id'] for p in d['playbooks']]")" "['PB-chitheads', 'PB-lecture', 'PB-special', 'PB-course', 'PB-workshop', 'PB-wisdom', 'PB-ss-term', 'PB-mine']"
r2=$(G $J)
t "the seven were added to the tab once" "$(grep -c "starting playbooks" $LOG) $(echo "$r2" | q "len(d['playbooks'])")" "1 8"
t "a retired playbook still previews (older launches keep their link)" "$(P $J '{"action":"preview","playbook_id":"PB-festival","dates":{"event":"2027-03-22"}}' | q "d['steps'][0]['date']")" "2027-03-15"
echo "$ok passed, $bad failed"; [ $bad = 0 ]
