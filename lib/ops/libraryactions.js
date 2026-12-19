import { getOffering, saveOffering, setAccess, listOfferings } from './offerings';
import { blankOffering, slugify, canPublish, checklist, circleSnapshot, onboardingSnapshot, PROGRAMMES, ACCESS, KINDS, FORMATS, DEPTHS, TOPICS, LIBRARY_SHOW, LIBRARY_LEVELS, LIBRARY_ACCESS, CIRCLE_HOMES, suggestSorting, OLD_HEADING } from './library';
import { planMove, applyMove } from './librarymove';
import { readPlain } from './store';
import { listSpaces } from '../circle';
import { prefill, onboardingContext } from './libraryprefill';
import { applyPrefill } from './librarysync';
import { catalogRow, writeCatalog, writeCatalogMany, writeTopicOrder, readTopicOrder, revalidateCourses } from './catalog';
import { circleGet, circleConfigured } from '../circle';

// The things staff can do to an offering from the Course Library desk. Each returns { offering, note? } or throws
// an Error whose message is written for staff. Nothing here writes to Circle.
const oneOf = (v, list) => (list.includes(v) ? v : '');
const text = (v, n = 4000) => String(v ?? '').slice(0, n);
const lines = v => (Array.isArray(v) ? v : String(v ?? '').split(/\r?\n/)).map(x => String(x).trim()).filter(Boolean).slice(0, 40);

// Only these fields can be changed from the form. Circle's own fields (price, checkout link, Circle status) are not here on
// purpose: staff change them in Circle. The title is set here since Dec 15 2026.
export function cleanChanges(c = {}) {
  const out = {};
  if ('programme' in c) out.programme = oneOf(c.programme, PROGRAMMES.map(p => p[0]));
  if ('access' in c) out.access = oneOf(c.access, ACCESS.map(p => p[0]));
  if ('requires' in c) out.requires = oneOf(c.requires, ['', 'year_long']);
  if ('unlock_note' in c) out.unlock_note = text(c.unlock_note, 300);
  if ('card_label' in c) out.card_label = text(c.card_label, 60);
  if ('kind' in c) out.kind = oneOf(c.kind, KINDS);
  if ('format' in c) out.format = oneOf(c.format, FORMATS);
  if ('depth' in c) out.depth = oneOf(c.depth, DEPTHS);
  if ('topics' in c) out.topics = (c.topics || []).filter(t => TOPICS.includes(t));
  if ('length' in c) out.length = text(c.length, 80);
  if ('next_date' in c) out.next_date = /^\d{4}-\d{2}-\d{2}$/.test(c.next_date) ? c.next_date : '';
  if ('next_session' in c) out.next_session = text(c.next_session, 200);
  if ('ce_hours' in c) out.ce_hours = text(c.ce_hours, 10).replace(/[^0-9.]/g, '');
  if ('description' in c) out.description = text(c.description);
  if ('included' in c) out.included = lines(c.included);
  if ('sessions' in c) out.sessions = (c.sessions || []).slice(0, 60).map(s => ({ id: text(s.id, 20), date: text(s.date, 10), time: text(s.time, 20), title: text(s.title, 200), teacher: text(s.teacher, 120) }));
  if ('teachers' in c) out.teachers = (c.teachers || []).slice(0, 12).map(t => ({ name: text(t.name, 120), role: text(t.role, 120), bio: text(t.bio, 2000), photo: text(t.photo, 500), email: text(t.email, 120) }));
  if ('cover_override' in c) out.cover_override = /^(https:\/\/|\/)/.test(c.cover_override) ? text(c.cover_override, 600) : '';
  if ('price_label' in c && c.manual_price) out.price_label = text(c.price_label, 80);
  if ('checkout_url' in c && c.manual_price) out.checkout_url = /^https:\/\//.test(c.checkout_url) ? text(c.checkout_url, 600) : '';
  for (const k of ['promise', 'live_label', 'when_label', 'sort_order', 'pwyc_amounts']) if (k in c) out[k] = text(c[k], k === 'promise' ? 300 : 80);
  if ('director_email' in c) out.director_email = text(c.director_email, 120).toLowerCase();
  // Set here and sent to Circle by Push to Circle (Dec 15 2026); was Circle's
  if ('title' in c) { const t = text(c.title, 200).trim(); if (t) out.title = t; }
  if ('circle_home' in c) out.circle_home = oneOf(c.circle_home, CIRCLE_HOMES.map(h => h[0]));
  // The member Library (Dec 15 2026)
  if ('library' in c) out.library = oneOf(c.library, LIBRARY_SHOW.map(p => p[0]));
  for (const k of ['library_topic', 'library_topic_2', 'library_label']) if (k in c) out[k] = text(c[k], 80).trim();
  if ('library_level' in c) out.library_level = oneOf(c.library_level, LIBRARY_LEVELS);
  if ('library_note' in c) out.library_note = text(c.library_note, 300);
  if ('library_url' in c) out.library_url = /^https:\/\//.test(c.library_url || '') ? text(c.library_url, 600) : '';
  if ('library_access' in c) out.library_access = oneOf(c.library_access, LIBRARY_ACCESS.map(p => p[0]));
  return out;
}

