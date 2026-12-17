// Which event an email is about, when nobody has said (17 Dec 2026). The email editor (app/ops/email/EmailEditor.js)
// fills in the Event from this when an email has none, e.g. a Kit email adopted into Ops ("Members invitation" for
// Meditation Resolution). It reads the subject, preview text and copy and looks for an event's name in them.
// Rules: the longest name that appears wins (so "Meditation Resolution 2027" beats "Meditation"); names shorter than
// 6 letters are ignored; among sessions of the same program the whole-program row (title with nothing after a colon)
// wins, then the first one on or after the send date. Returns an event id or ''.

const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/<[^>]*>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
const baseOf = title => String(title || '').split(/[:—]| - /)[0].trim();

export function textOfEmail({ subject, preview_text, step, blocks = [] } = {}) {
  const parts = [subject, preview_text, step];
  for (const b of blocks) parts.push(b.text, b.member, b.nonmember, b.label, b.alt, b.html);
  return norm(parts.filter(Boolean).join(' '));
}

export function guessEvent(email, events = [], today = '') {
  const text = ` ${textOfEmail(email)} `;
  if (!text.trim()) return '';
  const from = email.planned_date || today || '';
  let best = null;
  for (const e of events) {
    const base = norm(baseOf(e.title));
    if (base.length < 6 || !text.includes(` ${base} `)) continue;
    const whole = norm(e.title) === base;
    const after = !from || e.date >= from;
    const score = [base.length, after ? 1 : 0, whole ? 1 : 0];
    const better = !best || score[0] > best.score[0] || (score[0] === best.score[0] && (score[1] > best.score[1]
      || (score[1] === best.score[1] && (score[2] > best.score[2] || (score[2] === best.score[2] && (after ? e.date < best.e.date : e.date > best.e.date))))));
    if (better) best = { e, score };
  }
  return best ? best.e.id : '';
}
