// Social helpers shared by the calendar and the composer. Since Dec 16 2026 each day's post type comes from the painted feed's planner
// (lib/ops/feedplan.js), which replaced the preset week; what is left here: which posts count as scheduled, where a post opens, the
// course promo windows (now stories) and the post types made from the translations. Plain functions, no network.

const addD = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
// Ad campaigns that are a course or offer to promote (not retargeting, the quiz or "other")
const PROMO_KINDS = ['pwyc', 'wisdom', 'pass', 'resolution', 'enrolment', 'retreat', 'event'];
// A post that will go out (or has): saving a post schedules it, there is no approval step any more
export const SCHEDULED = ['Approved', 'Manual', 'Posted', 'Unconfirmed', 'Publishing'];

// Campaigns (toCampaign objects from the Ads Schedule) whose dates overlap the week starting `monday`: at most two
export function promosFor(monday, campaigns = []) {
  const sunday = addD(monday, 6);
  return campaigns.filter(c => c.campaign && PROMO_KINDS.includes(c.kind) && c.starts && c.ends && c.starts <= sunday && c.ends >= monday && c.status !== 'stopped')
    .sort((a, b) => a.starts.localeCompare(b.starts)).slice(0, 2);
}

// A This Week at EP post (the standing Sunday carousel) is built on its own page, not in the general composer
export const isThisWeekPost = p => p.template_id === 'thisweek' || /this week at ep/i.test(p.pillar || '');
// Where a post on the calendar opens: This Week at EP opens its builder for that Sunday, anything else the composer
export const postHref = p => isThisWeekPost(p) && /^\d{4}-\d{2}-\d{2}$/.test(p.publish_date || '') ? `/ops/publish?view=this-week&date=${p.publish_date}` : `/ops/publish?view=compose&row=${p._row}`;
// The post types made from the translations (search a concept, then a passage; the words are copied exactly)
export const TEXT_TYPES = ['Yoga concept', 'Carousel: storytelling', 'Sanskrit translation'];
