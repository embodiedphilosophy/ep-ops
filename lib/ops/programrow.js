// A program's own single entry on the Schedule (Dec 18 2026): Meditation Resolution 2027 has its ten sessions (E202–E211) and also E051, an
// entry for the whole program with no time and no session name, titled just as the program is. It is the program, not a session: it never
// needs a teacher, is never offered on its own, and isn't counted among the program's sessions. Plain functions, shared by the program list
// of invitations (faculty.js offerings), Sessions to fill (sessionsfill.js) and the teacher status of a program (teacherstatus.js).
const norm = t => String(t || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// e: a calendar row; all: the rows it sits among. True when it has no time and its title is another row's program name.
export function isProgramOwn(e, all = []) {
  if (String(e.time || '').trim()) return false;
  const t = norm(e.public_title || e.title);
  return !!t && all.some(x => x !== e && x.sched_id !== e.sched_id && norm(x.program_name) === t);
}
