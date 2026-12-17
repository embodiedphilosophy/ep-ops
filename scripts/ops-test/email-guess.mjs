// lib/ops/emailguess.js: which event an email with none is about (17 Dec 2026). Run: node scripts/ops-test/email-guess.mjs
import { guessEvent } from '../../lib/ops/emailguess.js';
let bad = 0; const ck = (n, got, want) => { if (got !== want) { bad++; console.log('FAIL', n, got, '≠', want); } else console.log('ok  ', n); };
const events = [
  { id: 'E050', date: '2026-12-28', title: 'Meditation Mondays' },
  { id: 'E051', date: '2027-01-01', title: 'Meditation Resolution 2027' },
  { id: 'E202', date: '2027-01-01', title: 'Meditation Resolution 2027: Meditation: Binding attention to a place' },
  { id: 'E207', date: '2027-01-01', title: 'Meditation Resolution 2027: Lecture: Patañjali’s map of the mind' },
  { id: 'E052', date: '2027-01-04', title: 'Meditation Mondays' },
  { id: 'E055', date: '2027-01-11', title: 'Meditation Mondays' },
  { id: 'E060', date: '2027-01-27', title: 'The Many Faces of Kālī: Who is Goddess Kālī? An introduction to śākta sādhana' },
  { id: 'E063', date: '2027-02-03', title: 'The Many Faces of Kālī: A Practitioner\'s Way to Kālī' },
  { id: 'E053', date: '2027-01-12', title: 'The Scattered Mind' },
];
const kitHtml = '<!DOCTYPE html><html><body><table><tr><td><p style="color:#9a5">MEDITATION RESOLUTION 2027 · FOR MEMBERS</p><h1>Begin the year with us</h1><p>Hi {{ subscriber.first_name | default: "friend" }}, From <b>January 1 to 5</b> we\'re holding <b>Meditation Resolution</b>, a New Year Symposium on saṃyama.</p></td></tr></table></body></html>';
ck('Kit email for Meditation Resolution → the whole program', guessEvent({ subject: 'Members invitation', planned_date: '2026-12-18', blocks: [{ type: 'html', html: kitHtml }] }, events), 'E051');
ck('a Meditation Mondays promo → the next Monday after it sends', guessEvent({ subject: 'This Monday: Meditation Mondays with Nataraj', planned_date: '2027-01-06', blocks: [] }, events), 'E055');
ck('Kālī without the accents → the first session after it sends', guessEvent({ subject: 'The Many Faces of Kali starts soon', planned_date: '2027-01-20', blocks: [] }, events), 'E060');
ck('nothing matching → no guess', guessEvent({ subject: 'Happy holidays', planned_date: '2026-12-20', blocks: [{ type: 'text', text: 'Thank you for this year.' }] }, events), '');
ck('a word inside another word doesn\'t count', guessEvent({ subject: 'The Scattered Minds of December', blocks: [] }, events), '');
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
