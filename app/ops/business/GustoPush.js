'use client';
import { useCallback, useEffect, useState } from 'react';

// Payroll › Push to Gusto (lib/ops/gusto.js): the finalized month's "Pay manually" lines, one payment per person,
// matched to their Gusto contractor. Push = Gusto checks the payments (nothing paid). Pay in Gusto = Gusto pays them
// on the pay date (only when switched on). A payment Gusto hasn't taken the money for yet can be cancelled here.
const API = '/api/ops/gusto';
const usd = n => n == null || n === '' ? '' : `$${Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = d => d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) : '';
const when = iso => iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
// Two working days from today, a sensible first pay date (Gusto says if it's too early)
const firstPayDay = () => { const d = new Date(); let n = 0; while (n < 2) { d.setDate(d.getDate() + 1); if (d.getDay() % 6) n++; } return d.toLocaleDateString('en-CA'); };
const RESULT = { connected: 'Gusto is connected.', declined: 'Gusto wasn’t connected: the sign-in was cancelled.', expired: 'That Gusto sign-in took too long or came from another browser. Try Connect Gusto again.', failed: 'Gusto didn’t accept the sign-in. Try Connect Gusto again.', keys: 'Gusto can’t be connected yet: the dashboard needs EP’s Gusto app keys first.', director: 'Only a director can connect Gusto.' };
const post = async body => {
  const res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  const j = await res?.json().catch(() => ({})) || {};
  if (!res?.ok) throw new Error(j.error || 'That didn’t go through'); return j;
};

export default function GustoPush({ month, locked, director, total }) {
  const [g, setG] = useState(null); const [err, setErr] = useState(''); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState('');
  const [date, setDate] = useState(firstPayDay());
  const load = useCallback(async () => {
    const res = await fetch(`${API}?month=${month}`).catch(() => null), j = await res?.json().catch(() => ({})) || {};
    if (!res?.ok) { setErr(j.error || 'Couldn’t reach Gusto'); setG({ status: {} }); return; }
    setG(j); if (j.error) setErr(j.error);
  }, [month]);
  useEffect(() => { setG(null); setErr(''); setMsg(''); load(); }, [load, locked, total]);
  useEffect(() => { const r = new URL(window.location.href).searchParams.get('gusto'); if (RESULT[r]) setMsg(RESULT[r]); }, []);
  const act = async (action, extra = {}, confirmText) => {
    if (confirmText && !confirm(confirmText)) return;
    setBusy(action); setErr(''); setMsg('');
    try { const j = await post({ action, month, ...extra }); if (j.message) setMsg(j.message); await load(); } catch (e) { setErr(e.message); }
    setBusy('');
  };

  if (!g) return <section className="pr-sec pr-gusto" id="gusto"><h2>Gusto</h2><p className="ops-empty">Checking Gusto…</p></section>;
  const st = g.status || {}, push = g.push, people = g.people || [];
  if (!st.connected || st.env === 'demo') return <HandOff g={g} month={month} locked={locked} err={err} msg={msg} director={director} act={act} />;
  const sum = people.reduce((s, p) => s + p.amount, 0);
  const stuck = people.filter(p => p.problem);
  return (
    <section className="pr-sec pr-gusto" id="gusto" aria-label="Push to Gusto">
      <h2>Gusto {st.connected && <span>{st.company_name || 'connected'}</span>}</h2>
      {err && <p className="hint err" role="alert">{err}</p>}
      {msg && <p className="hint" role="status">{msg}</p>}
      {!st.configured ? <p className="sub">Gusto isn’t set up on the dashboard yet. {director ? 'It needs EP’s Gusto app (from dev.gusto.com) and its keys added to the dashboard; then Connect Gusto appears here.' : 'Ask Jacob to set it up.'}</p>
      : !st.connected ? <p className="sub">{director ? <><a className="chip primary" href="/api/ops/gusto/connect">Connect Gusto</a> Sign in as an admin of Embodied Philosophy in Gusto, once. Ops can then fill in the month’s contractor payments.</> : 'Gusto isn’t connected yet. Ask Jacob to connect it.'}</p>
      : <>
        <p className="sub">Everyone set to <b>Pay manually</b>, one payment each. Gusto-automatic pay runs in Gusto’s own payroll, and lines marked <b>Already paid</b> are left out.</p>
        {!people.length ? <p className="ops-empty">Nobody in {month} is set to Pay manually.</p> : <div className="pr-table">
          {people.map(p => <GustoPerson key={p.key} p={p} pushed={push?.state === 'previewed' ? push.people.find(q => q.key === p.key) : null} contractors={g.contractors} reload={load} setErr={setErr} canPick={push?.state !== 'sent'} />)}
          <div className="pr-row gusto-total"><span><b>Total</b></span><b className="mono">{usd(sum)}</b></div>
        </div>}
        {push?.state === 'sent' ? <div className="pr-gusto-sent">
          <p><b>{push.status === 'Funded' ? 'Paid by Gusto' : 'Sent to Gusto'}</b>: {push.people.length} payment{push.people.length === 1 ? '' : 's'}, {usd(push.total)}, paid on <b>{day(push.check_date)}</b>{push.debit_date ? <> (Gusto takes the money on {day(push.debit_date)})</> : ''}. Sent {when(push.sent_at)} by {push.sent_by}.</p>
          {push.status !== 'Funded' && push.may_cancel !== false && <button className="chip" disabled={!!busy} onClick={() => act('cancel', {}, `Cancel this month’s payments in Gusto (${usd(push.total)})? Nobody will be paid from them.`)}>{busy === 'cancel' ? 'Cancelling…' : 'Cancel these payments'}</button>}
        </div>
        : !locked ? <p className="hint">Finalize the month’s accounting first: Gusto gets the final numbers.</p>
        : <div className="pr-gusto-go">
          {push?.state === 'previewed' && <p>Gusto checked these {when(push.previewed_at)}: <b>{usd(push.totals?.amount || push.total)}</b>, paid on <b>{day(push.check_date)}</b>{push.debit_date ? <>, taken from EP’s account on {day(push.debit_date)}</> : ''}. <b>Nothing has been paid yet.</b>{push.blockers?.length ? <> Gusto flagged: {push.blockers.join(', ')}.</> : ''}</p>}
          <label><span className="cap">Pay date</span><input type="date" value={push?.state === 'previewed' ? push.check_date : date} disabled={push?.state === 'previewed'} onChange={e => setDate(e.target.value)} /></label>
          {push?.state !== 'previewed'
            ? <button className="chip primary" disabled={!!busy || !people.length || stuck.length > 0} onClick={() => act('preview', { check_date: date })}>{busy === 'preview' ? 'Asking Gusto…' : 'Push to Gusto'}</button>
            : <>
              {st.live
                ? <button className="chip primary" disabled={!!busy} onClick={() => act('pay', { total: push.total }, `Pay ${push.people.length} ${push.people.length === 1 ? 'person' : 'people'} ${usd(push.total)} through Gusto on ${day(push.check_date)}?\n\nThis is the real payment. You can cancel it here until Gusto takes the money.`)}>{busy === 'pay' ? 'Sending…' : `Pay ${usd(push.total)} in Gusto`}</button>
                : <span className="sub">Everything is checked and ready. Paying straight from Ops isn’t switched on, so pay these in Gusto (Pay › Pay contractors) using the amounts above.</span>}
              <button className="chip" disabled={!!busy} onClick={() => act('clear')}>Change the pay date</button>
            </>}
          {stuck.length > 0 && <span className="sub">Match everyone to their Gusto contractor first.</span>}
        </div>}
        {director && <p className="sub pr-gusto-acct">Connected by {st.connected_by} {when(st.connected_at)}{st.env === 'demo' ? ' (Gusto’s demo, not real money)' : ''}. <button className="pr-link" onClick={() => act('disconnect', {}, 'Disconnect Gusto from Ops?')}>Disconnect</button></p>}
      </>}
    </section>
  );
}

function GustoPerson({ p, pushed, contractors, reload, setErr, canPick }) {
  const [pick, setPick] = useState(false); const [uuid, setUuid] = useState(p.contractor_uuid); const [busy, setBusy] = useState(false);
  const save = async () => { setBusy(true); setErr(''); try { await post({ action: 'match', email: p.email, name: p.name, contractor_uuid: uuid }); setPick(false); await reload(); } catch (e) { setErr(e.message); } setBusy(false); };
  return (
    <div className={`pr-row gusto${p.problem ? ' missing' : ''}`}>
      <span><b>{p.name}</b> <span className="sub">{p.email || 'no email'}</span><br />
        {p.contractor_uuid ? <span className="sub">Gusto: <b>{p.gusto_name}</b>{p.matched_by === 'name' ? ' (same name, different email: check it’s them)' : p.matched_by === 'picked' ? ' (picked by hand)' : ''}{p.how ? ` · ${p.how}` : ''}</span> : null}
        {p.problem && <span className="sub pr-note">{p.problem}</span>}
        {canPick && !pick && <button className="pr-link" onClick={() => setPick(true)}>{p.contractor_uuid ? 'Change' : 'Pick in Gusto'}</button>}
        {pick && <span className="pr-more">
          <label><span className="cap">Their Gusto contractor</span><select value={uuid} onChange={e => setUuid(e.target.value)}><option value="">Choose…</option>{contractors.map(c => <option key={c.uuid} value={c.uuid}>{c.name}{c.email ? ` (${c.email})` : ''}</option>)}</select></label>
          <span className="pr-acts"><button className="chip primary" disabled={busy || !uuid} onClick={save}>{busy ? '…' : 'Save'}</button><button className="chip" onClick={() => setPick(false)}>Cancel</button></span>
        </span>}
      </span>
      <b className="mono">{usd(pushed?.amount ?? p.amount)}</b>
    </div>
  );
}

// How the month reaches Gusto today: Gusto doesn't open its API to a single company yet, so Claude (which is connected to
// EP's Gusto account) fills in Gusto's contractor payment draft from this list, and the payroll admin checks it and pays
// in Gusto. The list is exactly what Push to Gusto would send: Pay manually lines, one payment per person.
function HandOff({ g, month, locked, err, msg, director, act }) {
  const ready = g.ready || [], total = ready.reduce((s, p) => s + p.amount, 0);
  const st = g.status || {};
  const label = new Date(`${month}-15T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return (
    <section className="pr-sec pr-gusto" id="gusto" aria-label="Ready for Gusto">
      <h2>Ready for Gusto</h2>
      {err && <p className="hint err" role="alert">{err}</p>}
      {msg && <p className="hint" role="status">{msg}</p>}
      <p className="sub">What goes into Gusto’s contractor payments: everyone set to <b>Pay manually</b>, one payment each. Gusto-automatic pay runs in Gusto’s own payroll, and lines marked <b>Already paid</b> are left out.</p>
      {!ready.length ? <p className="ops-empty">Nobody in {label} is set to Pay manually.</p> : <div className="pr-table">
        {ready.map(p => <div key={p.key} className="pr-row gusto"><span><b>{p.name}</b> <span className="sub">{p.email || 'no email'}</span><br /><span className="sub">{p.lines.length} line{p.lines.length === 1 ? '' : 's'}: {[...new Set(p.lines.map(l => l.what).filter(Boolean))].join('; ')}</span></span><b className="mono">{usd(p.amount)}</b></div>)}
        <div className="pr-row gusto-total"><span><b>Total</b></span><b className="mono">{usd(total)}</b></div>
      </div>}
      <p className="sub pr-gusto-how">{locked
        ? <>To send it, ask Claude: <b>“Push {label} to Gusto.”</b> Claude fills in Gusto’s contractor payment draft with these people and amounts. The payroll admin then opens Gusto, checks the draft and presses pay. Nothing is paid until they do.</>
        : <>Finalize the month’s accounting first. Then ask Claude: <b>“Push {label} to Gusto”</b>, and Claude fills in Gusto’s contractor payment draft for the payroll admin to check and pay.</>}</p>
      {director && st.connected && <p className="sub pr-gusto-acct">Ops is connected to Gusto’s demo ({st.company_name}) for testing only. <button className="pr-link" onClick={() => act('disconnect', {}, 'Disconnect the Gusto demo from Ops?')}>Disconnect</button></p>}
    </section>
  );
}
