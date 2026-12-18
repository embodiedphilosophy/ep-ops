// Launches (Teachers & Email, phase 4a): a launch groups everything around one moment (an enrolment, a festival, an offer):
// its emails, social posts, landing page and tasks, from a playbook of steps counted from key dates.
// Tabs on EP-Programming-Calendar, made on first use: "Launches" and "Playbooks".
import { readPlain, addPlain, addPlainRows, updatePlain, createTab, ensureColumns } from './store';

export const LAUNCH_COLS = ['id', 'name', 'event_id', 'kind', 'status', 'playbook_id', 'dates_json', 'steps_json', 'audience_json', 'landing_url', 'tag_name', 'notes', 'created_by', 'updated_by', 'updated_at', 'ad_campaigns'];
export const PLAYBOOK_COLS = ['id', 'name', 'about', 'anchors_json', 'steps_json'];
// A launch someone started in the wizard and saved to finish later (Jake, Dec 2026): the wizard's answers as they were,
// shared with the team. status: Draft → Created (when the launch is made from it) or Discarded. Rows are never deleted.
export const DRAFT_COLS = ['id', 'name', 'event_id', 'program', 'step', 'status', 'data_json', 'created_by', 'updated_by', 'updated_at'];
const T = { Launches: LAUNCH_COLS, Playbooks: PLAYBOOK_COLS, 'Launch Drafts': DRAFT_COLS };
export const LANES = [['email', 'Emails'], ['ads', 'Ads'], ['social', 'Social'], ['page', 'Landing page'], ['task', 'Tasks']];
// A launch's ads (Jake, 15 Dec 2026: launches set up before Ops had them, with ads already running): the names of its rows on the
// Ads Schedule tab (Campaigns › Ad calendar), kept in ad_campaigns, one per line. The ad calendar stays the one place campaigns are edited.
export const adNamesOf = v => String(v || '').split('\n').map(s => s.trim()).filter(Boolean);