const log = (o, who, what) => { o.history = [{ at: new Date().toISOString(), who, what }, ...(o.history || [])].slice(0, 30); };
const need = async id => { const o = await getOffering(id); if (!o) throw new Error('That item isn’t in the Course Library any more. Check Circle again.'); return o; };

export async function save(id, changes, who) {
  const o = await need(id);
  Object.assign(o, cleanChanges(changes));
  for (const k of Object.keys(changes)) if (o.sources[k]) delete o.sources[k];
  log(o, who, 'Saved changes');
  return { offering: await saveOffering(o) };
}
export async function skip(id, who, undo = false) {
  const o = await need(id); o.skipped = !undo; log(o, who, undo ? 'Brought back from Skipped' : 'Skipped');
  return { offering: await saveOffering(o) };
}
export async function link(id, onboardingId, who) {
  const o = await need(id);
  if (!onboardingId) { o.onboarding_id = ''; o.onboarding_source = ''; o.faculty = []; o.onboarding_values = null; log(o, who, 'Unlinked from onboarding'); return { offering: await saveOffering(o) }; }
  const pf = await prefill(onboardingId);
  if (!pf) throw new Error('Couldn’t find that onboarding submission.');
  o.onboarding_id = onboardingId; o.onboarding_source = 'linked by staff';
  o.onboarding_values = null; // staff chose this: fill every empty field
  applyPrefill(o, pf);
  log(o, who, `Linked to onboarding “${pf.title || onboardingId}”`);
  return { offering: await saveOffering(o) };
}

async function freshFaculty(o) {
  if (!o.onboarding_id) return;
  const pf = await prefill(o.onboarding_id, { ctx: await onboardingContext() });
  if (pf) { o.faculty = pf.faculty; o.onboarding_values = { ...pf.values }; }
}

// Publish a new listing, or update a live one (Update also brings in onboarding edits for fields staff haven't changed)
export async function publish(id, who, { update = false } = {}) {
  const o = await need(id);
  const prevVals = o.published_snapshot?.onboarding;
  await freshFaculty(o);
  if (update && prevVals && o.onboarding_values) {
    // Bring in what teachers changed, but only for fields staff haven't edited since the last publish
    const latest = o.onboarding_values; o.onboarding_values = prevVals;
    applyPrefill(o, { values: latest, sources: {}, faculty: o.faculty });
  }
  if (!canPublish(o)) throw new Error('Not ready yet: ' + checklist(o).filter(c => c.required && !c.ok).map(c => c.label).join('; '));
  const now = new Date().toISOString();
  if (!o.published_at) o.published_at = now;
  const wasLive = o.status === 'published';
  const sheet = await writeCatalog(catalogRow({ ...o, status: 'published' }, 'published'));
  o.status = 'published'; o.skipped = false; o.auto_hidden = false;
  o.published_snapshot = { at: now, circle: circleSnapshot(o), onboarding: o.onboarding_values ? { ...o.onboarding_values } : onboardingSnapshot(o) };
  log(o, who, wasLive ? 'Updated listing' : 'Published');
  const saved = await saveOffering(o);
  const site = await revalidateCourses();
  return { offering: saved, note: site.note, sheetRow: sheet.row };
}
export async function unpublish(id, who) {
  const o = await need(id);
  await writeCatalog(catalogRow(o, 'unpublished'));
  o.status = 'unpublished'; log(o, who, 'Unpublished');
  const saved = await saveOffering(o);
  const site = await revalidateCourses();
  return { offering: saved, note: site.note };
}
// "Changed in Circle" is awareness only: mark it as seen without touching the site
export async function markSeen(id, who) {
  const o = await need(id);
  if (o.published_snapshot) o.published_snapshot = { ...o.published_snapshot, circle: circleSnapshot(o) };
  log(o, who, 'Marked Circle change as seen');
  return { offering: await saveOffering(o) };
}

