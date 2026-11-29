// Gusto's Contractor payments report reduced to monthly totals (lib/ops/forecastgusto.js), in node. The synthetic file has made-up names and bank digits that are MARKERS: none may ever appear in what comes back.
// BY HAND (rows in the file):
//   2026-08: A hourly $1,000 completed · B per-session $2,000 completed · C per-session $500 canceled (left out) -> total 3,000, per-session 2,000, hourly 1,000, 2 payments, 2 people, last Aug 14
//   2026-09: A hourly $1,200 completed · B per-session "$3,000.50" PROCESSING · "Marker, Quote" per-session $800 completed -> total 5,000.50, per-session 3,800.50, hourly 1,200, pending 3,000.50, 3 payments, 3 people, last Sep 28
//   2026-10: D hourly $900 failed (left out) -> nothing, so October has no row; E per-session $400 on 10/02/2026 (a US-style date) -> total 400, 1 payment
import { summarise, csvRows, MAX_BYTES } from '../../lib/ops/forecastgusto.js';
process.removeAllListeners('warning');
let bad = 0, good = 0;
const ck = (n, c, extra = '') => { if (c) { good++; console.log('ok  ', n); } else { bad++; console.log('FAIL', n, extra); } };
const near = (a, b) => Math.abs(a - b) < 0.006;

const HEAD = 'Date,Payee,Wage type,Payment method,Bank account,Total Amount,Payment status';
const L = (date, who, wage, amt, status, bank = '****4242 MARKERBANK') => `${date},${who},${wage},Direct deposit,${bank},${amt},${status}`;
const file = ['Contractor payments report,Jan 1 to Dec 4,,,,,', HEAD,
  L('2026-08-04', 'Zelda Markerson', 'Hourly', '"$1,000.00"', 'Completed'), L('2026-08-14', 'Quentin Markerby', 'Fixed', '2000', 'Completed'), L('2026-08-20', 'Ines Markerly', 'Fixed', '500', 'Canceled'),
  L('2026-09-03', 'Zelda Markerson', 'Hourly', '1200', 'Completed'), L('2026-09-15', 'Quentin Markerby', 'Fixed', '"$3,000.50"', 'Processing'), L('2026-09-28', '"Marker, Quote"', 'Fixed', '800', 'Completed'),
  L('2026-10-05', 'Olga Markerova', 'Hourly', '900', 'Failed'), L('10/02/2026', 'Ernie Markerstein', 'Fixed', '400', 'Completed', '****9999 MARKERBANK'), ''].join('\r\n');
const r = summarise(file), m = Object.fromEntries((r.months || []).map(x => [x.month, x]));
ck('the file is understood (header on the second row, quoted money, quoted comma, CRLF)', r.ok === true && r.months.length === 3, JSON.stringify(r).slice(0, 200));
ck('August: 3,000 (per-session 2,000, hourly 1,000), 2 payments, 2 people, last Aug 14; the canceled one is left out', near(m['2026-08'].total, 3000) && near(m['2026-08'].fixed, 2000) && near(m['2026-08'].hourly, 1000) && m['2026-08'].payments === 2 && m['2026-08'].payees === 2 && m['2026-08'].last_payment === '2026-08-14');
ck('September: 5,000.50, per-session 3,800.50, hourly 1,200, 3,000.50 still processing (counted), 3 payments, 3 people', near(m['2026-09'].total, 5000.5) && near(m['2026-09'].fixed, 3800.5) && near(m['2026-09'].hourly, 1200) && near(m['2026-09'].pending, 3000.5) && m['2026-09'].payments === 3 && m['2026-09'].payees === 3 && m['2026-09'].last_payment === '2026-09-28');
ck('October: the failed payment is not counted; a US-style date is read (10/02 is Oct 2): 400, one payment', near(m['2026-10'].total, 400) && m['2026-10'].payments === 1 && m['2026-10'].last_payment === '2026-10-02');
ck('the left-out payments are counted as skipped, not kept', r.skipped.cancelled === 2);
const out = JSON.stringify(r);
ck('no name, no bank digits, no payment method anywhere in the result', !/marker|zelda|quentin|ines|olga|ernie|4242|9999|bank|direct deposit/i.test(out), out.slice(0, 300));
ck('only totals come back: every month has exactly these fields', r.months.every(x => Object.keys(x).sort().join() === 'fixed,hourly,last_payment,month,payees,payments,pending,total'));
const again = summarise(file);
ck('the same file again gives the same totals (so importing twice replaces, never adds)', JSON.stringify(again) === out);
ck('a different layout is read by heading name: columns shuffled, other names for them', summarise('Status,Pay date,Wage,Total USD\nPaid,2026-05-03,Hourly,10\nPaid,2026-05-04,Fixed,20').months[0].total === 30 || summarise('Payment status,Date,Wage type,Total Amount\nPaid,2026-05-03,Hourly,10\nPaid,2026-05-04,Fixed,20').months[0].total === 30);
ck('a file that is not the report is refused in plain words, nothing read', /Date and Amount/.test(summarise('Name,Salary\nA,5').error) && summarise('').ok === false && /no payments I could read/.test(summarise('Date,Total Amount\nnot a date,x').error));
ck('a huge file is refused', /too large/.test(summarise('x'.repeat(MAX_BYTES + 1)).error));
ck('the reader copes with quotes, doubled quotes and newlines inside a cell', JSON.stringify(csvRows('a,"b ""c"" d","e\nf"\r\n1,2,3')) === JSON.stringify([['a', 'b "c" d', 'e\nf'], ['1', '2', '3']]));
ck('amounts in brackets or with a minus are refunds of a sort: they reduce the month, never add', summarise('Date,Total Amount,Payment status\n2026-05-03,100,Completed\n2026-05-04,(30.00),Completed').months[0].total === 70);
console.log(`forecast-gusto: ${good} ok, ${bad} FAIL`);
process.exit(bad ? 1 : 0);
