// Terms for a talk (Dec 19 2026, Jake: "instead of a 'full agreement' we should have at least a step that includes the payment and the length of
// the talk, and whether or not it need include a Q&A"). A teacher giving a session inside a larger program (onboarding's session mode, e.g. a
// Meditation Resolution lecture) confirms a short set of terms instead of the General Teaching Agreement: the fee, how long the talk is, and
// whether it includes a Q&A (and how long). Set per teacher and talk in Ops (their Teachers row: onb_terms, JSON keyed by the talk's offering
// key), or for everyone in the program at once. Confirming archives it on Faculty Invitations (kind 'Talk', with the fee), so Payroll pays it.
// Pure (no sheet reads), so the teacher's onboarding page can use termLines too.

export const TALK_UNITS = [{ value: 'flat', label: 'for the talk' }, { value: 'session', label: 'per session' }];
const num = v => { const n = Number(String(v ?? '').replace(/[^0-9.]/g, '')); return Number.isFinite(n) && n > 0 ? n : 0; };

// One talk's terms, cleaned: { fee, unit, minutes, qa, qa_minutes, note }
export function cleanTerms(t = {}) {
  const fee = num(t.fee), minutes = Math.min(600, Math.round(num(t.minutes))), qa = t.qa === true || t.qa === 'yes';
  return { fee: fee ? String(Math.round(fee * 100) / 100) : '', unit: TALK_UNITS.some(u => u.value === t.unit) ? t.unit : 'flat', minutes: minutes ? String(minutes) : '',
    qa, qa_minutes: qa ? String(Math.min(minutes || 600, Math.round(num(t.qa_minutes))) || '') : '', note: String(t.note || '').trim().slice(0, 500) };
}
export function parseTerms(raw) {
  try { const o = JSON.parse(String(raw || '')); return o && typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, cleanTerms(v)])) : {}; }
  catch { return {}; }
}
// Enough to confirm: a fee and a length (a Q&A says how long)
export const termsReady = t => !!(t && t.fee && t.minutes && (!t.qa || t.qa_minutes));

// The talks among a teacher's offerings (session mode), each with its terms: as set for them, else what a signed or sent invitation for it says
// (fee only). modeOf(o): 'session' for a talk (lib/teach pageMode); saved: parseTerms(their onb_terms); invites: their Faculty Invitations rows.
// all (Dec 19 2026): every offering, not only the talks, so a teacher on more than one thing has a fee and a session length for each
// (kind 'talk' or 'offering'); the General Teaching Agreement then lists them instead of "as agreed in writing".
export function talksFor(offs = [], { modeOf = o => o.mode, saved = {}, invites = [], all = false } = {}) {
  return offs.filter(o => all || modeOf(o) === 'session').map(o => {
    const inv = invites.filter(r => r.offering === o.key && Number(r.fee)).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0];
    const terms = saved[o.key] || (inv ? cleanTerms({ fee: inv.fee, unit: inv.fee_unit === 'flat' ? 'flat' : 'session' }) : cleanTerms({}));
    return { key: o.key, kind: modeOf(o) === 'session' ? 'talk' : 'offering', title: o.talk || o.title, whole: o.whole || '', series: o.series || '',
      dates: [...new Set((o.sessions || []).map(s => s.date))].sort(), terms, from: saved[o.key] ? 'set' : inv ? 'invitation' : '' };
  });
}

// The fee in words: "$250 for the talk", "$150 per session (6 sessions)", "$900 for the whole offering"
export function feeWords(talk) {
  const t = talk.terms, n = (talk.dates || []).length;
  if (!t.fee) return 'To be confirmed';
  return `${usd(t.fee)} ${t.unit === 'session' && n > 1 ? `per session (${n} sessions)` : t.unit === 'session' ? 'for the session' : talk.kind === 'offering' ? 'for the whole offering' : 'for the talk'}`;
}
// One line for an offering in the General Teaching Agreement's list: its fee and session length, where set
export const agreementTail = talk => [talk.terms.fee && `fee ${feeWords(talk)}`, talk.terms.minutes && `sessions of ${talk.terms.minutes} minutes${talk.terms.qa ? ` (with about ${talk.terms.qa_minutes} minutes of Q&A)` : ''}`, talk.terms.note].filter(Boolean).join('; ');
const usd = n => `$${Number(n).toLocaleString('en-US', { minimumFractionDigits: Number(n) % 1 ? 2 : 0 })}`;
const nice = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
// The lines a teacher reads and confirms for one talk
export function termLines(talk) {
  const t = talk.terms, n = talk.dates.length, off = talk.kind === 'offering';
  return [
    [off ? 'Your offering' : 'Your talk', `${talk.title}${talk.whole ? `, part of ${talk.whole}` : ''}`],
    ['When', n ? (off && n > 3 ? `${n} sessions, ${nice(talk.dates[0])} to ${nice(talk.dates.at(-1))}` : talk.dates.map(nice).join('; ')) : 'Date to be confirmed'],
    [off ? 'Each session' : 'Length', t.minutes ? `${t.minutes} minutes${t.qa ? `, including about ${t.qa_minutes} minutes of Q&A` : ''}` : 'To be confirmed'],
    ['Q&A', t.qa ? 'Yes: questions from participants at the end' : 'No Q&A'],
    ['Fee', feeWords(talk)],
    ...(t.note ? [['Also', t.note]] : []),
  ];
}
// The text archived when they confirm: their terms, then the standing note (editable in Ops: talk_terms_note)
export function termsText(talks, { name, note = '' } = {}) {
  return [`Terms for teaching with Embodied Philosophy, confirmed by ${name}`, '',
    ...talks.flatMap(t => [...termLines(t).map(([k, v]) => `${k}: ${v}`), '']), note].join('\n').trim();
}
