import crypto from 'crypto';
import { cookies } from 'next/headers';
import { loadTeam } from '../calendar';

// Signed tokens (no database). Vercel: OPS_SECRET
const secret = () => { if (!process.env.OPS_SECRET) throw new Error('OPS_SECRET is not set'); return process.env.OPS_SECRET; };
export const COOKIE = 'ep_ops';

export function sign(data, ttlSeconds) {
  const body = Buffer.from(JSON.stringify({ ...data, exp: Date.now() + ttlSeconds * 1000 })).toString('base64url');
  const sig = crypto.createHmac('sha256', secret()).update(body).digest('base64url');
  return `${body}.${sig}`;
}
export function verify(token) {
  const [body, sig] = String(token || '').split('.');
  if (!body || !sig) return null;
  const good = crypto.createHmac('sha256', secret()).update(body).digest('base64url');
  if (good.length !== sig.length || !crypto.timingSafeEqual(Buffer.from(good), Buffer.from(sig))) return null;
  const data = JSON.parse(Buffer.from(body, 'base64url').toString());
  return data.exp > Date.now() ? data : null;
}

// The signed-in team member, or null
export async function currentUser() {
  const c = (await cookies()).get(COOKIE);
  const data = verify(c?.value);
  if (!data?.email) return null;
  const team = await loadTeam();
  const member = team.find(t => t.email.trim() === data.email);
  const mentor = await isMentor(data.email);
  if (member) return mentor ? { ...member, mentor: true } : member;
  // Teachers assigned on the Master Schedule (Teacher/Host Emails) who haven't been added to the Team tab yet, and guest mentors
  // on the one-to-one list (Settings → Sahṛdaya Upāya → One-to-one mentors), who may not teach a session
  const { isTeacherEmail, profileFor } = await import('../teach');
  if (!mentor && !(await isTeacherEmail(data.email))) return null;
  const p = await profileFor(data.email).catch(() => null);
  const name = p?.name || (mentor ? mentor.name : '');
  return { name, email: data.email, type: 'teacher', roles: ['Teacher'], director: false, newTeacher: true, ...(mentor ? { mentor: true } : {}) };
}

// A guest mentor on the one-to-one list (cached sheet read; never a reason for sign-in to fail)
export async function isMentor(email) {
  try {
    const [{ readTab }, { MENTORS_TAB, mentorList }] = await Promise.all([import('../mentee/content'), import('../mentee/mentors')]);
    return mentorList(await readTab(MENTORS_TAB)).find(m => m.email && m.email === String(email).toLowerCase()) || null;
  } catch { return null; }
}

// Who onboarding acts for: the signed-in teacher, or (for directors trying it out) ?as=teacher@email
export async function teacherContext(as) {
  const user = await currentUser();
  if (!user) return null;
  // Trying onboarding as a teacher (nothing is saved or sent): directors, and the people who edit events (Ops → Faculty → Onboarding)
  const canTry = user.director || ['manager', 'projects'].includes(String(user.type || '').toLowerCase());
  const actingAs = canTry && as ? String(as).trim().toLowerCase() : '';
  return { user, email: actingAs || user.email, actingAs, director: !!user.director };
}
