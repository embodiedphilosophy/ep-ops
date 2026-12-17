// Program Design: the tree (EP Ops 2). Turns what the program page already knows (its readiness checks, sessions, launch,
// landing page, Course Library entry, student emails) into nine steps, each with pieces coloured done / in progress or late / to do.
// Nothing is stored and nothing is written: the colours come from the same checks "Is it ready?" runs. Every step is built.

export const STEPS = [
  { n: 0, key: 'plan', name: 'Launch & plan', built: true },
  { n: 1, key: 'foundation', name: 'Program Details', built: true },
  { n: 2, key: 'structure', name: 'Curriculum', built: true },
  { n: 3, key: 'teachers', name: 'Teachers', built: true },
  { n: 4, key: 'pictures', name: 'Mood board & pictures', built: true },
  { n: 5, key: 'words', name: 'Copy', built: true },
  { n: 6, key: 'pages', name: 'Pages', built: true },
  { n: 7, key: 'promotion', name: 'Promotion', built: true },
  { n: 8, key: 'delivery', name: 'Delivery & after', built: true },
];

// An older ?tab= link opens the step that now holds that part of the page
export const TAB_STEP = { launch: 7, circle: 2, 'student-emails': 8, recordings: 8, landing: 6, library: 6 };

const PRICE = { free: 'Free', paid: 'Paid', pwyc: 'Pay what you can' };
const days = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5);
const filled = v => String(v ?? '').trim() !== '';

// A piece made from one kind of readiness check, taken across all the sessions
function fromCheck(checks, key, label, to, today) {
  const cs = checks.filter(c => c.key === key);
  if (!cs.length) return null;
  const open = cs.filter(c => !c.ready), late = open.filter(c => c.due && c.due < today);
  const state = !open.length ? 'done' : (late.length || open.length < cs.length) ? 'late' : 'todo';
  const detail = open.length ? (cs.length > 1 ? `${open.length} of ${cs.length} sessions` : open[0].detail || '') : '';
  const behind = late.length ? Math.max(...late.map(c => days(c.due, today))) : 0;
  return { label: [label, detail, behind > 0 ? `${behind} day${behind === 1 ? '' : 's'} late` : ''].filter(Boolean).join(' · '), state, to };
}