// Steps count from key dates ("anchors"). A step may carry an exact date instead.
// The seven starting playbooks, one per kind of thing EP runs (Jacob's list, Dec 2026), in the order the picker shows them.
const e = (step, anchor, days, time = '09:00', extra = {}) => ({ type: 'email', step, anchor, days, time, ...extra });
const page = (anchor, days) => ({ type: 'page', step: 'Landing page is live', anchor, days });
const post = (step, anchor, days) => ({ type: 'social', step, anchor, days });
const task = (step, anchor, days) => ({ type: 'task', step, anchor, days });
export const SEED_PLAYBOOKS = [
  { id: 'PB-chitheads', name: 'CHITHEADS Live Interview', about: 'A short run-up to a live CHITHEADS conversation: one invitation, a post, and a reminder on the day.', anchors: [['event', 'The interview']],
    steps: [e('Live interview invitation', 'event', -7), post('Guest announcement post', 'event', -7), post('Tomorrow post', 'event', -1), e('Live today', 'event', 0, '08:00')] },
  { id: 'PB-lecture', name: 'One-off Lecture', about: 'Two emails and two posts around a single lecture.', anchors: [['event', 'The lecture']],
    steps: [page('event', -21), e('Promo #1', 'event', -14), post('Announcement post', 'event', -10), e('Promo #2', 'event', -3), post('Tomorrow post', 'event', -1)] },
  { id: 'PB-special', name: 'Special Event', about: 'A longer lead for a special event such as the Meditation Resolution or Navarātri.', anchors: [['event', 'First day']],
    steps: [page('event', -35), e('Save the date', 'event', -28), e('Promo #1', 'event', -14), post('Announcement post', 'event', -10), e('Promo #2', 'event', -5), post('Countdown posts', 'event', -5), e('Starts tomorrow', 'event', -1)] },
  { id: 'PB-course', name: 'Course', about: 'Three promo emails (from the teacher’s blurbs) and two posts, then the welcome.', anchors: [['event', 'First session']],
    steps: [task('Collect the teacher’s three promo blurbs', 'event', -35), page('event', -28), e('Promo #1', 'event', -21), post('Announcement post', 'event', -14), e('Promo #2', 'event', -7), e('Promo #3', 'event', -2), post('Tomorrow post', 'event', -1), e('Welcome', 'event', -1, '09:00', { audience: 'enrolled' })] },
  { id: 'PB-workshop', name: 'Weekend Workshop', about: 'A month’s run-up to a weekend workshop, then the welcome.', anchors: [['event', 'First day']],
    steps: [page('event', -28), e('Promo #1', 'event', -21), post('Announcement post', 'event', -14), e('Promo #2', 'event', -7), e('Last few places', 'event', -3), post('This weekend post', 'event', -2), e('Welcome', 'event', -1, '09:00', { audience: 'enrolled' }), task('Prepare the workshop materials', 'event', -7)] },
  { id: 'PB-wisdom', name: 'Wisdom School Launch', about: 'From launch day to the first session of a new Wisdom School pathway. Counted from two dates.', anchors: [['open', 'Launch day'], ['event', 'First session']],
    steps: [page('open', -7), e('Coming soon', 'open', -7), e('Now open', 'open', 0), post('Launch post', 'open', 0), e('Inside the pathway', 'open', 7), e('Starts this week', 'event', -3), post('Starts soon post', 'event', -2), e('Welcome', 'event', -1, '09:00', { audience: 'enrolled' })] },
  { id: 'PB-ss-term', name: 'Sādhana School Term', about: 'Doors open to doors close, then the welcome. Counted from three dates.', anchors: [['open', 'Doors open'], ['close', 'Doors close'], ['term', 'Term starts']],
    steps: [page('open', -14), e('Coming soon', 'open', -7), e('Doors open', 'open', 0), post('Doors open post', 'open', 0), e('A student’s story', 'open', 7), e('One week left', 'close', -7), post('Closing soon post', 'close', -2), e('Last three days', 'close', -3), e('Last day', 'close', 0), e('Welcome', 'term', -1, '09:00', { audience: 'enrolled' }), task('Prepare the welcome pack', 'term', -10)] },
];
// The first five starting playbooks (Event promo, Enrollment, Countdown to a day, Festival or season, Offer week). They stay in the
// Playbooks tab so launches made from them keep their link, but the picker no longer offers them.
export const RETIRED_PLAYBOOKS = ['PB-event', 'PB-enrol', 'PB-countdown', 'PB-festival', 'PB-offer'];
// Launches Jake listed that don't exist yet (the Practice Report isn't on Programming)
export const SUGGESTED = [
  { name: 'Practice Report', kind: 'Special Event', playbook_id: 'PB-special', dates: { event: '2026-12-07' }, note: 'Not on Programming yet' },
  { name: 'Meditation Resolution 2027', kind: 'Special Event', playbook_id: 'PB-special', dates: { event: '2027-01-01' }, match: /meditation resolution/i },
  { name: 'Enrollment · Winter 2027', kind: 'Sādhana School Term', playbook_id: 'PB-ss-term', dates: { open: '2027-01-06', close: '2027-01-26', term: '2027-01-27' } },
  { name: 'Vasanta Navarātri', kind: 'Special Event', playbook_id: 'PB-special', dates: { event: '2027-03-22' } },
  { name: 'Enrollment · Spring 2027', kind: 'Sādhana School Term', playbook_id: 'PB-ss-term', dates: { open: '2027-03-31' } },
];

let ready = {};
async function table(title, seed = []) {
  let t = await readPlain(title).catch(() => null); // fresh: these tables are small and a saved launch or playbook must show straight away
  if (!t) { await createTab(title, T[title], seed); t = await readPlain(title); }
  if (!ready[title]) { await ensureColumns(title, T[title]).catch(() => {}); ready[title] = true; }
  return t.rows;
}
const seedRow = p => ({ id: p.id, name: p.name, about: p.about, anchors_json: JSON.stringify(p.anchors), steps_json: JSON.stringify(p.steps) });
// A Playbooks tab made before the seven starting playbooks existed gets the missing ones added, once per server.
let topping = null;
// Each server has its own copy of this code, so two could add the same missing ones at once (Dec 2026: five run-ups appeared twice):
// it reads the tab fresh just before adding, and every read keeps only the first row of each id (the one edits always went to).
export const firstOfEach = rows => { const seen = new Set(); return rows.filter(r => { const id = r.values?.id; if (!id || seen.has(id)) return !id; seen.add(id); return true; }); };
async function playbookTable() {
  const rows = firstOfEach(await table('Playbooks', SEED_PLAYBOOKS.map(seedRow)));
  const missingIn = list => { const have = new Set(list.map(r => r.values.id)); return SEED_PLAYBOOKS.filter(p => !have.has(p.id)); };
  if (!missingIn(rows).length) return rows;
  topping ||= (async () => {
    const still = missingIn((await readPlain('Playbooks')).rows);
    if (still.length) await addPlainRows('Playbooks', still.map(seedRow), { who: 'dashboard', label: 'starting playbooks' });
  })().finally(() => { topping = null; });
  await topping;
  return firstOfEach((await readPlain('Playbooks')).rows);
}
const ORDER = SEED_PLAYBOOKS.map(p => p.id), rank = id => { const i = ORDER.indexOf(id); return i < 0 ? ORDER.length : i; };
// Every playbook (retired ones included, so an older launch still finds its own); the starting seven first, then ones saved from launches
export const playbookRows = async () => (await playbookTable()).map(r => ({ ...r.values, anchors: parse(r.values.anchors_json, []), steps: parse(r.values.steps_json, []), _row: r.row }))
  .sort((a, b) => rank(a.id) - rank(b.id) || a._row - b._row);
