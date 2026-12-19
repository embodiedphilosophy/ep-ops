// Everything the onboarding screens (/teach) show one teacher, built in one place so the teacher's own view and the
// Ops preview (Faculty → Onboarding) are the same. userName: the signed-in person's name, used as a fallback guess.
import { onboardingState, deliverables, siteTeacher, usesCircle, circleOn, names, pageLink, droppedOf, pageMode, titleOptions, sessionDone, OWN_KEYS, groupOfferings } from './teach';
import { listTasks } from './ops/taskstore';
import { visibleTo, bucket } from './ops/tasks';
import { todayET } from './events';
import { loadAllCopy } from './teachcopy';
import { scopeOf, scopesOf, scopeLabel } from './teachcopy-defaults';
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
    // The levels its words can be set at, widest first: its program (or the larger program it's part of), then it (or the one talk)
    ...o, scope: scopesOf(o)[0] || '', oscope: scopesOf(o)[1] || '', page: st.pages[o.key] || null,
    scopeName: o.whole || scopeLabel(scopeOf(o)), oscopeName: o.whole ? o.talk : o.title,
    // Set per offering in Ops (Dec 19 2026, the Teaching space step): the Zoom link (on unless switched off) and a Circle space (on for
    // Circle tracks unless switched off, and can be switched on for any other); the course page can be a page the offering already has
    circle: circleOn(o.track, st.pages[o.key]?.onb_circle), circleTrack: usesCircle(o.track),
    zoom: String(st.pages[o.key]?.onb_zoom || '').toLowerCase() !== 'off',
    // Course or session (Dec 19 2026): a talk inside a larger program gives only its own title and description (see sessionNow below)
    mode: pageMode(o, st.pages[o.key]), titleOptions: titleOptions(st.pages[o.key]), sessionSent: sessionDone(o, st.profile),
    pageUrl: pageLink(st.pages[o.key]), programName: String(st.pages[o.key]?.onb_program || '').trim(), dropped: droppedOf(st.pages[o.key]),
    deliverables: await deliverables(o, { hasProfile: !!onFile || i > 0, page: st.pages[o.key], skip: st.skip }),
    allDeliverables: await deliverables(o, { hasProfile: !!onFile || i > 0, page: st.pages[o.key], all: true }),
    // Set just for this teacher (Dec 19 2026): ownSet, whether their settings differ from the program's; their teaching assignment to read
    ownSet: OWN_KEYS.some(k => st.own[o.key]?.[k] !== undefined),
    assignment: { summary: st.own[o.key]?.summary || '', description: st.own[o.key]?.description || '', docs: st.own[o.key]?.docs || [] },
  })));

  // Which offerings are one request (lib/teach groupOfferings), over everything they're on
  const groups = groupOfferings(st.all, st.own);
  for (const o of offerings) o.group = groups[o.key];

  // Promo images to share with their own audience (Dec 19 2026): found in the Media library and Ad creative by the offering's program name,
  // unless switched off for the offering in Ops (onb_promo = off). promoFound: what was found either way, for the editor.
  const promo = await (await import('./ops/promoimages')).promoLoader().catch(() => () => []);
  // promoSets: the groups as saved in Ops (null: none saved yet); promoGroups: what the teacher sees, [{ title, text, items }]; promo: all of them
  const { parseSets, groupsFor, parseWords } = await import('./ops/promoimages');
  for (const o of offerings) {
    o.promoFound = promo(o); o.promoOn = String(o.page?.onb_promo || '').toLowerCase() !== 'off'; o.promoSets = parseSets(o.page?.onb_promo_sets);
    o.promoGroups = o.promoOn ? groupsFor(o.promoFound, o.promoSets) : []; o.promo = o.promoGroups.flatMap(g => g.items);
    o.promoWordsSaved = parseWords(o.page?.onb_promo_words); // the wording versions saved in Ops (null: none yet; proposed ones after sessionNow below)
  }

  // Their session as it stands now, for the "Your session" step: the program's landing page (the day's lecture or meditation), else the schedule
  for (const o of offerings.filter(x => x.mode === 'session')) {
    const { splitTalk, sessionOnPage, pageFor } = await import('./ops/sessionpage');
    const t = splitTalk(o.talk || o.title), page = await pageFor(o).catch(() => null);
    const on = page?.content ? sessionOnPage(page.content, { date: o.sessions[0]?.date || o.start, kind: t.kind }) : { title: '', text: '' };
    o.sessionNow = { kind: t.kind, title: on.title || t.title, text: on.text || o.summary || '', page: page?.slug && !page.linked && !page.unreadable ? page.slug : '' };
  }

  // Words to promote with: as saved in Ops, else proposed from the program's name, dates and page (after sessionNow, for a session's own title)
  { const { wordsFor } = await import('./ops/promoimages'); for (const o of offerings) o.promoWords = wordsFor(o, o.promoWordsSaved); }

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
    // New or returning (Dec 19 2026): as staff set it in Ops, else worked out from whether we hold a bio for them. returningSet: staff chose.
    returning: ['new', 'returning'].includes(String(st.profile?.onb_returning || '').toLowerCase()) ? String(st.profile.onb_returning).toLowerCase() === 'returning' : !!onFile,
    returningSet: ['new', 'returning'].includes(String(st.profile?.onb_returning || '').toLowerCase()),
    offerRaw: String(st.profile?.onb_offer || ''), offerings, tasks, opsUrl: '/ops', circleHost: 'ss.embodiedphilosophy.com', copy, copyBy,
    // Everything they're on, for the editor's tick list (Dec 19 2026): unticked ones are left out of this onboarding (briefly; offerings has the ticked ones in full)
    // group: offerings that are one request (one workshop in two sessions) share it; grouped: staff joined it or kept it apart
    allOfferings: st.all.map(o => ({ key: o.key, title: o.talk || o.title, whole: o.whole || '', start: o.start, end: o.end, sessions: (o.sessions || []).length, on: !st.own[o.key]?.hide,
      group: groups[o.key], joined: !!st.own[o.key]?.join, apart: !!st.own[o.key]?.apart })),
  };
}
