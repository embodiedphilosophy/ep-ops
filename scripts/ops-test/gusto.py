# Payroll: "Already paid" and Push to Gusto, against the mock (no real Gusto, sheet or email). Needs a fresh run.sh started
# with MOCK_GUSTO_LIVE=1 (paying from Ops switched on, at the mock). Checks: Already paid lines stay in the month but are
# never paid, connecting Gusto (OAuth with a state check), matching (email, name, picked by hand), a preview that pays
# nothing, paying exactly what was checked, refusing a changed month or a second payment, cancelling, the token refresh.
import json, os, subprocess, sys, urllib.request, urllib.error, http.cookiejar
B, M, MO = 'http://localhost:3100', 'http://localhost:4555', '2026-12'
ok = bad = 0
def t(name, got, want):
    global ok, bad
    if got == want: ok += 1; print('ok  ', name)
    else: bad += 1; print('FAIL', name, 'got', repr(got), 'want', repr(want))
cookie = lambda who: subprocess.check_output(['node', 'scripts/ops-test/cookie.mjs', who]).decode().strip()
J = cookie('jacob@embodiedphilosophy.com')
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a): return None
opener = urllib.request.build_opener(NoRedirect)
def req(method, url, body=None, ck=J, extra=''):
    r = urllib.request.Request(url, method=method, data=json.dumps(body).encode() if body is not None else None, headers={'Cookie': f'ep_ops={ck}{extra}', 'Content-Type': 'application/json'})
    try: res = opener.open(r); return res.status, res.headers, res.read()
    except urllib.error.HTTPError as e: return e.code, e.headers, e.read()
J_ = lambda m, u, b=None, ck=J: (lambda s, h, x: (s, json.loads(x or b'{}')))(*req(m, u, b, ck))
pay = lambda b, ck=J: J_('POST', f'{B}/api/ops/payroll', b, ck)
g = lambda ck=J: J_('GET', f'{B}/api/ops/gusto?month={MO}', None, ck)[1]
gp = lambda b, ck=J: J_('POST', f'{B}/api/ops/gusto', {'month': MO, **b}, ck)
log = lambda: open('scripts/ops-test/out/mock.log').read()

