// Push to Gusto, the pure parts (lib/ops/gusto.js): who is paid, matching to Gusto contractors, and what Gusto is
// asked to pay (fixed wage, or hours at Gusto's rate plus a bonus that makes up Ops' amount). No network.
import { peopleToPay, matchPerson, paymentFor, nameKey } from '../../lib/ops/gustomath.js';
let ok = 0, bad = 0;
const t = (name, got, want) => { const g = JSON.stringify(got), w = JSON.stringify(want); if (g === w) { ok++; console.log('ok  ', name); } else { bad++; console.log('FAIL', name, 'got', g, 'want', w); } };

const lines = [
  { key: 'a', name: 'Floss Harry', email: 'floss@embodiedphilosophy.com', what: 'Session A', hours: '1.5', pay_via: 'manual', amount_due: 150 },
  { key: 'b', name: 'Floss Harry', email: 'Floss@EmbodiedPhilosophy.com', what: 'Session B', hours: '2', pay_via: 'manual', amount_due: 200 },
  { key: 'c', name: 'Stephanie Corigliano', email: 'stephanie@embodiedphilosophy.com', what: 'Tarka Editing', pay_via: 'paid', amount_due: 1000 },
  { key: 'd', name: 'Jacob Parkinson', email: 'jacob@embodiedphilosophy.com', what: 'Monthly pay', pay_via: 'gusto', amount_due: 6250 },
  { key: 'e', name: 'Abha Rajbhandari', email: 'abha.karki@gmail.com', what: 'Talk', pay_via: 'manual', amount_due: 0 },
  { key: 'f', name: 'Mary Reilly Nichols', email: 'maryreillynichols@gmail.com', what: 'Talk', pay_via: 'manual', amount_due: 300, removed: 'yes' },
  { key: 'g', name: 'Oneika Mays', email: 'oneikamays@gmail.com', what: 'Meditation Mondays', pay_via: 'manual', amount_due: 100 },
];
const ppl = peopleToPay(lines);
t('only Pay manually lines with an amount, not removed', ppl.map(p => p.name), ['Floss Harry', 'Oneika Mays']);
t('already paid is never pushed', ppl.some(p => /Stephanie/.test(p.name)), false);
t('one payment per person (emails any case)', ppl[0].amount, 350);
t('hours add up', ppl[0].hours, 3.5);

const roster = [
  { uuid: 'u1', name: 'Mary Reilly-Nichols', email: 'maryreillynichols@gmail.com', active: true },
  { uuid: 'u2', name: 'Stephanie Corigliano', email: 'stephanie.corigliano@gmail.com', active: true },
  { uuid: 'u3', name: 'Sam Same', email: 'a@x.invalid', active: false }, { uuid: 'u4', name: 'Sam Same', email: 'b@x.invalid', active: true },
  { uuid: 'u5', name: 'Twin Name', email: 'c@x.invalid', active: true }, { uuid: 'u6', name: 'Twin Name', email: 'd@x.invalid', active: true },
];
t('by email', matchPerson({ name: 'Mary', email: 'MaryReillyNichols@gmail.com' }, roster), { contractor: roster[0], by: 'email' });
t('by exact name when the email differs', matchPerson({ name: 'Stephanie Corigliano', email: 'stephanie@embodiedphilosophy.com' }, roster).contractor?.uuid, 'u2');
t('hyphens and accents don’t matter', nameKey('Mary Reilly-Nichols') === nameKey('Mary Reilly Nichols') && nameKey('Ābha') === nameKey('Abha'), true);
t('of two with a name, the active one', matchPerson({ name: 'Sam Same', email: '' }, roster).contractor?.uuid, 'u4');
t('two active with the same name: not guessed', matchPerson({ name: 'Twin Name', email: 'z@x.invalid' }, roster).contractor, null);
t('a remembered pick wins', matchPerson({ name: 'Twin Name', email: 'z@x.invalid' }, roster, [{ email: 'z@x.invalid', contractor_uuid: 'u6' }]), { contractor: roster[5], by: 'picked' });
t('no match', matchPerson({ name: 'Nobody', email: 'n@x.invalid' }, roster).by, '');

t('fixed: the amount is the wage', paymentFor({ wage_type: 'Fixed' }, 350), { wage: '350.00' });
t('hourly, rates agree: hours only', paymentFor({ wage_type: 'Hourly', hourly_rate: 100 }, 350, 3.5), { hours: '3.50', how: '3.5 h at Gusto’s $100/h' });
const h = paymentFor({ wage_type: 'Hourly', hourly_rate: 30 }, 350, 3.5);
t('hourly, Gusto rate lower: hours plus a bonus that makes up Ops’ amount', [h.hours, h.bonus, (Number(h.hours) * 30 + Number(h.bonus)).toFixed(2)], ['3.50', '245.00', '350.00']);
const hi = paymentFor({ wage_type: 'Hourly', hourly_rate: 200 }, 350, 3.5);
t('hourly, Gusto rate higher: fewer hours, never more than Ops’ amount', (Number(hi.hours) * 200 + Number(hi.bonus || 0)).toFixed(2), '350.00');
const odd = paymentFor({ wage_type: 'Hourly', hourly_rate: 33 }, 100, 5);
t('hourly, cents come out exact', (Math.round((Number(odd.hours) * 33 + Number(odd.bonus || 0)) * 100) / 100).toFixed(2), '100.00');
t('hourly with no rate in Gusto: a bonus', paymentFor({ wage_type: 'Hourly', hourly_rate: 0 }, 100, 2), { hours: '0.00', bonus: '100.00', how: 'Gusto has no hourly rate for them, so it’s paid as a bonus' });
console.log(`${ok} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
