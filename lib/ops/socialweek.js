// The preset social week (Dec 15 2026): seven posts, one a day, the same shape every week.
//   Monday     a yoga concept
//   Tuesday    the day's category, or a second promo when two campaigns overlap the week
//   Wednesday  a clip from a course session
//   Thursday   the day's category
//   Friday     a promo for the course whose ad window the week falls in (Ads Schedule), else the day's category
//   Saturday   the day's category
//   Sunday     This Week at EP (the standing carousel for the week after)
// Plain functions (no network), shared by the Social calendar and the tests. Posts are Weekly Plan values.
import { categoryFor, isPromo, weekdayOf } from './socialrules';
import { isFeed } from './socialengine';

const addD = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
// Ad campaigns that are a course or offer to promote (not retargeting, the quiz or "other")
const PROMO_KINDS = ['pwyc', 'wisdom', 'pass', 'resolution', 'enrolment', 'retreat', 'event'];
// A post that will go out (or has): saving a post schedules it, there is no approval step any more
export const SCHEDULED = ['Approved', 'Manual', 'Posted', 'Unconfirmed', 'Publishing'];
const gone = p => ['Deleted', 'Skip'].includes(p.status);

// The category set for this one week only (Day Categories rows with scope week_of), or ''
const monOf = d => addD(d, -((new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7));
export function categoryOnce(date, rows = []) {
  const wd = weekdayOf(date).toLowerCase(), wk = monOf(date);
  const r = rows.find(x => String(x.weekday || '').trim().toLowerCase() === wd && /week/i.test(x.scope || '') && String(x.week_of || '').slice(0, 10) === wk);
  return String(r?.category || '').trim();
}

// Campaigns (toCampaign objects from the Ads Schedule) whose dates overlap the week starting `monday`: at most two
export function promosFor(monday, campaigns = []) {
  const sunday = addD(monday, 6);
  return campaigns.filter(c => c.campaign && PROMO_KINDS.includes(c.kind) && c.starts && c.ends && c.starts <= sunday && c.ends >= monday && c.status !== 'stopped')
    .sort((a, b) => a.starts.localeCompare(b.starts)).slice(0, 2);
}

const SLOT = {
  concept: { label: 'Yoga concept', type: 'Yoga concept', kind: 'single', hint: 'One yoga concept, explained in the caption', fits: p => /concept/i.test(p.pillar || '') },
  clip: { label: 'Course clip', type: 'Teacher video', kind: 'reel', hint: 'A video clip from a course session', fits: p => p.media_kind === 'reel' || /teacher video|clip/i.test(p.pillar || '') },
  thisweek: { label: 'This Week at EP', type: 'This Week at EP', kind: 'carousel', hint: 'Next week’s sessions, built from the Master Schedule', fits: p => p.template_id === 'thisweek' || /this week at ep/i.test(p.pillar || '') },
};

// The week's seven slots: [{ date, key, label, type, kind, hint, required, campaign? }]
export function weekSlots(monday, { categories = [], campaigns = [] } = {}) {
  const promos = promosFor(monday, campaigns);
  const open = date => { const cat = categoryFor(date, categories); return { key: 'open', label: cat || 'Any post', type: cat, kind: /^carousel/i.test(cat || '') ? 'carousel' : 'single', hint: cat ? 'This day’s category' : 'Any kind of post', required: false }; };
  const promo = c => ({ key: 'promo', label: `${c.campaign} promo`, type: 'Past or upcoming course', kind: 'single', hint: `Its ad window runs to ${c.ends}`, required: true, campaign: c.campaign });
  // A preset day (Monday, Wednesday, Sunday) can be switched for one week: a "this week only" category replaces the preset that week
  const day = (i, slot) => { const date = addD(monday, i), once = slot.key !== 'open' && slot.key !== 'promo' && categoryOnce(date, categories);
    return once ? { date, ...open(date), switched: slot.label } : { date, ...slot }; };
  return [
    day(0, { key: 'concept', ...SLOT.concept, required: true }),
    day(1, promos[1] ? promo(promos[1]) : open(addD(monday, 1))),
    day(2, { key: 'clip', ...SLOT.clip, required: true }),
    day(3, open(addD(monday, 3))),
    day(4, promos[0] ? promo(promos[0]) : open(addD(monday, 4))),
    day(5, open(addD(monday, 5))),
    day(6, { key: 'thisweek', ...SLOT.thisweek, required: true }),
  ].map(({ fits, ...s }) => s);
}

// Does a post do what the slot asks?
export function fitsSlot(slot, p) {
  if (slot.key === 'promo') return isPromo(p) || (slot.campaign && String(p.caption || '').toLowerCase().includes(slot.campaign.toLowerCase()));
  return SLOT[slot.key] ? SLOT[slot.key].fits(p) : true;
}

// One day of the week, for the calendar:
//   state  done (a scheduled feed post) | unscheduled (a post that won't go out yet) | missing (nothing yet) | missed (day passed, nothing went out)
//   posts  that day's posts to show (pictures), soonest first
//   still  a required item the whole week still lacks, when this is its day (e.g. the week's post here isn't a course clip)
export function daySummary(slot, weekPosts, today) {
  const posts = weekPosts.filter(p => p.publish_date === slot.date && !gone(p) && isFeed(p));
  const sched = posts.filter(p => SCHEDULED.includes(p.status));
  const state = sched.length ? 'done' : posts.some(p => p.status !== 'Expired') && slot.date >= today ? 'unscheduled' : slot.date < today ? 'missed' : 'missing';
  const met = weekPosts.some(p => !gone(p) && SCHEDULED.includes(p.status) && fitsSlot(slot, p));
  return { state, posts, still: slot.required && !met && state === 'done' };
}

// "5 of 7 days ready" and the required items still missing this week
export function weekReady(slots, weekPosts, today) {
  const days = slots.map(s => daySummary(s, weekPosts, today));
  return { ready: days.filter(d => d.state === 'done').length, days };
}

// A This Week at EP post (the standing Sunday carousel) is built on its own page, not in the general composer
export const isThisWeekPost = p => p.template_id === 'thisweek' || /this week at ep/i.test(p.pillar || '');
// Where a post on the calendar opens: This Week at EP opens its builder for that Sunday, anything else the composer
export const postHref = p => isThisWeekPost(p) && /^\d{4}-\d{2}-\d{2}$/.test(p.publish_date || '') ? `/ops/publish?view=this-week&date=${p.publish_date}` : `/ops/publish?view=compose&row=${p._row}`;
// The post types made from the translations (search a concept, then a passage; the words are copied exactly)
export const TEXT_TYPES = ['Yoga concept', 'Carousel: storytelling', 'Sanskrit translation'];
