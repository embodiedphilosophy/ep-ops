import { ONBOARDING_FIELDS } from './library';

// Teacher onboarding onto a Course Library entry. (Until Dec 15 2026 this file also held the hourly "check Circle for new courses"
// sync; Jake switched it off: entries are made with their program in Program Design, and Ops pushes to Circle, not the other way.)

const empty = v => v === '' || v == null || (Array.isArray(v) && !v.length);
const same = (a, b) => JSON.stringify(a ?? '') === JSON.stringify(b ?? '');

// Put onboarding values on the form: always for a fresh draft; for later runs only into fields staff haven't changed
export function applyPrefill(o, pf) {
  const prev = o.onboarding_values || {};
  const sources = { ...o.sources };
  for (const f of [...ONBOARDING_FIELDS, 'next_session']) {
    const v = pf.values[f];
    if (v === undefined) continue;
    if (empty(o[f]) || same(o[f], prev[f])) { o[f] = v; if (!empty(v)) sources[f] = pf.sources[f] || 'Onboarding'; }
  }
  o.sources = sources; o.onboarding_values = { ...pf.values }; o.faculty = pf.faculty;
  return o;
}