// ctx: { r, all, today, group, lp, launch, mine (Course Library entries), circleIds, studentOn, plan (lib/ops/plan.js planOf), planTasks }
export function buildTree(ctx) {
  const { part = false, kind = '', r, all, today, lp, launch, mine = [], circleIds = [], studentOn = null, plan = null, planTasks = 0 } = ctx;
  const checks = r.checks || [];
  const to = (label, href, tone = 'pine') => ({ label, href, tone });
  const piece = (key, label, dest) => fromCheck(checks, key, label, dest, today);
  const titled = all.filter(e => e.module_title || ((!r.program || part) && e.public_title)).length;
  const sessionsTitled = all.length ? { label: `${all.length} session${all.length === 1 ? '' : 's'}, ${titled === all.length ? 'titled' : `${titled} titled`}`,
    state: titled === all.length ? 'done' : titled ? 'late' : 'todo', to: to('Calendar', '/ops/schedule') } : null;
  const circleDone = circleIds.length && all.filter(e => e.sched_id && circleIds.includes(e.sched_id)).every(e => filled(e.circle_event));
  const entry = mine[0];
  const lib = entry ? { label: 'Library card', state: entry.status === 'published' ? 'done' : 'late', to: to('Course Library', '/ops/course-library', 'green') } : { label: 'Library card', state: 'todo', to: to('Course Library', '/ops/course-library', 'green') };
  const lpPath = lp?.url ? lp.url.replace(/^https?:\/\/(www\.)?[^/]+/, '') : '';

  const pieces = {
    0: plan ? [{ label: `Launch ${dayLabel(plan.launch)}`, state: plan.launchSaved ? 'done' : 'todo', to: to('Launches', '/ops/emails?view=launches', 'terra') },
      { label: plan.window ? `${plan.window}-month plan · ${planTasks} task${planTasks === 1 ? '' : 's'}` : 'Planning window', state: plan.window ? 'done' : 'todo', to: plan.window ? to('Today', '/ops', 'pine') : undefined }] : [],
    1: [piece('title', 'Title, summary, short description') || { label: 'Title, summary, short description', state: filled(r.title) ? 'done' : 'todo' },
      { label: `What students will learn${(entry?.learn || []).filter(Boolean).length ? ` · ${(entry.learn || []).filter(Boolean).length}` : ''}`, state: (entry?.learn || []).filter(Boolean).length ? 'done' : 'todo' },
      { label: PRICE[entry?.ptype] || 'Price type', state: PRICE[entry?.ptype] ? 'done' : 'todo' },
      kind ? { label: kind, state: 'done' } : null],
    2: [sessionsTitled, piece('link', 'Session link'), piece('host', 'Course host'), piece('kit_tag', 'Kit tag', to('Kit', '', 'grey')),
      circleIds.length ? { label: 'Circle events', state: circleDone ? 'done' : 'late', to: to('Circle', '', 'grey') } : null],
    3: [piece('teacher', 'Teacher assigned', to('Teacher Outreach', '/ops/teachers')), piece('bio', 'Bio and headshot', to('Teacher Outreach', '/ops/teachers')),
      piece('blurbs', 'Promo blurbs', to('Teacher Outreach', '/ops/teachers'))],
    4: (() => { const t = Array.isArray(entry?.mood) ? entry.mood : [], pics = t.filter(x => x.kind !== 'colour').length;
      return [{ label: t.length ? `Mood board · ${pics} picture${pics === 1 ? '' : 's'}, ${t.length - pics} colour${t.length - pics === 1 ? '' : 's'}${entry?.mood_ready ? ' · ready' : ''}` : 'Mood board', state: entry?.mood_ready ? 'done' : t.length ? 'late' : 'todo' }]; })(),
    5: (() => { const w = entry?.words || {}, one = (k, label, dest, unit) => { const xs = Array.isArray(w[k]) ? w[k] : [], ok = xs.filter(x => x.status === 'Approved').length;
        return { label: xs.length ? `${label} · ${xs.length}${unit}` : label, state: xs.length && ok === xs.length ? 'done' : xs.length ? 'late' : 'todo', to: dest }; };
      return [one('posts', 'Social posts', to('Social Media', '/ops/publish', 'terra'), ''), one('ads', 'Ad copy', to('Ad Campaigns', '/ops/campaigns', 'terra'), ' sets'), one('subjects', 'Promo emails', to('Kit', '', 'grey'), '')]; })(),
    6: [r.program || lp ? { label: lp ? `Landing page ${lpPath}` : 'Landing page', state: lp ? 'done' : 'todo', to: to('Landing Pages', '/ops/landing-pages', 'green') } : null,
      piece('web', 'On the website'), piece('registration', 'Registration open'), r.program ? lib : null],
    7: [launch ? { label: 'Launch timeline', state: launch.status === 'Done' ? 'done' : 'late', to: to('Launches', '/ops/emails?view=launches', 'terra') } : null,
      launch && (launch.ads || []).length ? { label: 'Meta ads', state: 'late', to: to('Ad Campaigns', '/ops/campaigns?view=live', 'terra') } : null,
      piece('promo_emails', 'Promo emails scheduled', to('Kit', '', 'grey')),
      piece('social', 'Social countdown', to('Social Media', '/ops/publish', 'terra')) || ((launch?.steps || []).some(x => x.type === 'social') ? { label: 'Social countdown', state: 'late', to: to('Social Media', '/ops/publish', 'terra') } : null)],
    8: [studentOn === null ? null : { label: 'Welcome and one-hour reminders', state: studentOn ? 'done' : 'todo', to: to('Student reminders', '/ops/programs?view=reminders') }],
  };

  // Promotion always shows (board C): with nothing started yet it lists what is still to make
  if (!(pieces[7] || []).filter(Boolean).length) pieces[7] = [{ label: 'Promo emails', state: 'todo', to: to('Kit', '', 'grey') }, { label: 'Launch', state: 'todo', to: to('Launches', '/ops/emails?view=launches', 'terra') }, { label: 'Social countdown', state: 'todo', to: to('Social Media', '/ops/publish', 'terra') }];
  if (!(pieces[8] || []).filter(Boolean).length) pieces[8] = [{ label: 'Welcome and one-hour reminders', state: 'todo', to: to('Student reminders', '/ops/programs?view=reminders') }];
  let steps = STEPS.map(s => ({ ...s, pieces: (pieces[s.n] || []).filter(Boolean) }));
  // Steps a program doesn't need are left out, by the same rules "Is it ready?" already uses (no pieces apply)
  steps = steps.filter(s => !s.built || s.pieces.length);
  for (const s of steps) {
    if (!s.built) { s.state = 'soon'; continue; }
    s.open = s.pieces.filter(p => p.state !== 'done');
    s.state = s.open.length ? 'todo' : 'done';
    s.late = s.pieces.some(p => p.state === 'late');
  }
  const now = steps.find(s => s.built && s.state !== 'done');
  if (now) now.state = 'now';
  const built = steps.filter(s => s.built).flatMap(s => s.pieces);
  return { steps, ready: built.filter(p => p.state === 'done').length, total: built.length, nowN: now ? now.n : null };
}

// The small line under a step's name on the rail
export function railNote(s) {
  if (s.state === 'soon') return 'Coming soon';
  if (s.state === 'done') return 'Done';
  if (s.state === 'now') return (s.open[0]?.label || 'Next').replace(/ · \d+ of \d+ sessions/, '');
  return 'To do';
}

// Dates for the page header: "Launches Mon 15 Mar 2027 · first session Mon 12 Apr"
export const dayLabel = (d, year) => d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' }) : '';
