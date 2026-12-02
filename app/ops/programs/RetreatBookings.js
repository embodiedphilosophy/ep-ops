'use client';
import { useEffect, useState } from 'react';

// Programs › Retreats (client side). Talks to /api/ops/retreat.
const STATUS_DOT = { 'held': 'amber', 'deposit paid': 'green', 'on payment plan': 'green', 'paid in full': 'green', 'cancelled': '' };
const usd = n => `$${Number(String(n || 0).replace(/[^0-9.]/g, '') || 0).toLocaleString('en-US')}`;
const day = d => { const t = Date.parse(String(d).length === 10 ? `${d}T12:00:00` : d); return Number.isFinite(t) ? new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' }) : ''; };
const titleOf = slug => String(slug || '').split('-').map((w, i) => i && ['of', 'the', 'and', 'in'].includes(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
const statusWord = b => b.lapsed ? 'hold lapsed' : b.status;
const FILTERS = [['active', 'Booked'], ['balance', 'Balance due'], ['held', 'Holds'], ['all', 'All']];

export default function RetreatBookings() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('active');

  const load = () => fetch('/api/ops/retreat', { cache: 'no-store' }).then(r => r.json()).then(j => { if (j.error) setError(j.error); else { setData(j); setError(''); } }).catch(() => setError('Couldn’t load bookings. Try again shortly.'));
  useEffect(() => { load(); }, []);

  async function post(body) {
    setBusy(true); setError('');
    try {
      const r = await fetch('/api/ops/retreat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setError(j.error || 'Couldn’t save that.'); return false; }
      setData(j); return true;
    } catch { setError('Couldn’t save that.'); return false; }
    finally { setBusy(false); }
  }

  if (!data) return error ? <p className="ops-note" role="alert">{error}</p> : <p className="ops-empty">Loading bookings…</p>;

  if (data.missing.length) return (
    <section className="ops-col">
      <h2>Set up retreat bookings</h2>
      <p className="ops-more" style={{ marginTop: 0 }}>The calendar sheet needs {data.missing.length === 3 ? 'three tabs' : data.missing.join(', ')}: Retreat Places (room types, places and prices), Retreat Checkout (the Kit products) and Retreat Bookings (one row per guest). Places and Checkout start filled in for Way of the Waves; check them in Settings › Website copy.</p>
      {error && <p className="ops-note" role="alert">{error}</p>}
      <p><button className="chip primary" disabled={busy} onClick={() => post({ create: true })}>{busy ? 'Creating…' : 'Create the tabs'}</button></p>
    </section>
  );

  const shown = data.bookings.filter(b => {
    const st = String(b.status).toLowerCase();
    if (filter === 'active') return st === 'deposit paid' || st === 'on payment plan' || st === 'paid in full' || (st === 'held' && !b.lapsed);
    if (filter === 'balance') return st === 'deposit paid' || st === 'on payment plan';
    if (filter === 'held') return st === 'held';
    return true;
  });

  return (
    <div className="rt">
      {error && <p className="ops-note" role="alert">{error}</p>}
      {data.retreats.map(r => (
        <section key={r.retreat} className="ops-col">
          <h2>{titleOf(r.retreat)} <span>{r.rooms.reduce((n, x) => n + x.paid, 0)} booked</span></h2>
          <div className="rt-rooms">
            {r.rooms.map(x => (
              <div key={x.room_type} className="rt-room">
                <b>{x.label}</b>
                <div className="rt-bar" role="img" aria-label={`${x.paid} paid, ${x.held} held, ${x.left} left of ${x.places}`}>
                  <i style={{ width: `${x.places ? (x.paid / x.places) * 100 : 0}%` }} className="paid" />
                  <i style={{ width: `${x.places ? (x.held / x.places) * 100 : 0}%` }} className="held" />
                </div>
                <span>{x.left} of {x.places} left{x.held ? ` · ${x.held} on hold` : ''}</span>
                <small>{x.open ? `${usd(x.price)} · ${x.tier} rate · ${usd(x.deposit)} deposit` : 'Not open: add the deposit checkout in Settings › Website copy › Retreat checkout'}</small>
              </div>
            ))}
          </div>
        </section>
      ))}

      <section className="ops-col">
        <div className="rt-tabs" role="group" aria-label="Show bookings">
          {FILTERS.map(([k, l]) => <button key={k} type="button" className={`chip${filter === k ? ' on' : ''}`} aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</button>)}
        </div>
        <h2>Guests <span>{shown.length}</span></h2>
        {shown.length === 0 ? <p className="ops-empty">{filter === 'balance' ? 'Nobody has a balance to pay.' : 'No bookings here yet.'}</p> : (
          <div>{shown.map(b => <Row key={b.row} b={b} busy={busy} post={post} />)}</div>
        )}
        <p className="ops-more">Places are counted from deposits and from holds still running (a hold lasts 20 minutes while a guest pays). Cancelling a booking frees its place on the website straight away; refunds are done in Kit.</p>
      </section>
    </div>
  );
}

function Row({ b, busy, post }) {
  const [f, setF] = useState({ bungalow: b.bungalow, roommate: b.roommate, notes: b.notes });
  const before = { bungalow: b.bungalow, roommate: b.roommate, notes: b.notes };
  const dirty = Object.keys(f).some(k => f[k] !== before[k]);
  const st = String(b.status).toLowerCase();
  const dot = b.lapsed ? '' : STATUS_DOT[st] ?? '';
  const flagged = /^check:|\bcheck:/i.test(b.notes);
  return (
    <details className="ops-o2o-row rt-row">
      <summary>
        <span className="w">{b.booking}</span>
        <b>{b.name || b.email}</b>
        <span className="pv">{b.room_type}{b.bungalow ? ` · ${b.bungalow}` : ''}{flagged ? ' · needs a look' : ''}</span>
        <span className={`rt-status ${dot}`}>{statusWord(b)}</span>
      </summary>
      <div className="full">
        <dl className="rt-dl">
          <dt>Email</dt><dd><a href={`mailto:${b.email}`}>{b.email}</a></dd>
          <dt>Room type</dt><dd>{b.room_type} ({b.tier || 'early'} rate)</dd>
          <dt>Deposit</dt><dd>{b.deposit_paid ? `${usd(b.deposit)} paid ${day(b.deposit_paid)}` : st === 'held' ? (b.lapsed ? 'Not paid; the hold has lapsed' : `Not paid yet; held until ${new Date(b.hold_until).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' })} ET`) : 'Not paid'}</dd>
          <dt>Balance</dt><dd>{b.balance_paid ? `${b.balance ? usd(b.balance) + ' ' : ''}paid ${day(b.balance_paid)}` : st === 'on payment plan' ? `${usd(b.balance)} on a Stripe payment plan (taken automatically)` : st === 'deposit paid' ? `${usd(b.balanceAmount)} due` : '—'}</dd>
          <dt>Booked</dt><dd>{day(b.created)}</dd>
        </dl>
        <label className="rt-f">Bungalow<input value={f.bungalow} onChange={e => setF({ ...f, bungalow: e.target.value })} placeholder="e.g. Mariposa" /></label>
        <label className="rt-f">Roommate<input value={f.roommate} onChange={e => setF({ ...f, roommate: e.target.value })} placeholder="Who they share with" /></label>
        <label className="rt-f">Notes<textarea rows={2} value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} /></label>
        <div className="rt-actions">
          <button className="chip primary" disabled={busy || !dirty} onClick={() => post({ row: b.row, changes: f, before })}>Save</button>
          {st === 'deposit paid' && <button className="chip" disabled={busy || !b.balanceUrl} title={b.balanceUrl ? '' : 'Add the balance checkout in Settings › Website copy › Retreat checkout'} onClick={() => post({ row: b.row, send: 'balance' })}>Email balance link</button>}
          {st === 'deposit paid' && b.balanceUrl && <button className="chip" type="button" onClick={() => navigator.clipboard?.writeText(b.balanceUrl)}>Copy balance link</button>}
          {(st === 'deposit paid' || st === 'on payment plan') && <button className="chip" disabled={busy} onClick={() => confirm(`Mark ${b.name || b.email} as paid in full? Use this only for a balance paid outside Kit.`) && post({ row: b.row, changes: { status: 'paid in full' }, before: { status: b.status } })}>Mark paid in full</button>}
          {st !== 'cancelled' && !(st === 'held' && b.lapsed) && <button className="chip rt-danger" disabled={busy} onClick={() => confirm(`Cancel ${b.name || b.email}'s booking? Their place goes back on sale. Refund them in Kit if needed.`) && post({ row: b.row, changes: { status: 'cancelled' }, before: { status: b.status } })}>Cancel booking</button>}
        </div>
      </div>
    </details>
  );
}
