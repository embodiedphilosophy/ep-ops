// Push to Gusto, the plain arithmetic (no network, no sheet): who is paid, which Gusto contractor each person is, and
// what Gusto is asked to pay them. lib/ops/gusto.js does the talking; scripts/ops-test/gusto-math.mjs checks this.
const lower = s => String(s || '').trim().toLowerCase();
const money = n => Math.round(n * 100) / 100;
const fix2 = n => money(n).toFixed(2);
export const nameKey = s => lower(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z]+/g, ' ').trim();

// Pure: one person's Gusto contractor. A remembered pick wins, then the same email, then the same full name (only if
// exactly one contractor has it). Returns { contractor, by } or { contractor: null, by: '' }.
export function matchPerson(p, list, saved = []) {
  const k = lower(p.email) || nameKey(p.name);
  const pick = saved.find(r => (lower(r.email) || nameKey(r.name)) === k && r.contractor_uuid);
  if (pick) { const c = list.find(x => x.uuid === pick.contractor_uuid); if (c) return { contractor: c, by: 'picked' }; }
  if (p.email) { const c = list.filter(x => x.email === lower(p.email) || x.work_email === lower(p.email)); if (c.length === 1) return { contractor: c[0], by: 'email' }; }
  const byName = list.filter(x => nameKey(x.name) === nameKey(p.name) && nameKey(p.name));
  if (byName.length === 1) return { contractor: byName[0], by: 'name' };
  const active = byName.filter(x => x.active);
  if (active.length === 1) return { contractor: active[0], by: 'name' };
  return { contractor: null, by: '' };
}

// Pure: what Gusto is asked to pay one person. Fixed-wage contractors get the amount as their wage. Hourly ones can't
// take a wage in Gusto: they get the hours at Gusto's rate for them, and any difference from Ops' amount as a bonus,
// so the total always equals what Ops worked out.
export function paymentFor(c, amount, hours) {
  const a = money(amount);
  if (c.wage_type !== 'Hourly') return { wage: fix2(a) };
  const rate = c.hourly_rate;
  if (!rate) return { hours: '0.00', bonus: fix2(a), how: 'Gusto has no hourly rate for them, so it’s paid as a bonus' };
  let h = Number(hours) > 0 ? Math.round(Number(hours) * 100) / 100 : 0;
  if (money(h * rate) > a) h = Math.floor((a / rate) * 100) / 100;
  const bonus = money(a - h * rate);
  return { hours: h.toFixed(2), ...(bonus > 0 ? { bonus: fix2(bonus) } : {}), how: bonus > 0 ? `${h} h at Gusto’s $${rate}/h plus $${fix2(bonus)} to match Ops` : `${h} h at Gusto’s $${rate}/h` };
}

// Pure: the month's lines to pay, per person. Only "Pay manually" lines with an amount: Gusto-automatic pay runs in
// Gusto's own payroll, and "Already paid" lines must never be paid twice.
export function peopleToPay(lines) {
  const m = new Map();
  for (const l of lines.filter(l => l.removed !== 'yes' && l.pay_via === 'manual' && l.amount_due > 0)) {
    const k = lower(l.email) || nameKey(l.name);
    const p = m.get(k) || { key: k, email: lower(l.email), name: l.name, amount: 0, hours: 0, lines: [] };
    p.amount = money(p.amount + l.amount_due); p.hours += Number(l.hours) || 0; p.lines.push({ key: l.key, what: l.what, date: l.date, amount: l.amount_due });
    m.set(k, p);
  }
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
}
