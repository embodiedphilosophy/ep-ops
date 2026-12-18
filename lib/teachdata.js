// Everything the onboarding screens (/teach) show one teacher, built in one place so the teacher's own view and the
// Ops preview (Faculty → Onboarding) are the same. userName: the signed-in person's name, used as a fallback guess.
import { onboardingState, deliverables, siteTeacher, usesCircle, names, pageLink, droppedOf } from './teach';
import { listTasks } from './ops/taskstore';
import { visibleTo, bucket } from './ops/tasks';
import { todayET } from './events';
import { loadAllCopy } from './teachcopy';
import { scopeOf, offeringScope } from './teachcopy-defaults';
import { agreementFor } from './ops/faculty';

const slim = t => ({ id: t.id, name: t.name, due: t.due, completed: t.completed });

export async function onboardingData(email, { actingAs = '', userName = '' } = {}) {
  const [st, { copy, by: copyBy }] = await Promise.all([onboardingState(email), loadAllCopy()]);
  const firstTeachers = st.offerings.flatMap(o => names(o.teachers));
  // Best guess at their name until they confirm it: profile → Team tab → the only name on their sessions
  const guess = st.profile?.name || (!actingAs && userName) || (new Set(firstTeachers).size === 1 ? firstTeachers[0] : '');
  const site = st.profile ? null : await siteTeacher(guess).catch(() => null);
  const onFile = st.profile?.bio ? { name: st.profile.name, role: st.profile.role, bio: st.profile.bio, photo_url: st.profile.photo_url }
    : site?.bio ? { name: site.name, role: site.role, bio: site.bio, photo_url: site.photo_url } : null;
  // What we already hold, part by part (a headshot can be on file without a bio): shown to staff before they send onboarding,
  // and the headshot is put in place for the teacher even when they still have a bio to write
  const photo = onFile?.photo_url || st.profile?.photo_url || site?.photo_url || '';
  const filed = {
    bio: onFile ? (st.profile?.bio ? 'profile' : 'website') : '', photo: photo ? (st.profile?.photo_url ? 'profile' : 'website') : '', photo_url: photo,
    updated: st.profile?.bio_updated_on || st.profile?.updated_on || '', status: st.profile?.status || '',
  };

  // The bio/headshot item is listed once, on the first offering
  const offerings = await Promise.all(st.offerings.map(async (o, i) => ({
    ...o, scope: scopeOf(o), oscope: offeringScope(o.key), page: st.pages[o.key] || null,
    // Set per offering in Ops: Circle can be switched off (they teach on Zoom), and the course page can be a page the offering already has
    circle: usesCircle(o.track) && String(st.pages[o.key]?.onb_circle || '').toLowerCase() !== 'off', circleTrack: usesCircle(o.track),
    pageUrl: pageLink(st.pages[o.key]), programName: String(st.pages[o.key]?.onb_program || '').trim(), dropped: droppedOf(st.pages[o.key]),
    deliverables: await deliverables(o, { hasProfile: !!onFile || i > 0, page: st.pages[o.key], skip: st.skip }),
    allDeliverables: await deliverables(o, { hasProfile: !!onFile || i > 0, page: st.pages[o.key], all: true }),
  })));

  let tasks = { pastDue: [], thisWeek: [], upcoming: [], done: [] };
  if (guess) {
    try { const b = bucket(visibleTo({ name: guess, roles: [], director: false }, await listTasks())); tasks = Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.map(slim)])); } catch {}
  }
  // The General Teaching Agreement: signed already (by invitation or here), to sign, or not needed (staff)
  const agreement = await agreementFor(email, st.offerings, { name: guess }).catch(e => { console.error('Agreement check failed', e.message); return { status: 'none', why: 'error' }; });
  return {
    email, actingAs, today: todayET(), nameGuess: guess, onFile, filed,
    profileDone: !!st.profile, onboarded: !!st.profile?.onboarded_on, needed: st.needed || (agreement.status === 'needed' && !st.skip.includes('agreement')), agreement,
    // The steps staff left out for this teacher (Ops onboarding editor): the flow doesn't show them
    skip: st.skip,
    offerings, tasks, opsUrl: '/ops', circleHost: 'ss.embodiedphilosophy.com', copy, copyBy,
  };
}
