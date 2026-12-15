// Faculty planning, the rules on their own (no reads or writes, so they can be tested in node): the lecture board (who has offered which
// date, who is placed), the Meditation Mondays rota (core teachers' away dates → a suggested, evenly spread rota; guest sits on the fourth
// Monday), where each invitation stands (nudge on day 7, cut-off on day 14), which group comes next, and this week's few steps for Today.
// Nobody is given a date in advance: teachers offer dates, and staff place them.

export const GROUPS = {
  lecture: [['returning', 'Returning faculty'], ['g1', 'Group 1'], ['g2', 'Group 2'], ['g3', 'Group 3'], ['bench', 'Bench']],
  mm_core: [['core', 'Core teachers'], ['alternate', 'Alternates']],
  mm_guest: [['guest', 'Returning guests'], ['wave1', 'Wave 1'], ['wave2', 'Wave 2'], ['wave3', 'Wave 3']],
};
export const ROLE_LABEL = { lecture: 'Lecture', mm_core: 'Meditation Mondays, core', mm_guest: 'Meditation Mondays, guest' };
export const groupLabel = (role, g) => (GROUPS[role] || []).find(([k]) => k === g)?.[1] || g;
const ORDER = role => (GROUPS[role] || []).map(([k]) => k);

const day = iso => String(iso || '').slice(0, 10);
export const addDays = (d, n) => new Date(Date.parse(day(d) + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
export const daysBetween = (a, b) => Math.round((Date.parse(day(b) + 'T12:00:00Z') - Date.parse(day(a) + 'T12:00:00Z')) / 864e5);
export const datesOf = s => String(s || '').split(',').map(x => x.trim()).filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x));
const lower = s => String(s || '').trim().toLowerCase();

// The year's themes, stored one per line as "Title | Question"
export const parseThemes = s => String(s || '').split('\n').map(l => l.split('|').map(x => x.trim())).filter(([t]) => t).map(([title, question = '']) => ({ title, question }));
export const linesOf = s => String(s || '').split('\n').map(x => x.trim()).filter(Boolean);

// The plan's sessions, from the Master Schedule: its lectures (track, year), and its Meditation Mondays split into the core Mondays up to
// core_until and the guest sit (the fourth Monday of each month)
export function planSessions(plan, cal) {
  const year = String(plan.year || ''), live = e => e.sched_id && !/cancel/i.test(e.status || '') && String(e.date).startsWith(year);
  const lectures = cal.filter(e => live(e) && String(e.track).toUpperCase() === String(plan.lecture_track || 'WSML').toUpperCase()).sort((a, b) => a.date.localeCompare(b.date));
  const mondays = cal.filter(e => live(e) && String(e.track).toUpperCase() === String(plan.mm_track || 'MM').toUpperCase()).sort((a, b) => a.date.localeCompare(b.date));
  const fourth = d => { const n = Number(day(d).slice(8, 10)); return n >= 22 && n <= 28; };
  const until = plan.core_until || `${year}-03-31`;
  return { lectures, mondays, core: mondays.filter(m => !fourth(m.date) && m.date <= until), guest: mondays.filter(m => fourth(m.date)) };
}

// Where one invitation stands. today: YYYY-MM-DD. → { state, word, due }
//   reserve (not invited yet) · ready (draft waiting to be sent) · sent · nudge (due) · nudged · cutoff (passed with no reply) · replied · declined · skipped
export function standing(c, { offers = [], today, nudgeDays = 7, cutoffDays = 14 } = {}) {
  const replied = offers.some(o => o.candidate === c.id) || c.status === 'replied';
  if (c.status === 'declined') return { state: 'declined', word: 'Not this year' };
  if (c.status === 'skipped') return { state: 'skipped', word: 'Skipped' };
  if (replied) return { state: 'replied', word: 'Offered dates' };
  if (!c.sent_at) return c.status === 'ready' ? { state: 'ready', word: 'Draft ready' } : { state: 'reserve', word: 'Not invited yet' };
  const since = daysBetween(c.sent_at, today);
  if (since >= cutoffDays) return { state: 'cutoff', word: 'No reply by the cut-off', due: addDays(c.sent_at, cutoffDays) };
  if (!c.nudged_at && since >= nudgeDays) return { state: 'nudge', word: 'Nudge due', due: addDays(c.sent_at, nudgeDays) };
  return c.nudged_at ? { state: 'nudged', word: `Nudged, cut-off ${addDays(c.sent_at, cutoffDays)}`, due: addDays(c.sent_at, cutoffDays) } : { state: 'sent', word: `Invited, nudge ${addDays(c.sent_at, nudgeDays)}`, due: addDays(c.sent_at, nudgeDays) };
}

