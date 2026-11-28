import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canEditEvents } from '@/lib/ops/nav';
import { refreshSite } from '@/lib/ops/refresh';
import { updatePlain, createTab, ConflictError } from '@/lib/ops/store';
import { sendEmail, layout, button, esc } from '@/lib/ops/email';
import { readRetreats, availability, balanceProduct, holdLapsed, BOOKINGS_TAB, BOOKING_COLUMNS, PLACES_TAB, PLACES_COLUMNS, CHECKOUT_TAB, CHECKOUT_COLUMNS, STATUS } from '@/lib/ops/retreats';
import placeSeed from '@/data/retreat-places.json';
import checkoutSeed from '@/data/retreat-checkout.json';

export const dynamic = 'force-dynamic';

// Programs › Retreats: who has booked which room type, room assignments, and balance links.
// Jacob, Irene and Floss (the event editors) can use it. Every change goes through lib/ops/store.js (change-logged).
const deny = user => !user ? NextResponse.json({ error: 'Please sign in again' }, { status: 401 })
  : !canEditEvents(user) ? NextResponse.json({ error: 'Only Jacob, Irene and Floss can manage retreat bookings' }, { status: 403 }) : null;

const EDITABLE = ['status', 'bungalow', 'roommate', 'notes', 'balance_paid'];
const STATUSES = Object.values(STATUS);
const usd = n => `$${Number(String(n || 0).replace(/[^0-9.]/g, '') || 0).toLocaleString('en-US')}`;
const titleOf = slug => String(slug || '').split('-').map((w, i) => i && ['of', 'the', 'and', 'in'].includes(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
const longDate = d => { const t = Date.parse(`${d}T12:00:00`); return Number.isFinite(t) ? new Date(t).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : ''; };

async function state() {
  const d = await readRetreats();
  const retreats = [...new Set(d.places.map(p => String(p.retreat || '').trim().toLowerCase()).filter(Boolean))];
  return {
    missing: d.missing,
    retreats: retreats.map(r => ({ retreat: r, rooms: availability(r, d.places, d.bookings, d.checkout) })),
    bookings: d.bookings.map(b => ({
      row: b._row, ...Object.fromEntries(BOOKING_COLUMNS.map(c => [c, String(b[c] ?? '')])),
      lapsed: holdLapsed(b), balanceUrl: balanceProduct(d.checkout, b)?.checkout_url || '',
      balanceAmount: balanceProduct(d.checkout, b)?.amount || '',
    })).reverse(),
  };
}

export async function GET() {
  const user = await currentUser(), no = deny(user);
  if (no) return no;
  try { return NextResponse.json(await state()); }
  catch (e) { console.error('retreat GET', e.message); return NextResponse.json({ error: 'Couldn’t read the retreat tabs. Try again shortly.' }, { status: 502 }); }
}

// POST { create: true }                         make whichever Retreat tabs are missing (places and checkout start filled in)
// POST { row, changes: {...}, before: {...} }   edit one booking (status, bungalow, roommate, notes, balance_paid)
// POST { row, send: 'balance' }                 email the guest their balance link
export async function POST(req) {
  const user = await currentUser(), no = deny(user);
  if (no) return no;
  const who = user.name || user.email;
  const body = await req.json().catch(() => ({}));
  try {
    if (body.create) {
      const d = await readRetreats();
      if (d.missing.includes(PLACES_TAB)) await createTab(PLACES_TAB, PLACES_COLUMNS, placeSeed, { who });
      if (d.missing.includes(CHECKOUT_TAB)) await createTab(CHECKOUT_TAB, CHECKOUT_COLUMNS, checkoutSeed, { who });
      if (d.missing.includes(BOOKINGS_TAB)) await createTab(BOOKINGS_TAB, BOOKING_COLUMNS, [], { who });
      refreshSite();
      return NextResponse.json(await state());
    }
    const row = Number(body.row);
    if (!Number.isInteger(row) || row < 2) return NextResponse.json({ error: 'Unknown booking' }, { status: 400 });
    const d = await readRetreats();
    const b = d.bookings.find(x => x._row === row);
    if (!b) return NextResponse.json({ error: 'That booking isn’t on the sheet any more. Reload the page.' }, { status: 404 });

    if (body.send === 'balance') {
      const p = balanceProduct(d.checkout, b);
      if (String(b.status).toLowerCase() !== STATUS.deposit) return NextResponse.json({ error: 'Only guests who have paid a deposit get a balance link' }, { status: 400 });
      if (!p?.checkout_url) return NextResponse.json({ error: 'There’s no balance checkout for this room type yet (Settings › Website copy › Retreat checkout)' }, { status: 400 });
      const place = d.places.find(x => String(x.retreat).toLowerCase() === String(b.retreat).toLowerCase() && String(x.room_type).toLowerCase() === String(b.room_type).toLowerCase());
      const due = place?.balance_due ? longDate(place.balance_due) : '';
      const first = String(b.name || '').split(' ')[0] || 'there';
      await sendEmail({
        to: b.email,
        subject: `${titleOf(b.retreat)}: your balance`,
        html: layout(`Your balance for ${titleOf(b.retreat)}`, `<p>Hi ${esc(first)},</p><p>Thank you for your deposit. Your balance of <b>${esc(usd(p.amount))}</b> for your place in a ${esc(String(place?.label || b.room_type).toLowerCase())} is ${due ? `due by <b>${esc(due)}</b>` : 'due before the retreat'}. You can pay it here:</p>${button(p.checkout_url, `Pay ${usd(p.amount)}`)}<p>Please use the same email address (${esc(b.email)}) at checkout so we can match it to your booking.</p><p>With love,<br>Patricia &amp; Jacob</p>`),
      });
      const note = `Balance link emailed ${new Date().toISOString().slice(0, 10)}.`;
      await updatePlain(BOOKINGS_TAB, row, { notes: [String(b.notes || '').trim(), note].filter(Boolean).join(' ') }, { who });
      return NextResponse.json(await state());
    }

    const changes = {};
    for (const [k, v] of Object.entries(body.changes || {})) {
      if (!EDITABLE.includes(k)) return NextResponse.json({ error: `"${k}" can’t be changed here` }, { status: 400 });
      changes[k] = String(v ?? '').slice(0, 500);
    }
    if ('status' in changes && !STATUSES.includes(changes.status.toLowerCase())) return NextResponse.json({ error: 'Unknown status' }, { status: 400 });
    if (changes.status?.toLowerCase() === STATUS.full && !changes.balance_paid && !b.balance_paid) changes.balance_paid = new Date().toISOString().slice(0, 10);
    if (changes.status?.toLowerCase() === STATUS.held) return NextResponse.json({ error: 'Holds are only made by the Reserve button' }, { status: 400 });
    await updatePlain(BOOKINGS_TAB, row, changes, { before: body.before || {}, who });
    refreshSite();
    return NextResponse.json(await state());
  } catch (e) {
    if (e instanceof ConflictError) return NextResponse.json({ error: 'Someone changed this booking since you opened it. Reload and try again.' }, { status: 409 });
    console.error('retreat POST', e.message);
    return NextResponse.json({ error: /RESEND/.test(e.message) ? 'Email isn’t set up here, so the link wasn’t sent.' : 'Couldn’t save that. Try again shortly.' }, { status: 502 });
  }
}