// The ones the launch wizard offers
export const activePlaybooks = rows => rows.filter(p => !RETIRED_PLAYBOOKS.includes(p.id));
export const launchRows = async () => (await table('Launches')).map(r => ({ ...r.values, dates: parse(r.values.dates_json, {}), steps: parse(r.values.steps_json, []), audience: parse(r.values.audience_json, { include: [], exclude: [] }), ads: adNamesOf(r.values.ad_campaigns), _row: r.row }));
export const parse = (s, d) => { try { const j = JSON.parse(s || ''); return j ?? d; } catch { return d; } };
const addDays = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

// The dated steps a playbook makes for the key dates given → [{ type, step, date, time, audience }] (steps with no key date are left out and named)
export function generate(playbook, dates) {
  const steps = [], missing = new Set();
  for (const s of playbook.steps) {
    const base = dates?.[s.anchor];
    const date = s.date || (/^\d{4}-\d{2}-\d{2}$/.test(base || '') ? addDays(base, s.days || 0) : '');
    if (!date) { missing.add(s.anchor); continue; }
    steps.push({ type: s.type, step: s.step, date, time: s.time || '09:00', audience: s.audience || 'main' });
  }
  return { steps: steps.sort((a, b) => a.date.localeCompare(b.date) || a.step.localeCompare(b.step)), missing: [...missing] };
}
export async function addLaunch(v, who) {
  const rows = await launchRows(), id = `L${String(Math.max(0, ...rows.map(r => Number(String(r.id).replace('L', '')) || 0)) + 1).padStart(3, '0')}`;
  await addPlain('Launches', { status: 'Planning', ...v, id, created_by: who, updated_by: who, updated_at: new Date().toISOString() }, { who });
  return id;
}
export async function saveLaunch(row, changes, before, who) {
  return updatePlain('Launches', row, { ...changes, updated_by: who, updated_at: new Date().toISOString() }, { before, who });
}
export const draftRows = async () => (await table('Launch Drafts')).map(r => ({ ...r.values, data: parse(r.values.data_json, {}), _row: r.row }));
// Save the wizard where it was. A new draft gets the next D### id; an existing one is overwritten (last save wins, like the wizard itself).
export async function saveDraft({ id, name, event_id, program, step, data }, who) {
  const v = { name: String(name || 'Untitled launch').slice(0, 120), event_id: String(event_id || '').toUpperCase(), program: String(program || '').slice(0, 200), step: String(step || 1), status: 'Draft', data_json: JSON.stringify(data || {}), updated_by: who, updated_at: new Date().toISOString() };
  if (v.data_json.length > 45000) throw new Error('This launch is too big to save as a draft');
  const rows = await draftRows(), cur = id && rows.find(r => r.id === id && r.status === 'Draft');
  if (cur) { await updatePlain('Launch Drafts', cur._row, v, { who }); return id; }
  const nid = `D${String(Math.max(0, ...rows.map(r => Number(String(r.id).replace('D', '')) || 0)) + 1).padStart(3, '0')}`;
  await addPlain('Launch Drafts', { ...v, id: nid, created_by: who }, { who });
  return nid;
}
export async function closeDraft(id, status, who) {
  const cur = (await draftRows()).find(r => r.id === id); if (!cur || cur.status !== 'Draft') return false;
  await updatePlain('Launch Drafts', cur._row, { status, updated_by: who, updated_at: new Date().toISOString() }, { who }); return true;
}
export async function addPlaybook(p, who) { await playbookTable(); return addPlain('Playbooks', seedRow(p), { who }); }
