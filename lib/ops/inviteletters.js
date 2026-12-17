// The first email to a teacher (Teacher Outreach › Write to a teacher): an informal letter about the program, what we'd love them to teach and
// when, and an open door for their questions. No Yes button: once they're interested, the formal invitation (fee, agreement, Yes) follows
// from the conversation. These are starting points; whoever writes changes anything before it goes. Pure, so the wording can be tested.
// Placeholders: {first} their first name · {program} the program's name · {when} a sentence about the dates · {me} the sender's first name

export const LETTERS = [
  {
    key: 'course', label: 'A course or series',
    subject: 'Teaching {program} with Embodied Philosophy?',
    body: `Dear {first},

I hope this finds you well. I'm writing from Embodied Philosophy because we would love to talk with you about teaching {program} with us. {when}

Our students are serious practitioners and curious learners, and we think your teaching would mean a great deal to them. Before anything formal, I wanted to see whether this interests you, and to answer any questions you have about the format, the students or how we work with teachers.

If it does, just reply here and we'll take it from there.

Warmly,
{me}
Embodied Philosophy`,
  },
  {
    key: 'lecture', label: 'A single lecture or session',
    subject: 'A talk for {program}?',
    body: `Dear {first},

I hope you're well. We're planning {program} at Embodied Philosophy and would love you to give a talk for it. {when}

It's live online, with time at the end for questions from our community. Would you like to do it? Do write back with any questions at all, about the topic, the timing or anything else.

Warmly,
{me}
Embodied Philosophy`,
  },
  {
    key: 'short', label: 'Short and simple',
    subject: '{program}',
    body: `Dear {first},

Would you be interested in teaching {program} with us at Embodied Philosophy? {when}

I'm happy to tell you more, or to talk it over on a call if that's easier.

Best wishes,
{me}`,
  },
];

const nice = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

// A sentence about when: one date, a short run of dates, or a long series by its first and last day ('' with no dates)
export function whenLine(dates = []) {
  const ds = [...new Set(dates.map(d => String(d).trim()).filter(d => /^\d{4}-\d\d-\d\d$/.test(d)))].sort();
  if (!ds.length) return '';
  if (ds.length === 1) return `We have it planned for ${nice(ds[0])}.`;
  if (ds.length <= 3) return `The sessions are on ${ds.slice(0, -1).map(nice).join(', ')} and ${nice(ds.at(-1))}.`;
  return `It runs over ${ds.length} sessions, from ${nice(ds[0])} to ${nice(ds.at(-1))}.`;
}

// The letter with its placeholders filled; a missing value leaves no trace (no "{first}", no stray space before a full stop)
export function fillLetter(letter, { name = '', program = '', dates = [], me = '' } = {}) {
  const v = { first: String(name).trim().split(/\s+/)[0] || '', program: String(program).trim() || 'a program', when: whenLine(dates), me: String(me).trim().split(/\s+/)[0] || '' };
  const fill = s => s.replace(/\{(first|program|when|me)\}/g, (_, k) => v[k]).replace(/ +\n/g, '\n').replace(/Dear ,/, 'Dear friend,');
  return { subject: fill(letter.subject).trim(), body: fill(letter.body).replace(/\n{3,}/g, '\n\n').trim() };
}

// Kind of teaching to start the formal invitation from: a series is a course, one session a lecture
export const kindFor = key => (String(key).startsWith('series:') ? 'Course' : 'Lecture');