const live = p => p.status !== 'removed';
// The lecture board: one row per lecture, with who has offered it (their topic, their other dates) and who is placed
export function lectureBoard(plan, sessions, { candidates = [], offers = [], placements = [] } = {}) {
  const C = Object.fromEntries(candidates.map(c => [c.id, c]));
  const placed = placements.filter(p => live(p) && p.role === 'lecture');
  const takenBy = new Map(placed.map(p => [p.candidate, p]));
  const lecOffers = offers.filter(o => o.role === 'lecture' && C[o.candidate]);
  const themes = parseThemes(plan.themes);
  return sessions.lectures.map(s => {
    const p = placed.find(x => x.session === s.sched_id);
    const offered = lecOffers.filter(o => datesOf(o.dates).includes(s.date)).map(o => {
      const c = C[o.candidate], other = datesOf(o.dates).filter(d => d !== s.date), elsewhere = takenBy.get(o.candidate);
      return { offer: o.id, candidate: c.id, name: c.name, topic: o.own_title || o.topic || '', own: !!o.own_title, note: o.own_note || '', remark: o.note || '',
        other, placedElsewhere: elsewhere && elsewhere.session !== s.sched_id ? elsewhere.date : '' };
    });
    return { session: s.sched_id, date: s.date, title: s.public_title || '', placed: p ? { id: p.id, name: p.name, topic: p.topic, invite: p.invite, candidate: p.candidate } : null,
      offered, open: !p && offered.filter(o => !o.placedElsewhere).length === 0, themes };
  });
}
// Themes no offer has picked yet (worth mentioning in the next invitations)
export const unpickedThemes = (plan, offers) => { const taken = new Set(offers.map(o => lower(o.topic))); return parseThemes(plan.themes).filter(t => !taken.has(lower(t.title))); };

// Meditation Mondays: a suggested rota for the core Mondays. Each Monday goes to a core teacher who is free, the one with the fewest sits so
// far (then the one who led longest ago, then rank), so the sits spread evenly around everyone's away dates. A Monday already placed keeps
// its teacher. → [{ session, date, free: [ids], away: [ids], pick: id|'' , placed }]
export function suggestRota(sessions, { candidates = [], offers = [], placements = [] } = {}) {
  const core = candidates.filter(c => c.role === 'mm_core' && c.group === 'core' && !['declined', 'skipped'].includes(c.status)).sort((a, b) => Number(a.rank || 99) - Number(b.rank || 99));
  const away = id => offers.filter(o => o.role === 'mm_core' && o.candidate === id).flatMap(o => datesOf(o.dates));
  const answered = new Set(offers.filter(o => o.role === 'mm_core').map(o => o.candidate));
  const count = Object.fromEntries(core.map(c => [c.id, 0])), lastAt = Object.fromEntries(core.map(c => [c.id, -1]));
  return sessions.core.map((s, i) => {
    const placed = placements.find(p => live(p) && p.session === s.sched_id && p.role === 'mm_core');
    const free = core.filter(c => !away(c.id).includes(s.date)).map(c => c.id), off = core.filter(c => away(c.id).includes(s.date)).map(c => c.id);
    let pick = placed?.candidate || '';
    if (!pick && free.length) pick = [...free].sort((a, b) => count[a] - count[b] || lastAt[a] - lastAt[b] || 0)[0];
    if (pick && count[pick] !== undefined) { count[pick]++; lastAt[pick] = i; }
    return { session: s.sched_id, date: s.date, free, away: off, pick, placed: placed || null, unanswered: core.filter(c => !answered.has(c.id)).map(c => c.id) };
  });
}
// The guest sits: one row per fourth Monday, with who offered it, who is placed, and the fallback when nobody has offered
export function guestBoard(sessions, { candidates = [], offers = [], placements = [] } = {}) {
  const C = Object.fromEntries(candidates.map(c => [c.id, c]));
  const g = offers.filter(o => o.role === 'mm_guest' && C[o.candidate]);
  return sessions.guest.map(s => {
    const month = s.date.slice(0, 7);
    const p = placements.find(x => live(x) && x.role === 'mm_guest' && String(x.date).slice(0, 7) === month);
    const offered = g.filter(o => datesOf(o.dates).includes(s.date)).map(o => ({ offer: o.id, candidate: o.candidate, name: C[o.candidate].name, title: o.own_title || '',
      placedElsewhere: placements.some(x => live(x) && x.role === 'mm_guest' && x.candidate === o.candidate && String(x.date).slice(0, 7) !== month) }));
    const others = sessions.mondays.filter(m => m.date.slice(0, 7) === month && m.date !== s.date).map(m => ({ session: m.sched_id, date: m.date }));
    return { session: s.sched_id, date: s.date, month, placed: p || null, offered, others };
  });
}

