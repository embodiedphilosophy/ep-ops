// The designed world for Launch results: a Cyber-Week-like launch with six planned emails (plus one more sent Kit email that carries the launch's event id), two Meta campaigns, and a revenue sheet
// ("Transactions" tab) of about sixty rows in and around the window. Every row says which bucket it is MEANT to land in (`want`); the hand-added totals are in the comments and are checked in launch-results.mjs
// against an oracle written from the rules alone. Every buyer is "<who>.marker@example.invalid" with a made-up customer id and a note: none of that may appear anywhere in the app.
export const HEAD = ['Date', 'Month', 'Gateway', 'Gross', 'Fees', 'Refunds', 'Net', 'Product', 'Channel', 'Customer', 'Notes', 'Key', 'Stripe Charge ID', 'PayPal Capture ID', 'Email', 'Source', 'Campaign', 'Medium', 'Content'];
const money = n => '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2 });
export const LAUNCH_NAME = 'Cyber Week · The Open Library', LAUNCH_TAG = 'cyber-week-the-open-library';
export const AD_TAGS = { LW_1: ['ep-cyber-week-2026-the-open-library-cm26', 'cm26'], LW_2: ['ep-cyber-week-2026-open-library-retargeting-cm26r', 'cm26r'] };
// Meta mock (world 'launch'): LW_1 $60 a day, ROAS 2, 1 purchase per 50 dollars of revenue (min 1); LW_2 $30 a day, ROAS 1, 1 purchase a day. Six days (T-8 .. T-3): LW_1 $360 / $720 / 12 purchases; LW_2 $180 / $180 / 6.
export const META = { LW_1: { spend: 36000, revenue: 72000, purchases: 12, impressions: 6000, clicks: 120 }, LW_2: { spend: 18000, revenue: 18000, purchases: 6, impressions: 6000, clicks: 120 } };

