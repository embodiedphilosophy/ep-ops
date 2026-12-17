// Step 3 · Teachers (board PDTeacher): the steps a teacher goes through to get their course ready, each with a due date, and the
// reminders planned around the next one. Pure helpers: the screen passes in what the program already knows (the invitation, the readiness
// checks, the modules). Due dates start from the Launch date and can be changed per program (saved on the Course Library entry as onboard_due).
import { addDays, daysBetween } from './plan';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
// offset: days from the Launch date. mins: the teacher's "about N minutes". src: where "done" comes from. soon / untracked: no data to read yet.
export const ONBOARD = [
  { key: 'agreement', title: 'Say yes and sign the agreement', offset: -90, mins: 10, src: 'invite', text: 'We send the agreement with the invitation. Reading it and typing your name is all it takes.' },
  { key: 'gusto', title: 'Payment details in Gusto', offset: -85, mins: 10, untracked: true, text: 'Add your payment details in Gusto so we can pay you after each session.' },
  { key: 'bio', title: 'Bio and headshot', offset: -80, mins: 15, check: 'bio', text: 'A short bio and a photo for your page on the website, and for the course page.' },
  { key: 'title', title: 'Title, summary and what students will learn', offset: -70, mins: 20, check: 'title', text: 'These go on your landing page, the course card in our library, and every email and post about your course. Write as you’d speak to a curious student.' },
  { key: 'modules', title: 'Module titles and descriptions', offset: -49, mins: 30, src: 'modules', text: 'A title and a short description for each module, so students know what each one holds.' },
  { key: 'mood', title: 'Add images to the mood board', offset: -42, mins: 20, soon: true, text: 'Pictures that feel like your course. We use them to make the ads and posts.' },
  { key: 'blurbs', title: 'Three short email blurbs', offset: -28, mins: 20, check: 'blurbs', text: 'Three short paragraphs we can use in the promotion emails, in your own words.' },
  { key: 'readings', title: 'Readings for students', offset: -7, mins: 15, untracked: true, text: 'The readings students open before each module.' },
];

// Program Design › Mood board and Copy (Jacob, 17 Dec 2026): each is made in house, or asked of the teacher in their onboarding (the default).
// Made in house, its steps are not in the teacher's onboarding or its reminders. made: the entry's made_by, { mood: 'house' | 'teacher', copy: … }
export const MADE = { mood: ['mood'], copy: ['blurbs'] }; // the title and summary are the course page's, and stay with the teacher
export const inHouse = (made = {}) => new Set(Object.entries(MADE).filter(([k]) => made?.[k] === 'house').flatMap(([, keys]) => keys));
export const dueOf = (s, launch, saved = {}) => (DATE.test(saved[s.key] || '') ? saved[s.key] : addDays(launch, s.offset));

// Each step with its date and where it stands. `now` is the first one still open that we can read.
export function stepsOf({ invite, checks = [], mods = [], launch, saved = {}, today, made = {} }) {
  const ready = key => { const cs = checks.filter(c => c.key === key); return cs.length ? cs.every(c => c.ready) : null; };
  const skip = inHouse(made);
  const list = ONBOARD.filter(s => !skip.has(s.key)).map((s, i) => {
    const due = dueOf(s, launch, saved);
    let done = null;
    if (s.src === 'invite') done = !!invite && ['signed', 'accepted'].includes(invite.status);
    else if (s.src === 'modules') done = mods.length ? mods.every(m => m.title) : null;
    else if (s.check) done = ready(s.check);
    const kind = s.soon ? 'soon' : s.untracked ? 'untracked' : done === null ? 'untracked' : done ? 'done' : 'open';
    const doneOn = s.src === 'invite' && done ? String(invite.signed_at || invite.responded_at || '').slice(0, 10) : '';
    return { ...s, n: i + 1, due, def: addDays(launch, s.offset), kind, doneOn, late: kind === 'open' && due < today ? daysBetween(due, today) : 0 };
  });
  const now = list.find(s => s.kind === 'open');
  if (now) now.now = true;
  return list;
}

// The four automatic reminders planned around a due date (nothing is sent: they show here until sending is switched on)
export const remindersOf = due => [
  { when: '3 days before it’s due', on: addDays(due, -3) },
  { when: 'On the due date', on: due },
  { when: '3 days late · copies Floss', on: addDays(due, 3) },
  { when: '7 days late · asks Floss or Jake what to do', on: addDays(due, 7) },
];

// What a saved set of dates may hold: only the known steps, each a real date (an empty one goes back to the default)
export function onboardChanges(due) {
  if (!due || typeof due !== 'object') return { error: 'Nothing to save' };
  const out = {};
  for (const [k, v] of Object.entries(due)) {
    if (!ONBOARD.some(s => s.key === k)) return { error: 'Unknown step' };
    const d = String(v || '');
    if (d && (!DATE.test(d) || isNaN(Date.parse(d)))) return { error: 'Pick a real date' };
    out[k] = d;
  }
  return { due: out };
}