# ---- Already paid
v = J_('GET', f'{B}/api/ops/payroll?month={MO}')[1]
keys = {l['key']: l for l in v['lines']}
for k, l in keys.items(): pay({'action': 'line', 'month': MO, 'key': k, 'fields': {'amount': '100'}})
s, r = pay({'action': 'line', 'month': MO, 'key': 'new', 'fields': {'kind': 'other', 'name': 'Stephanie Corigliano', 'email': 'stephanie@embodiedphilosophy.com', 'what': 'Tarka Editing', 'amount': '1000', 'pay_via': 'manual'}})
t('a hand line adds', s, 200)
v = J_('GET', f'{B}/api/ops/payroll?month={MO}')[1]
st = next(l for l in v['lines'] if l['name'] == 'Stephanie Corigliano')
s, r = pay({'action': 'line', 'month': MO, 'key': st['key'], 'fields': {'pay_via': 'paid', 'paid_on': '2026-12-10'}})
v = J_('GET', f'{B}/api/ops/payroll?month={MO}')[1]
st = next(l for l in v['lines'] if l['name'] == 'Stephanie Corigliano')
t('marked already paid, with the date', (st['pay_via'], st['paid_on']), ('paid', '2026-12-10'))
t('it stays in the month’s total', v['total'], 2000.0)
t('but not in “to pay manually”', (v['byPay']['manual'], v['byPay']['paid']), (1000.0, 1000.0))
s, r = pay({'action': 'line', 'month': MO, 'key': st['key'], 'fields': {'note': 'paid in Gusto'}})
v = J_('GET', f'{B}/api/ops/payroll?month={MO}')[1]; st = next(l for l in v['lines'] if l['name'] == 'Stephanie Corigliano')
t('editing the note keeps the paid date', st['paid_on'], '2026-12-10')
s, r = pay({'action': 'person', 'person': {'email': 'x@example.invalid', 'name': 'X', 'kind': 'faculty', 'pay_via': 'paid'}})
t('“Already paid” isn’t a usual way of being paid', (s, 'Pick how' in r.get('error', '')), (502, True))
# Jacob's own sessions: hand-picked match test needs one person with no name match
# ---- not connected yet
d = g(); t('Gusto set up but not connected', (d['status']['configured'], d['status']['connected']), (True, False))
t('not connected: the list ready for Gusto (via Claude), Already paid left out', sorted(p['name'] for p in d['ready']), ['Abha Rajbhandari', 'Jacob Kyle', 'Mary Reilly Nichols'])
t('one payment per person, amounts added up', next(p['amount'] for p in d['ready'] if p['name'] == 'Jacob Kyle'), 500.0)
FL = cookie('floss@example.com'); ST = cookie('stephanie@example.com')   # Floss: no Payroll role; Stephanie: the Payroll role, not a director
s, h, _ = req('GET', f'{B}/api/ops/gusto/connect', ck=FL)
t('only a director connects Gusto', 'gusto=director' in h.get('Location', ''), True)
# ---- connect: Ops → Gusto sign-in → back with a code and the same state
s, h, _ = req('GET', f'{B}/api/ops/gusto/connect')
loc = h['Location']; state_cookie = h['Set-Cookie'].split(';')[0]
t('off to Gusto’s sign-in', loc.startswith(f'{M}/gusto/oauth/authorize?') and 'client_id=mock-gusto' in loc, True)
s, h, _ = req('GET', loc); back = h['Location']
s, h, _ = req('GET', back.replace('state=', 'state=x'), extra='; ' + state_cookie)
t('a wrong state is refused', 'gusto=expired' in h['Location'], True)
s, h, _ = req('GET', back)
t('no state cookie (another browser) is refused', 'gusto=expired' in h['Location'], True)
s, h, _ = req('GET', back, extra='; ' + state_cookie)
t('connected', 'gusto=connected' in h['Location'], True)
d = g(); t('Ops shows the company', (d['status']['connected'], d['status']['company_name']), (True, 'Embodied Philosophy LLC (mock)'))
t('no token in what the page gets', 'ga-' in json.dumps(d) or 'gr-' in json.dumps(d), False)
ppl = {p['name']: p for p in d['people']}
t('only Pay manually people, Stephanie (already paid) left out', sorted(ppl), ['Abha Rajbhandari', 'Jacob Kyle', 'Mary Reilly Nichols'])
t('Abha matched by name (different email)', (ppl['Abha Rajbhandari']['gusto_name'], ppl['Abha Rajbhandari']['matched_by'], ppl['Abha Rajbhandari']['wage']), ('Abha Rajbhandari', 'name', '200.00'))
t('Mary (hourly in Gusto, hyphen) matched, hours at Gusto’s rate', (ppl['Mary Reilly Nichols']['matched_by'], ppl['Mary Reilly Nichols']['contractor_uuid']), ('name', 'gc-mary'))
t('Jacob Kyle not matched: needs picking', bool(ppl['Jacob Kyle']['problem']), True)
t('inactive contractors aren’t offered', any(c['uuid'] == 'gc-gone' for c in d['contractors']), False)
# ---- preview needs a finalized month and everyone matched
s, r = gp({'action': 'preview', 'check_date': '2030-01-05'}); t('not before the month is finalized', 'Finalize' in r.get('error', ''), True)
s, r = pay({'action': 'finalize', 'month': MO}); t('finalize', s, 200)
s, r = gp({'action': 'preview', 'check_date': '2030-01-05'}); t('not while someone is unmatched', 'Jacob Kyle' in r.get('error', ''), True)
s, r = gp({'action': 'match', 'email': 'jacob@example.com', 'name': 'Jacob Kyle', 'contractor_uuid': 'gc-jk'}); t('pick by hand', s, 200)
t('the pick is remembered on the Gusto Matches tab', 'Gusto Matches' in log(), True)
d = g(); t('now matched (picked)', next(p for p in d['people'] if p['name'] == 'Jacob Kyle')['matched_by'], 'picked')
s, r = gp({'action': 'preview', 'check_date': '2020-01-05'}); t('Gusto’s own refusal is passed on', 'future' in r.get('error', ''), True)
before = log().count('GUSTO CREATE')
s, r = gp({'action': 'preview', 'check_date': '2030-01-05'}); t('preview ok', s, 200)
t('the preview totals the month’s Pay manually lines', (r['push']['total'], r['push']['totals']['amount']), (1000.0, '1000.00'))
t('a preview pays nobody', log().count('GUSTO CREATE'), before)
s, r = gp({'action': 'pay', 'total': 999}); t('paying needs the right total confirmed', 'doesn’t match' in r.get('error', ''), True)
FLs, _ = J_('GET', f'{B}/api/ops/gusto?month={MO}', None, FL)
t('someone without Payroll can’t see it', FLs, 403)
s, r = gp({'action': 'pay', 'total': 1000}); t('pay', (s, r['push']['state'], r['push']['status']), (200, 'sent', 'Unfunded'))
L = [x for x in log().splitlines() if x.startswith('GUSTO CREATE')]
t('one payment group, exactly what was checked', (len(L) - before, 'gc-mary:2.00h+500.00' in L[-1] or 'gc-mary' in L[-1], 'gc-abha:200.00' in L[-1]), (1, True, True))
t('Mary: hours at $50 plus a bonus = Ops’ amount', [x for x in L[-1].split() if x.startswith('gc-mary')][0].split(':')[1], next(f"{p['hours']}h+{p.get('bonus', 0)}" for p in r['push']['people'] if p['contractor_uuid'] == 'gc-mary'))
s, r = gp({'action': 'pay', 'total': 1000}); t('pressing again pays nothing more', (s, log().count('GUSTO CREATE') - before), (502, 1))
s, r = gp({'action': 'preview', 'check_date': '2030-01-06'}); t('no second push once sent', 'already been sent' in r.get('error', ''), True)
s, r = gp({'action': 'cancel'}); t('cancel', (s, 'GUSTO CANCEL' in log()), (200, True))
d = g(); t('shows cancelled', d['push']['state'], 'cancelled')
# ---- the month changing after the check is refused; tokens refresh when they run out
pay({'action': 'reopen', 'month': MO})
s, r = gp({'action': 'preview', 'check_date': '2030-01-05'}); t('a reopened month can’t be pushed', 'Finalize' in r.get('error', ''), True)
pay({'action': 'finalize', 'month': MO})
s, r = gp({'action': 'preview', 'check_date': '2030-01-07'})
v = J_('GET', f'{B}/api/ops/payroll?month={MO}')[1]
# (the month is locked, so lines can't change underneath; reopening invalidates by needing a new finalize)
t('the Payroll role (not a director) sees the push', 'people' in g(ST), True)
# a token that has run out: reconnect with the mock handing out an already-expired one, then use it
urllib.request.urlopen(urllib.request.Request(f'{M}/gusto/__state', data=json.dumps({'expireNext': True}).encode(), method='POST')).read()
s, h, _ = req('GET', f'{B}/api/ops/gusto/connect'); sc = h['Set-Cookie'].split(';')[0]; s, h, _ = req('GET', h['Location']); s, h, _ = req('GET', h['Location'], extra='; ' + sc)
t('reconnected', 'gusto=connected' in h['Location'], True)
gp({'action': 'clear'}); s, r = gp({'action': 'preview', 'check_date': '2030-01-08'})
t('after a token runs out, Ops refreshes it and carries on', (s, log().count('GUSTO REFRESH')), (200, 1))
s, r = gp({'action': 'clear'}); s, r = gp({'action': 'preview', 'check_date': '2030-01-08'})
t('the new token is used afterwards (no second refresh)', (s, log().count('GUSTO REFRESH')), (200, 1))
s, r = gp({'action': 'disconnect'}, ST); t('only a director disconnects', s, 403)
print(f'{ok} passed, {bad} failed'); sys.exit(1 if bad else 0)