export async function setMap(entry) {
  if (!entry.circle_id) throw new Error('Pick a paywall first');
  await setAccess({ circle_id: String(entry.circle_id), kind: entry.kind || 'paywall', title: text(entry.title, 200), access: oneOf(entry.access, ['', ...ACCESS.map(a => a[0])]), requires: oneOf(entry.requires, ['', 'year_long']), unlock_note: text(entry.unlock_note, 300) });
  return {};
}

// If Circle gives no course list, staff paste a Circle URL. We only check that it resolves.
export async function addByUrl(url, who) {
  if (!circleConfigured()) throw new Error('Circle isn’t connected on this deployment (CIRCLE_API_TOKEN).');
  const m = String(url).match(/circle\.so\/|embodiedphilosophy\.com|ss\.embodiedphilosophy/i) ? String(url).match(/\/(?:c|spaces?)\/([A-Za-z0-9_-]+)/) : null;
  if (!m) throw new Error('That doesn’t look like a Circle course link. Paste the address of the course in Circle.');
  const space = await circleGet(`/spaces/${encodeURIComponent(m[1])}`).catch(e => { throw new Error(e.status === 404 ? 'Circle doesn’t know that course. Check the link.' : `Couldn’t check Circle: ${e.message}`); });
  const s = space.space || space;
  const all = await listOfferings();
  if (all.find(o => String(o.circle_course_id) === String(s.id))) throw new Error('That course is already in the library.');
  const taken = new Set(all.map(o => o.offering_id));
  let base = slugify(s.name || s.title || m[1]) || 'offering', id = base, n = 2; while (taken.has(id)) id = `${base}-${n++}`;
  const o = blankOffering({ offering_id: id, circle_course_id: String(s.id), title: s.name || s.title || m[1], found_at: new Date().toISOString(), circle_status: 'published', cover_url: s.cover_image_url || '' });
  log(o, who, 'Added from a Circle link');
  return { offering: await saveOffering(o) };
}

// ---- The member Library (Dec 15 2026: the catalog is its one source) ----

// An item only in the member Library (a pathway, a season's space): made and put in the catalog straight away
export async function addLibraryItem(b, who) {
  const title = text(b.title, 200).trim();
  if (!title) throw new Error('Give it a title.');
  const all = await listOfferings();
  if (all.some(o => String(o.title).trim().toLowerCase() === title.toLowerCase())) throw new Error('Something with that title is already in the Course Library. Open it and set where it shows instead.');
  let id = slugify(title) || 'library-item', n = 2; const base = id;
  while (all.some(o => o.offering_id === id)) id = `${base}-${n++}`;
  const o = blankOffering({ offering_id: id, title, found_at: new Date().toISOString(), ...cleanChanges({ ...b, library: 'only' }),
    teachers: String(b.teachers || '').split(',').map(x => x.trim()).filter(Boolean).map(name => ({ name, role: '', bio: '', photo: '' })) });
  if (!canPublish(o)) throw new Error('Not ready yet: ' + checklist(o).filter(c => c.required && !c.ok).map(c => c.label).join('; '));
  o.status = 'published'; o.published_at = new Date().toISOString();
  await writeCatalog(catalogRow(o, 'published'));
  log(o, who, 'Added to the member Library');
  const saved = await saveOffering(o);
  const site = await revalidateCourses();
  return { offering: saved, note: `Added. It shows in the member Library in Circle. ${site.note}` };
}

// The order of the Library's topics (one per line, top first)
export async function getTopics() { return { topics: await readTopicOrder() }; }
export async function saveTopics(list) {
  const topics = [...new Set(lines(list).map(t => text(t, 80)))];
  await writeTopicOrder(topics);
  const site = await revalidateCourses();
  return { topics, note: `Saved. ${site.note}` };
}

