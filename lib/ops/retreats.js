import { readPlain } from './store';
import { todayET } from '../events';

// Retreat bookings, the dashboard side (Programs › Retreats). The website takes the reservations and records Kit deposits
// and balances (ep-website lib/retreat/bookings.js and lib/retreat/rules.js); the dashboard reads the same three tabs on
// EP-Programming-Calendar, shows who has booked what, and lets the editors assign rooms, cancel and send balance links.
// The counting rules here must stay the same as the website's lib/retreat/rules.js.
//   Retreat Places    room types, places, prices, early-rate and balance dates (Settings › Website copy › Retreat places)
//   Retreat Checkout  one row per Kit product: deposit and balance, early and standard (Settings › Website copy › Retreat checkout)
//   Retreat Bookings  one row per guest
export const PLACES_TAB = 'Retreat Places';
export const CHECKOUT_TAB = 'Retreat Checkout';
export const BOOKINGS_TAB = 'Retreat Bookings';
export const PLACES_COLUMNS = ['retreat', 'room_type', 'label', 'places', 'price_early', 'price_standard', 'early_until', 'balance_due', 'order', 'publish'];
export const CHECKOUT_COLUMNS = ['retreat', 'room_type', 'kind', 'tier', 'amount', 'kit_product_id', 'checkout_url', 'publish'];
export const BOOKING_COLUMNS = ['booking', 'retreat', 'created', 'status', 'name', 'email', 'room_type', 'tier', 'deposit', 'deposit_paid', 'balance', 'balance_paid', 'kit_purchases', 'hold_until', 'bungalow', 'roommate', 'notes', 'payments', 'addons'];
export const STATUS = { held: 'held', deposit: 'deposit paid', plan: 'on payment plan', full: 'paid in full', cancelled: 'cancelled' };

const s = v => String(v ?? '').trim();
const low = v => s(v).toLowerCase();
const hidden = r => /^(false|no|hide)$/i.test(s(r.publish));
const money = v => Number(s(v).replace(/[^0-9.]/g, '')) || 0;

const tierOn = (place, today) => (!s(place.early_until) || today <= s(place.early_until)) ? 'early' : 'standard';
function takesPlace(b, now) {
  const st = low(b.status);
  if (st === STATUS.deposit || st === STATUS.plan || st === STATUS.full) return true;
  return st === STATUS.held && Date.parse(s(b.hold_until)) > now;
}
export const holdLapsed = (b, now = Date.now()) => low(b.status) === STATUS.held && !(Date.parse(s(b.hold_until)) > now);

function findProduct(checkout, retreat, type, kind, tier) {
  const rows = checkout.filter(c => !hidden(c) && low(c.retreat) === low(retreat) && low(c.room_type) === low(type) && low(c.kind) === kind);
  return rows.find(c => low(c.tier) === tier) || rows.find(c => !s(c.tier)) || null;
}
// The balance checkout for a booking: its room type, at the rate its deposit was paid at
export const balanceProduct = (checkout, b) => findProduct(checkout, b.retreat, b.room_type, 'balance', low(b.tier) || 'early');

// Room types for one retreat, in order: places, paid, held (holds still running), left
export function availability(retreat, places, bookings, checkout, now = Date.now(), today = todayET()) {
  const mine = bookings.filter(b => low(b.retreat) === low(retreat));
  return places.filter(p => low(p.retreat) === low(retreat) && !hidden(p))
    .sort((a, b) => (Number(a.order) || 99) - (Number(b.order) || 99))
    .map(p => {
      const of = mine.filter(b => low(b.room_type) === low(p.room_type)), tier = tierOn(p, today);
      const paid = of.filter(b => [STATUS.deposit, STATUS.plan, STATUS.full].includes(low(b.status))).length;
      const held = of.filter(b => low(b.status) === STATUS.held && takesPlace(b, now)).length;
      const total = Math.max(0, Number(s(p.places)) || 0), dep = findProduct(checkout, retreat, p.room_type, 'deposit', tier);
      return {
        room_type: s(p.room_type), label: s(p.label) || s(p.room_type), places: total, paid, held, left: Math.max(0, total - paid - held), tier,
        price: money(tier === 'early' ? p.price_early : p.price_standard) || money(p.price_standard) || money(p.price_early),
        deposit: dep ? money(dep.amount) : 0, open: !!(dep && s(dep.checkout_url)),
      };
    });
}

async function tab(title) {
  try { return { ...(await readPlain(title)), missing: false }; }
  catch (e) { if (/\(400\)|: 400/.test(e.message)) return { rows: [], missing: true }; throw e; }
}
// All three tabs, fresh (the dashboard edits them), each row with its sheet row as _row
export async function readRetreats() {
  const [p, c, b] = await Promise.all([tab(PLACES_TAB), tab(CHECKOUT_TAB), tab(BOOKINGS_TAB)]);
  const obj = t => t.rows.map(r => ({ ...r.values, _row: r.row }));
  return { places: obj(p), checkout: obj(c), bookings: obj(b), missing: [p.missing && PLACES_TAB, c.missing && CHECKOUT_TAB, b.missing && BOOKINGS_TAB].filter(Boolean) };
}
