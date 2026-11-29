#!/usr/bin/env bash
# Payroll: editing lines works, and stays well inside Google's ~60 sheet reads a minute (a few quick edits used to
# run out, the read then failed and the page crashed). Needs run.sh. Mock only.
cd "$(dirname "$0")/../.."; source scripts/ops-test/env.sh
B=http://localhost:3100; ok=0; bad=0
ck() { node scripts/ops-test/cookie.mjs "$1"; }
J=jacob@embodiedphilosophy.com; MO=2026-11
G() { curl -s -H "Cookie: ep_ops=$(ck $J)" "$B/api/ops/payroll?month=$MO"; }
P() { curl -s -H "Cookie: ep_ops=$(ck $J)" -H 'Content-Type: application/json' -X POST "$B/api/ops/payroll" -d "$1"; }
t() { if [ "$2" = "$3" ]; then ok=$((ok+1)); echo "ok   $1"; else bad=$((bad+1)); echo "FAIL $1: got [$2] want [$3]"; fi; }
q() { python3 -c "import sys,json; d=json.load(sys.stdin); print($1)"; }
reads() { curl -s "$M/__reads?reset=1" | q "d['total']"; }

m=$(G); t "the month loads" "$(echo "$m" | q "d['month']")" "$MO"
t "it has people as a list" "$(echo "$m" | q "type(d['people']).__name__")" "list"
KEYS=$(echo "$m" | q "' '.join(l['key'] for l in d['lines'] if l['kind']=='faculty')")
t "there are faculty lines to edit" "$([ -n "$KEYS" ] && echo yes)" "yes"
reads >/dev/null

# Five quick edits, each followed by the page reloading, as when typing hours into several lines
i=0; for K in $KEYS; do i=$((i+1)); [ $i -gt 5 ] && break
  r=$(P "{\"action\":\"line\",\"month\":\"$MO\",\"key\":\"$K\",\"fields\":{\"hours\":\"$i\",\"rate\":\"100\"}}")
  [ "$(echo "$r" | q "d.get('ok')")" = "True" ] || echo "  edit $K: $r"
  m=$(G)
done
N=$(reads)
echo "     (five edits and reloads: $N sheet reads)"
t "five edits and reloads stay well under 60 reads" "$([ "$N" -le 45 ] && echo yes)" "yes"
reads >/dev/null
G >/dev/null; G >/dev/null
# (the mock has no Payroll Months/People/Settings or Faculty Invitations tab: a missing tab isn't cached, so only those are read again)
t "looking again doesn't read the lines, schedule or team again" "$(curl -s "$M/__reads?reset=1" | q "[r for r in d['reads'] if not any(x in r for x in ['Payroll Months','Payroll People','Payroll Settings','Faculty Invitations'])]")" "[]"
FIRST=$(echo $KEYS | cut -d' ' -f1)
t "the edit shows straight away" "$(echo "$m" | q "[l['amount_due'] for l in d['lines'] if l['key']=='$FIRST'][0]")" "100"
t "and is saved, not just worked out" "$(echo "$m" | q "[l.get('unsaved', False) for l in d['lines'] if l['key']=='$FIRST'][0]")" "False"
t "editing it again updates it" "$(P "{\"action\":\"line\",\"month\":\"$MO\",\"key\":\"$FIRST\",\"fields\":{\"hours\":\"2\"}}" | q "d['ok']"; G | q "[l['amount_due'] for l in d['lines'] if l['key']=='$FIRST'][0]")" "True
200"
echo "$ok passed, $bad failed"; [ $bad -eq 0 ]
