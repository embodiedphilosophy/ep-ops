#!/usr/bin/env bash
# Media — replay problems (no replay in Circle 24h after the session), the Make report-back endpoint, "Save link", the old Content → Media link (needs a fresh run.sh). Mock only.
cd "$(dirname "$0")/../.."; source scripts/ops-test/env.sh
B=http://localhost:3100; ok=0; bad=0; LOG=scripts/ops-test/out/mock.log
ck() { node scripts/ops-test/cookie.mjs "$1"; }
G() { curl -s -H "Cookie: ep_ops=$(ck $1)" "$B/api/ops/email/media"; }
P() { curl -s -H "Cookie: ep_ops=$(ck $1)" -H 'Content-Type: application/json' -X POST "$B/api/ops/email/media" -d "$2"; }
t() { if [ "$2" = "$3" ]; then ok=$((ok+1)); echo "ok   $1"; else bad=$((bad+1)); echo "FAIL $1: got [$2] want [$3]"; fi; }
q() { python3 -c "import sys,json; d=json.load(sys.stdin); print($1)"; }
F=floss@example.com
m=$(G $F)
N=$(echo "$m" | q "len([r for r in d['replays'] if r['title']=='Meditation Mondays'])")
t "recent Meditation Mondays with no replay are problems" "$([ "$N" -ge 2 ] && echo yes)" "yes"
ID=$(echo "$m" | q "[r['id'] for r in d['replays'] if r['title']=='Meditation Mondays'][0]")
t "sessions before the watch began aren't listed" "$(echo "$m" | q "len([r for r in d['replays'] if r['date']<'2026-11-01'])")" "0"
t "each problem says which step it reached" "$(echo "$m" | q "all(r['why'] for r in d['replays'])")" "True"
t "Wisdom School, Sādhana School and courses are watched too" "$(echo "$m" | q "sorted({r['track'] for r in d['replays']} & {'WSML','WSQ','SS','EVENT'})")" "['EVENT', 'SS', 'WSML', 'WSQ']"
t "CHITHEADS isn't (it's a podcast)" "$(echo "$m" | q "'CHIT' in {r['track'] for r in d['replays']}")" "False"
t "the limit is 24 hours" "$(echo "$m" | q "d['limit']")" "24"
R() { curl -s -H "x-ops-key: $1" -H 'Content-Type: application/json' -X POST "$B/api/ops/replay-report" -d "$2"; }
ID2=$(echo "$m" | q "[r['id'] for r in d['replays'] if r['title']=='Meditation Mondays'][1]")
t "Make without the key is refused" "$(R wrong "{\"row_id\":\"$ID2\",\"stage\":\"vimeo\"}" | q "d['error']")" "unauthorized"
t "an unknown stage is refused" "$(R mock-replay-key "{\"row_id\":\"$ID2\",\"stage\":\"edited\"}" | q "'stage' in d['error']")" "True"
t "an unknown session is refused (404)" "$(R mock-replay-key '{"row_id":"E999","stage":"vimeo"}' | q "d['ok']")" "False"
t "Make reports it is on Vimeo" "$(R mock-replay-key "{\"row_id\":\"$ID2\",\"stage\":\"vimeo\"}" | q "d['ok']")" "True"
t "the problem now says it's on Vimeo" "$(G $F | q "[r['stage'] for r in d['replays'] if r['id']=='$ID2'][0]")" "vimeo"
t "a later 'recording' report doesn't move it backwards" "$(R mock-replay-key "{\"row_id\":\"$ID2\",\"stage\":\"recording\"}" | q "d.get('unchanged')"; G $F | q "[r['stage'] for r in d['replays'] if r['id']=='$ID2'][0]")" "True
vimeo"
t "Make reports it in Circle with its link" "$(R mock-replay-key "{\"row_id\":\"$ID2\",\"stage\":\"circle\",\"link\":\"https://ss.example.com/c/mm/lessons/1\"}" | q "d['ok']")" "True"
t "it leaves the problems and is posted" "$(G $F | q "('$ID2' in [r['id'] for r in d['replays']], '$ID2' in [p['id'] for p in d['posted']])")" "(False, True)"
m=$(G $F); N=$(echo "$m" | q "len([r for r in d['replays'] if r['title']=='Meditation Mondays'])")
t "nothing else is posted yet" "$(echo "$m" | q "len(d['posted'])")" "1"
t "viewer can't mark one posted" "$(P ichha@example.com "{\"action\":\"posted\",\"id\":\"$ID\",\"link\":\"https://community.example.com/c/replays/mm\"}" | q "'error' in d")" "True"
t "a link must be a web address" "$(P $F "{\"action\":\"posted\",\"id\":\"$ID\",\"link\":\"circle post\"}" | q "'https' in d['error']")" "True"
t "an unknown session is refused" "$(P $F '{"action":"posted","id":"E999","link":"https://community.example.com/c/x"}' | q "'error' in d")" "True"
FUT=$(curl -s -H "Cookie: ep_ops=$(ck $F)" "$B/api/ops/email/plan?what=meta" | q "[e['id'] for e in d['events'] if e['date']>'$(date -u +%F)'][0]")
t "a session that hasn't happened can't have a replay" "$(P $F "{\"action\":\"posted\",\"id\":\"$FUT\",\"link\":\"https://community.example.com/c/x\"}" | q "'hasn' in d['error']")" "True"
t "marking it posted saves the Circle link" "$(P $F "{\"action\":\"posted\",\"id\":\"$ID\",\"link\":\"https://community.example.com/c/replays/mm\"}" | q "d['ok']")" "True"
t "the link was written to Event Details as Replay Link" "$(grep -c "WROTE 'Event Details'.*community.example.com/c/replays/mm" $LOG | awk '{print ($1>0)?"yes":"no"}')" "yes"
m=$(G $F)
t "it left the waiting list" "$(echo "$m" | q "len([r for r in d['replays'] if r['title']=='Meditation Mondays'])")" "$((N-1))"
t "and is in the posted list with its link" "$(echo "$m" | q "[p['link'] for p in d['posted'] if p['id']=='$ID']")" "['https://community.example.com/c/replays/mm']"
t "the link can be changed" "$(P $F "{\"action\":\"posted\",\"id\":\"$ID\",\"link\":\"https://community.example.com/c/replays/mm-2\"}" | q "d['ok']"; G $F | q "[p['link'] for p in d['posted'] if p['id']=='$ID'][0]")" "True
https://community.example.com/c/replays/mm-2"
t "nothing was blocked" "$(grep -c 'BLOCKED' $LOG)" "0"
echo "$ok passed, $bad failed"; [ $bad = 0 ]
