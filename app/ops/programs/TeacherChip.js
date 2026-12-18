// A program's teacher state as one short chip (Dec 15 2026: it was a chip plus a sentence on every card). The sentence moves to the
// chip's tooltip; the chip opens the page in Teachers where it is dealt with. A program with every teacher set up shows nothing.
const SHORT = {
  needs_teacher: ['Needs a teacher', '/ops/teachers?view=invitations&gaps=1&go=1'],
  invited_waiting: ['Invited, waiting', '/ops/teachers?view=invitations&folder=waiting'],
  added_by_hand: ['Teacher not onboarded', '/ops/teachers?view=invitations&gaps=1'],
};

export default function TeacherChip({ t }) {
  if (!t || !SHORT[t.state]) return null;
  const [word, href] = SHORT[t.state];
  return <a className={`ops-status ${t.cls} pg-tchip`} href={href} title={t.note}>{word}</a>;
}
