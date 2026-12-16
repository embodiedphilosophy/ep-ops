// Moving a dated item on the calendar (a promo email, or a launch's post, page, task or ad) and, if asked, everything else dated in the same launch by the same
// number of days. Pure: given the launch's items it says what would move and what would stay (an email already scheduled or sent in Kit stays).
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ms = d => Date.parse(`${d}T12:00:00Z`);
export const daysBetween = (a, b) => Math.round((ms(b) - ms(a)) / 864e5);
export const shift = (d, n) => new Date(ms(d) + n * 864e5).toISOString().slice(0, 10);
const FIXED = ['Scheduled', 'Sent'];

// emails: [{ id, planned_date, status, subject }], steps: [{ date, step, done }], target: { kind: 'email' | 'step', ref } (ref: email id or step index)
// Returns { error } or { delta, moves: [{ kind, ref, from, to, label }], stay: [{ label, why }] }
export function planMove({ emails = [], steps = [], target, date, mode = 'one' }) {
  if (!DATE.test(String(date || ''))) return { error: 'Pick a date.' };
  const items = [
    ...emails.filter(e => DATE.test(String(e.planned_date || '')) && e.status !== 'Not needed').map(e => ({ kind: 'email', ref: e.id, from: e.planned_date, label: e.subject || 'Email', fixed: FIXED.includes(e.status) ? e.status : '' })),
    ...steps.map((s, i) => ({ kind: 'step', ref: i, from: s.date, label: s.step || s.type || 'Step', fixed: '' })).filter(x => DATE.test(String(x.from || ''))),
  ];
  const me = items.find(x => x.kind === target?.kind && String(x.ref) === String(target?.ref));
  if (!me) return { error: 'That item isn’t in this plan any more. Reload and try again.' };
  if (me.fixed) return { error: `This email is ${me.fixed.toLowerCase()} in Kit, so it can’t be moved here.` };
  const delta = daysBetween(me.from, date);
  const moves = [], stay = [];
  for (const x of items) {
    if (x !== me && mode !== 'all') continue;
    if (x.fixed) { stay.push({ label: x.label, why: `already ${x.fixed.toLowerCase()}` }); continue; }
    if (delta !== 0) moves.push({ kind: x.kind, ref: x.ref, from: x.from, to: shift(x.from, delta), label: x.label });
  }
  return { delta, moves, stay, related: items.length - 1 };
}