// k = days before today (the window is k = 8 .. 3). `want`: email:<index 0-5> | email:K (the extra Kit email) | email_any | ad:LW_1 | ad:LW_2 | ad_any | other:<why> | none (never counted)
export function sales(E, KIT_X) {
  const em = (i, k, gross, o = {}) => ({ k, gross, src: 'kit', med: 'email', camp: LAUNCH_TAG, content: E[i].toLowerCase(), want: `email:${i}`, ...o });
  const L = [
    // Emails. E0: $50 + $50 + $30 = 3 sales $130 · E1: $20 + $20 + $25 (tagged with Kit's own number for it) = 3 sales $65 · E2: $97 = 1 sale · E3: none · E4: $10 + $10 + $25 (a $40 sale with $15 refunded) = 3 sales $45 · E5: none (not sent) · Kit's extra email: $60 = 1 sale
    em(0, 8, 50), em(0, 7, 50), em(0, 6, 30), em(1, 6, 20), em(1, 5, 20), em(1, 5, 25, { content: '7002' }), em(2, 4, 97), em(4, 4, 10), em(4, 3, 10), em(4, 3, 40, { refunds: 15 }),
    { k: 5, gross: 60, src: 'kit', med: 'email', camp: LAUNCH_TAG, content: String(KIT_X), want: 'email:K' },
    // Email, not tied to one email: $15 + $15 + $30 + $20 (medium only) + $12 (a content tag nobody knows) = 5 sales $92
    { k: 8, gross: 15, src: 'kit', camp: LAUNCH_TAG, want: 'email_any' }, { k: 7, gross: 15, src: 'kit', camp: LAUNCH_TAG, want: 'email_any' }, { k: 6, gross: 30, src: 'email', camp: LAUNCH_TAG, want: 'email_any' },
    { k: 4, gross: 20, med: 'email', camp: LAUNCH_TAG, want: 'email_any' }, { k: 3, gross: 12, src: 'kit', med: 'email', camp: LAUNCH_TAG, content: 'a-link-nobody-knows', want: 'email_any' },
    // Ads. LW_1 (tag cm26 or its long name; one by PayPal): $40 + $40 + $200 + $35 (long tag, source facebook) + $35 (PayPal) = 5 sales $350 · LW_2: $45 + $45 = 2 sales $90 · the launch's own tag, which no ad campaign owns: $55 + $55 = 2 sales $110
    { k: 8, gross: 40, src: 'meta', med: 'paid_social', camp: 'cm26', want: 'ad:LW_1' }, { k: 7, gross: 40, src: 'meta', med: 'paid_social', camp: 'cm26', want: 'ad:LW_1' }, { k: 6, gross: 200, src: 'meta', med: 'paid_social', camp: 'cm26', want: 'ad:LW_1' },
    { k: 5, gross: 35, src: 'facebook', camp: AD_TAGS.LW_1[0], want: 'ad:LW_1' }, { k: 4, gross: 35, gw: 'PayPal', src: 'meta', med: 'paid_social', camp: 'cm26', want: 'ad:LW_1' },
    { k: 7, gross: 45, src: 'ig', med: 'paid_social', camp: 'cm26r', want: 'ad:LW_2' }, { k: 3, gross: 45, src: 'ig', camp: AD_TAGS.LW_2[1], want: 'ad:LW_2' },
    { k: 6, gross: 55, src: 'meta', med: 'paid_social', camp: LAUNCH_TAG, want: 'ad_any' }, { k: 5, gross: 55, src: 'meta', camp: LAUNCH_TAG, want: 'ad_any' },
    // Other: no tag $30 + $30 + $75 · a tag for something else $20 + $44 · an ad tag for another campaign $18 · an email tag for another launch $22 · this launch's tag but no channel $33 · twenty more untagged $10 sales (k 8 .. 3, spread)
    { k: 8, gross: 30, want: 'other:no_tag' }, { k: 7, gross: 30, want: 'other:no_tag' }, { k: 4, gross: 75, want: 'other:no_tag' },
    { k: 6, gross: 20, src: 'ep-website-beta.vercel.app', want: 'other:tag_other' }, { k: 5, gross: 44, src: 'newsletter-footer', camp: 'summer-sale', want: 'other:tag_other' },
    { k: 5, gross: 18, src: 'meta', med: 'paid_social', camp: 'another-campaign', want: 'other:ad_other' }, { k: 4, gross: 22, src: 'kit', med: 'email', camp: 'another-launch', want: 'other:email_other' },
    { k: 3, gross: 33, src: 'ep-website-beta.vercel.app', camp: LAUNCH_TAG, want: 'other:mine_unknown' },
    ...Array.from({ length: 20 }, (_, i) => ({ k: 8 - (i % 6), gross: 10, want: 'other:no_tag' })),
    // Never counted: before the window and after it (email-tagged, $500 each), a sale refunded in full, the same Stripe charge twice, no charge id, an unreadable date, a free row
    { k: 10, gross: 500, src: 'kit', med: 'email', camp: LAUNCH_TAG, content: E[0].toLowerCase(), want: 'none' }, { k: 1, gross: 500, src: 'kit', med: 'email', camp: LAUNCH_TAG, content: E[0].toLowerCase(), want: 'none' },
    { k: 5, gross: 80, refunds: 80, src: 'kit', med: 'email', camp: LAUNCH_TAG, content: E[2].toLowerCase(), want: 'none', full: true },
    { k: 8, gross: 50, src: 'kit', med: 'email', camp: LAUNCH_TAG, content: E[0].toLowerCase(), want: 'none', dupOf: 0 },
    { k: 6, gross: 40, noId: true, want: 'none' }, { k: 'not a date', gross: 40, want: 'none' }, { k: 5, gross: 0, want: 'none' },
  ];
  return L;
}
// → the tab's values. today: 'YYYY-MM-DD'. `columns`: the headings to include (the real tab has no Medium or Content: pass without them to see what is possible today).
export function sheet(list, today, columns = HEAD) {
  const day = k => (typeof k === 'number' ? new Date(Date.parse(today + 'T12:00:00Z') - k * 864e5).toISOString().slice(0, 10) : k);
  const row = (x, i) => {
    const gw = x.gw || 'Stripe', id = x.dupOf !== undefined ? `${x.dupOf}` : `${i}`;
    return { Date: day(x.k), Month: 'month', Gateway: gw, Gross: money(x.gross), Fees: money(x.gross * 0.03), Refunds: x.refunds ? money(x.refunds) : '-', Net: money(x.gross - (x.refunds || 0)), Product: 'The Open Library', Channel: 'Stripe direct',
      Customer: `cus_MARKER${i}`, Notes: `Launch Marker ${i} bought something`, Key: `key-${i}`, 'Stripe Charge ID': x.noId ? '' : gw === 'Stripe' ? `ch_MARKER_${id}` : '', 'PayPal Capture ID': x.noId ? '' : gw === 'PayPal' ? `PPC_MARKER_${id}` : '',
      Email: `buyer${i}.marker@example.invalid`, Source: x.src || '', Campaign: x.camp || '', Medium: x.med || '', Content: x.content || '' };
  };
  return [['Transactions'], ['A note from the launch results flow'], columns, ...list.map((x, i) => columns.map(h => row(x, i)[h] ?? ''))];
}