// Which group is being invited now, and what comes next. A group is open once any of its people are ready or sent. The next group is due when
// the open group's cut-off (its last invitation + cutoffDays) has passed and some dates still have no offer. → { current, next, cutoff, due, openCount }
export function groupProgress(role, candidates, { offers = [], today, cutoffDays = 14, openCount = 0 } = {}) {
  const order = ORDER(role).filter(g => g !== 'bench'), mine = candidates.filter(c => c.role === role);
  const started = order.filter(g => mine.some(c => c.group === g && (c.status === 'ready' || c.sent_at || c.status === 'replied' || c.status === 'declined')));
  const current = started[started.length - 1] || '';
  const next = order[order.indexOf(current) + 1] || '';
  const sentIn = mine.filter(c => c.group === current && c.sent_at).map(c => day(c.sent_at)).sort();
  const cutoff = sentIn.length ? addDays(sentIn[sentIn.length - 1], cutoffDays) : '';
  const waiting = mine.filter(c => c.group === current && !['replied', 'declined', 'skipped'].includes(standing(c, { offers, today, cutoffDays }).state)
    && !['cutoff'].includes(standing(c, { offers, today, cutoffDays }).state)).length;
  const due = !!next && openCount > 0 && (!!cutoff && today >= cutoff || (sentIn.length > 0 && waiting === 0));
  return { current, next, cutoff, due, openCount };
}
// Who to invite from a group: its top-ranked people not yet invited, as many as there are dates with no offer (at least one)
export const pickNext = (role, group, candidates, n) => candidates.filter(c => c.role === role && c.group === group && !c.sent_at && !['ready', 'declined', 'skipped', 'replied'].includes(c.status))
  .sort((a, b) => Number(a.rank || 99) - Number(b.rank || 99)).slice(0, Math.max(1, n));

// This week's few steps for Today and the plan's header: each says what, why now, and where to do it
export function thisWeek(plan, { board = [], rota = [], guests = [], candidates = [], offers = [], today, lectureGroups, guestGroups } = {}) {
  const nd = Number(plan.nudge_days) || 7, cd = Number(plan.cutoff_days) || 14, S = c => standing(c, { offers, today, nudgeDays: nd, cutoffDays: cd }).state;
  const steps = [], base = `/ops/teachers?view=planning&plan=${encodeURIComponent(plan.id)}`;
  const ready = candidates.filter(c => S(c) === 'ready');
  if (ready.length) steps.push({ key: 'send', what: `Send ${ready.length} invitation${ready.length === 1 ? '' : 's'}`, why: `The drafts are ready, each with an opening line for you to edit: ${ready.slice(0, 4).map(c => c.name).join(', ')}${ready.length > 4 ? '…' : ''}.`, href: `${base}&tab=people&show=ready`, n: ready.length });
  const nudge = candidates.filter(c => S(c) === 'nudge');
  if (nudge.length) steps.push({ key: 'nudge', what: `Nudge ${nudge.map(c => c.name).join(', ')}`, why: `It has been ${nd} days with no reply. The short follow-up is drafted.`, href: `${base}&tab=people&show=nudge`, n: nudge.length });
  const early = board.filter(r => !r.placed && r.offered.some(o => !o.placedElsewhere));
  if (early.length) { const first3 = early.filter(r => r.date <= `${String(plan.year)}-03-31`); steps.push({ key: 'place', what: `Place the offers for ${early.length} lecture${early.length === 1 ? '' : 's'}`, why: first3.length ? 'Teachers have offered dates, including for January to March, the months that matter most.' : 'Teachers have chosen topics and dates. Decide who goes where.', href: `${base}&tab=lectures`, n: early.length }); }
  for (const [role, gp, label] of [['lecture', lectureGroups, 'lectures'], ['mm_guest', guestGroups, 'guest Meditation Mondays']]) {
    if (gp?.due) steps.push({ key: `next-${role}`, what: `Invite ${groupLabel(role, gp.next)} for ${label}`, why: `${groupLabel(role, gp.current)}'s cut-off has passed and ${gp.openCount} date${gp.openCount === 1 ? ' has' : 's have'} no offer yet.`, href: `${base}&tab=${role === 'lecture' ? 'lectures' : 'meditation'}`, n: gp.openCount });
  }
  const rotaToApprove = rota.filter(r => !r.placed && r.pick);
  if (rotaToApprove.length && rota.every(r => r.unanswered.length === 0)) steps.push({ key: 'rota', what: 'Approve the core Meditation Mondays rota', why: 'Every core teacher has sent the Mondays they can’t make. Ops has spread the sits around them.', href: `${base}&tab=meditation`, n: rotaToApprove.length });
  const guestToPlace = guests.filter(g => !g.placed && g.offered.some(o => !o.placedElsewhere));
  if (guestToPlace.length) steps.push({ key: 'guests', what: `Place ${guestToPlace.length} guest Meditation Monday${guestToPlace.length === 1 ? '' : 's'}`, why: 'Guest teachers have offered fourth Mondays.', href: `${base}&tab=meditation`, n: guestToPlace.length });
  const soon = board.filter(r => !r.placed && r.date >= today && daysBetween(today, r.date) <= 42);
  if (soon.length) steps.push({ key: 'soon', what: `${soon.length} lecture${soon.length === 1 ? '' : 's'} in the next six weeks still unplaced`, why: `The first is ${soon[0].date}. If nobody has offered it, ask someone from the bench.`, href: `${base}&tab=lectures`, n: soon.length, risk: true });
  return steps;
}
