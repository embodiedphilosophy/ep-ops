// The designed set of synthetic buyers for Ads › Customer value (served by the Kit and Circle mocks' /__ledger): who bought what, how many days ago (New York days). Used by ads-customers.mjs and ads-customers-api.mjs.
// Hand-computed figures are in the comments. Every buyer is "Ledger Marker <who>" at ledger.marker.<who>@example.invalid: those words must appear nowhere in the app.
// ---- the designed world: who bought what, how many days ago (New York days). Hand-computed figures are in the comments.
export const P = (who, ago, usd, o = {}) => ({ who, ago, cents: Math.round(usd * 100), ...o });
const ALPHA = { utm: 'alpha-2026', src: 'meta', med: 'paid_social', product: 'Meditation Pass' }, BETA = { utm: 'beta-2026', src: 'email', med: 'newsletter', product: 'Spanda Intensive' };
const GAMMA = { utm: 'gamma-2026', src: 'ig', med: 'social', product: 'Kali: the dark mother' }, NONE = { product: 'Kali: the dark mother' }, RT = { utm: 'delta-2026', product: 'Refund Test Product' };
export const KIT = [
  // alpha (8 customers, first tag alpha-2026, meta / paid_social, first product Meditation Pass). a6..a8 are in Circle.
  P('a1', 400, 50, ALPHA), P('a1', 370, 30, { product: 'Spanda Intensive' }), P('a1', 100, 100, { utm: 'beta-2026', product: 'Meditation Pass' }),   // a1: 0, +30, +300 days: v30 = 80, v90 = 80, v180 = 80, v365 = 180
  P('a2', 300, 50, ALPHA), P('a2', 250, 20),                                      // a2: 0, +50: v30 50, v90 70, v180 70, v365 70
  P('a3', 200, 50, ALPHA), P('a3', 20, 40),                                       // a3: 0, +180 (exactly 180 counts): v30 50, v90 50, v180 90, v365 90
  P('a4', 150, 50, ALPHA),                                                        // a4: 50 in every window
  P('a5', 100, 50, ALPHA), P('a5', 60, 25),                                       // a5: 0, +40: v30 50, v90 75, v180 75, v365 75
  // beta (6 customers, email / newsletter, Spanda Intensive, $20 each, 120 100 80 60 40 20 days ago)
  ...[120, 100, 80, 60, 40, 20].map((a, i) => P(`b${i + 1}`, a, 20, BETA)),
  // no campaign tag, 3 of the 5 here
  P('n1', 200, 30, NONE), P('n2', 150, 30, NONE), P('n3', 100, 30, NONE),
  // refunds, other currency, duplicates, a free one, a failed one, and two with no address
  P('r1', 90, 50, { ...RT, status: 'refunded' }),                                  // only purchase refunded: not a customer
  P('r2', 80, 40, RT), P('r2', 70, 60, { ...RT, status: 'refunded' }),             // second purchase refunded: kept, not counted
  P('r3', 60, 50, { ...RT, status: 'refunded' }), P('r3', 30, 20, RT),             // FIRST purchase refunded: the first counted one is the one 30 days ago
  P('e1', 100, 50, { ...ALPHA, currency: 'EUR' }),                                 // only purchase in euros: kept apart, not a customer
  P('e2', 90, 30, RT), P('e2', 90, 50, { ...RT, currency: 'EUR' }),                // a euro purchase beside a dollar one
  P('d1', 50, 45, RT),                                                              // ... also in Circle, same amount, same day: counted once
  P('d2', 40, 10, { utm: 'epsilon-2026', product: 'Refund Test Product' }), P('d2', 40, 10, { utm: 'epsilon-2026', product: 'Refund Test Product' }),   // two equal sales in ONE source: both count
  P('f1', 70, 0, RT),                                                               // free: not counted
  P('x1', 30, 10, { noEmail: true }), P('z1', 30, 10, { status: 'failed' }),
];
export const CIRCLE = [
  P('a6', 60, 50, ALPHA), P('a7', 40, 50, ALPHA), P('a8', 10, 50, ALPHA),
  P('g1', 50, 10, GAMMA), P('g2', 50, 10, GAMMA), P('g3', 50, 10, GAMMA),         // gamma: 3 customers: too few to show
  P('n4', 60, 30, NONE), P('n5', 5, 30, NONE),
  P('d1', 50, 45, RT),
  P('x2', 30, 10, { noEmail: true }),
];
