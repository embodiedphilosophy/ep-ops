// The ads schedule: every paid Meta campaign, from the "Ads Schedule" tab of EP-Programming-Calendar.
// Pure rules only (no network), so scripts/ops-test/ads-schedule.mjs can test them. Edits go through
// /api/ops/site (lib/ops/store.js), which logs every change on the Change Log tab.
export const AD_KINDS = [
  ['pwyc', 'Pay-what-you-can course'], ['wisdom', 'Wisdom School lecture'], ['pass', 'Meditation Pass'],
  ['resolution', 'Meditation Resolution'], ['quiz', 'Practice quiz'], ['enrolment', 'Term enrolment'],
  ['retreat', 'Retreat'], ['event', 'Event'], ['retarget', 'Retargeting'], ['other', 'Other'],
];
export const AD_GOALS = ['Sales', 'Lead', 'Registrations', 'Drop-ins and trials'];
export const AD_STATUSES = ['planned', 'built', 'running', 'ended', 'stopped'];
export const AD_COLUMNS = ['campaign', 'kind', 'goal', 'starts', 'ends', 'feeds', 'slug', 'landing', 'meta_campaign_id', 'status', 'started', 'proposed', 'note'];
export const kindLabel = k => (AD_KINDS.find(([v]) => v === k) || [, k || 'Other'])[1];
// The kind as a known key, for its colour and step in (ads.css .k-<kind>): anything unknown is 'other'
export const kindKey = k => { const v = String(k || '').trim().toLowerCase(); return AD_KINDS.some(([x]) => x === v) ? v : 'other'; };
// The key on Ads › Calendar: the kinds that have their own colour, in the order they step in on the list
export const KEY_KINDS = ['pwyc', 'wisdom', 'pass', 'resolution', 'quiz', 'enrolment', 'retreat', 'event'];

// Lanes on the timeline, in order
export const LANES = [
  ['Courses (pay what you can)', ['pwyc']], ['Wisdom School', ['wisdom']], ['Meditation Pass', ['pass']],
  ['Meditation Resolution and quiz', ['resolution', 'quiz']], ['Enrolments, events and retreats', ['enrolment', 'retreat', 'event', 'retarget', 'other']],
];

const day = s => (/^\d{4}-\d{2}-\d{2}$/.test(String(s || '').trim()) ? String(s).trim() : '');
const ms = d => Date.parse(d + 'T00:00:00Z');
export const isYes = v => /^(yes|true)$/i.test(String(v || '').trim());

// A sheet row → a campaign. A blank start means "already running"; a blank end means evergreen.
export function toCampaign(values, row) {
  return {
    row, campaign: String(values.campaign || '').trim(), kind: String(values.kind || 'other').trim().toLowerCase(), goal: values.goal || '',
    starts: day(values.starts), ends: day(values.ends), feeds: values.feeds || '', slug: values.slug || '', landing: String(values.landing || '').trim(), started: values.started || '', metaId: values.meta_campaign_id || '',
    status: String(values.status || 'planned').trim().toLowerCase(), proposed: isYes(values.proposed), note: values.note || '',
  };
}

// → an error in plain words, or ''. `v` is the whole row as it will be saved.
export function checkCampaign(v) {
  const s = day(v.starts), e = day(v.ends);
  if (v.starts && !s) return { starts: 'A date like 2027-01-10' };
  if (v.ends && !e) return { ends: 'A date like 2027-01-23' };
  if (s && e && e < s) return { ends: 'The end can’t be before the start' };
  if (!s && String(v.status || 'planned') === 'planned' && v.campaign) return { starts: 'A campaign that hasn’t started needs a start date' };
  return null;
}

// Lanes with bars positioned over [from, to] (YYYY-MM-DD), as percentages. A blank start begins at the left edge, a blank end runs to the right.
export function timeline(rows, from, to, today) {
  const a = ms(from), b = ms(to), span = b - a;
  const pct = d => Math.max(0, Math.min(100, ((ms(d) - a) / span) * 100));
  const items = rows.map(r => toCampaign(r.values || r, r.row)).filter(c => c.campaign && (c.starts || c.ends || c.status === 'running')
    && (!c.ends || c.ends >= from) && (!c.starts || c.starts <= to));
  return {
    today: today >= from && today <= to ? pct(today) : null,
    months: monthsOf(from, to).map(m => ({ ...m, left: pct(m.start) })),
    lanes: LANES.map(([name, kinds]) => {
      // Bars that overlap in time go on separate rows of the lane
      const ends = [];
      const bars = items.filter(c => kinds.includes(c.kind)).sort((x, y) => (x.starts || '').localeCompare(y.starts || ''))
        .map(c => { const l = c.starts ? pct(c.starts) : 0, r = c.ends ? Math.min(100, pct(c.ends) + 100 / (span / 864e5)) : 100;
          let line = ends.findIndex(e => e <= l + 0.001); if (line < 0) line = ends.length; ends[line] = r;
          return { ...c, left: l, width: Math.max(1.2, r - l), open: !c.starts || !c.ends, line }; });
      return { name, lines: ends.length, bars };
    }).filter(l => l.bars.length),
  };
}
function monthsOf(from, to) {
  const out = []; let [y, m] = from.split('-').map(Number);
  for (;;) { const start = `${y}-${String(m).padStart(2, '0')}-01`; if (start > to) break;
    out.push({ start: start < from ? from : start, name: new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }) });
    if (++m > 12) { m = 1; y++; } }
  return out;
}