// Move the two old sheets onto the catalog. apply: false shows the plan only; true writes it.
export async function moveOldLibrary({ apply = false } = {}, who) {
  const [items, topics, offerings, spaces] = await Promise.all([
    readPlain('Library Items').then(r => r.rows.map(x => x.values)).catch(() => []),
    readPlain('Library Topics').then(r => r.rows.map(x => x.values)).catch(() => []),
    listOfferings(),
    circleConfigured() ? listSpaces().catch(() => []) : Promise.resolve([]),
  ]);
  const plan = planMove({ items, topics, offerings, spaces });
  const summary = { from: { items: items.length, topics: topics.length, spaces: spaces.length, listings: offerings.length }, actions: plan.actions.map(a => ({ action: a.action, source: a.source, title: a.title, topic: a.changes.library_topic || '', id: a.id })), topics: plan.topics, unmatched: plan.unmatched };
  if (!apply) return { plan: summary };
  const byId = new Map(offerings.map(o => [o.offering_id, o]));
  const changed = plan.actions.map(a => { const o = applyMove(byId.get(a.id), a); if (!o.published_at && o.status === 'published') o.published_at = new Date().toISOString(); log(o, who, 'Brought into the member Library from the old sheets'); return o; });
  const sheet = await writeCatalogMany(changed.map(o => catalogRow(o, o.status === 'published' ? 'published' : o.status)));
  for (const o of changed) await saveOffering(o);
  // an order staff already saved is kept; topics it doesn't have go after it
  const had = await readTopicOrder();
  const order = had.length ? [...had, ...plan.topics.filter(t => !had.includes(t))] : plan.topics;
  if (order.length) await writeTopicOrder(order);
  const site = await revalidateCourses();
  return { plan: summary, done: true, note: `Moved ${changed.length} item${changed.length === 1 ? '' : 's'} (${sheet.created} new catalog row${sheet.created === 1 ? '' : 's'}) and set the topic order (${order.length}). ${site.note}` };
}

// Re-sort into the categories, kinds and topics of Dec 19 2026. look: a suggestion for every entry (nothing changes).
// apply: the rows staff checked, each { id, programme, kind, topics }; saved on the entry, and live cards rewritten on the website in one go.
export async function resortPlan() {
  const all = (await listOfferings()).filter(o => o.library !== 'only' || o.programme || o.kind);
  const rows = all.map(suggestSorting).sort((a, b) => (b.changed - a.changed) || a.title.localeCompare(b.title));
  return { rows, choices: { programmes: PROGRAMMES, kinds: KINDS, topics: TOPICS } };
}
export async function resortApply(list = [], who) {
  if (!Array.isArray(list) || !list.length) throw new Error('Tick at least one course to re-sort.');
  if (list.length > 300) throw new Error('That’s more than the library holds. Reload the page and try again.');
  const saved = [], live = [], skipped = [];
  for (const r of list) {
    const o = await getOffering(String(r.id || ''));
    if (!o) { skipped.push(r.id); continue; }
    const c = cleanChanges({ programme: r.programme, kind: r.kind, topics: r.topics });
    if (!c.programme || !c.kind) { skipped.push(o.title || r.id); continue; }
    // members' stars are keyed by the item's Library heading: one that came from the old category keeps it
    if (!o.library_key && !o.library_topic && c.programme !== o.programme && OLD_HEADING[o.programme]) o.library_key = OLD_HEADING[o.programme];
    Object.assign(o, c);
    for (const k of ['programme', 'kind', 'topics']) if (o.sources?.[k]) delete o.sources[k];
    log(o, who, `Re-sorted: ${PROGRAMMES.find(p => p[0] === c.programme)[1]} · ${c.kind}${c.topics.length ? ' · ' + c.topics.join(', ') : ''}`);
    saved.push(await saveOffering(o));
    if (o.status === 'published') live.push(o);
  }
  let note = '';
  if (live.length) { await writeCatalogMany(live.map(o => catalogRow(o, 'published'))); note = (await revalidateCourses()).note; }
  const n = saved.length;
  return { done: n, note: `Re-sorted ${n} course${n === 1 ? '' : 's'}${live.length ? ` (${live.length} live on the website, updated now)` : ''}.${skipped.length ? ` Left alone, because a category or kind was missing: ${skipped.join(', ')}.` : ''} ${note}`.trim() };
}
