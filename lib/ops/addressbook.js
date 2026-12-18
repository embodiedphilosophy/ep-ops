// Program Design › Teachers (Jacob, 17 Dec 2026): the address book of everyone who has taught for EP (or been invited to), and each curriculum
// row's 1st, 2nd and 3rd choice of teacher. Pure helpers: the page reads the calendar, the website's Teachers tab and the invitations; the picks
// are saved on the program's entry in Ops (picks: { [slot]: [{ name, email, why, new }] }), a slot being a row's id or "rowId/moduleId".
const lower = s => String(s || '').trim().toLowerCase();
const clean = s => String(s || '').replace(/\s+/g, ' ').trim();
const isEmail = s => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(s || '').trim());
export const namesOf = s => String(s || '').split(/\s*(?:,|&|;|\band\b)\s*/i).map(clean).filter(n => n && n.length > 1 && !/^\[/.test(n) && !/^(tbd|tba|guest|various|staff)$/i.test(n));
const emailsOf = s => [...new Set(String(s || '').split(/[,;\s]+/).map(lower).filter(isEmail))];

// → [{ key, name, email, photo, last (date last taught, or ''), count (sessions taught), invited (an invitation's date), added (added by hand) }], by name
export function addressBook({ cal = [], site = [], invites = [], contacts = [], today = '' } = {}) {
  const book = new Map(), byName = new Map();
  const get = (name, email) => {
    const n = clean(name), e = lower(email);
    let p = (e && book.get(e)) || (n && byName.get(lower(n)));
    if (!p) { p = { key: e || `name:${lower(n)}`, name: n, email: e, photo: '', last: '', count: 0, invited: '', added: '' }; book.set(p.key, p); }
    if (e && !p.email) { book.delete(p.key); p.key = e; p.email = e; book.set(e, p); }
    if (n && !p.name) p.name = n;
    if (n) byName.set(lower(n), p);
    return p;
  };
  for (const e of cal) {
    if (!e.date || /cancel/i.test(e.status || '') || (today && e.date > today)) continue;
    const names = namesOf(e.teachers), ems = emailsOf(e.teacher_host_emails);
    const pairs = names.length === ems.length ? names.map((n, i) => [n, ems[i]]) : [...names.map(n => [n, '']), ...(names.length ? [] : ems.map(m => ['', m]))];
    for (const [n, m] of pairs) { const p = get(n, m); p.count++; if (e.date > p.last) p.last = e.date; }
  }
  for (const t of site) if (t.name) { const p = get(t.name, t.email); if (!p.photo) p.photo = t.photo_url || ''; }
  for (const c of contacts) if (c.name && c.email) { const p = get(c.name, c.email); if (!p.added) p.added = String(c.added_at || '').slice(0, 10); } // added by hand
  for (const i of invites) if (i.email && i.source !== 'onboarding' && !['cancelled', 'draft', 'held'].includes(i.status)) { const p = get(i.name, i.email); const d = String(i.created_at || '').slice(0, 10); if (d > p.invited) p.invited = d; }
  return [...book.values()].filter(p => p.name).sort((a, b) => a.name.localeCompare(b.name));
}

// The slots a program's curriculum offers: each row, and each module of a course
export function slotsOf(rows) {
  return rows.flatMap(r => [{ slot: r.id, row: r, module: null }, ...(r.type === 'course' ? r.modules.map((m, i) => ({ slot: `${r.id}/${m.id}`, row: r, module: { ...m, n: i + 1 } })) : [])]);
}

// Check picks before saving: up to three a slot, a name each, a valid email for anyone new (and for anyone at all when given)
export function picksChanges(picks, rows) {
  if (!picks || typeof picks !== 'object' || Array.isArray(picks)) return { error: 'The picks need a list.' };
  const slots = new Set(slotsOf(rows).map(s => s.slot)), out = {};
  for (const [slot, list] of Object.entries(picks)) {
    if (!slots.has(slot)) continue; // a row that has since been removed
    const ps = (Array.isArray(list) ? list : []).slice(0, 3).map(p => ({ name: clean(p?.name).slice(0, 120), email: lower(p?.email).slice(0, 160), why: clean(p?.why).slice(0, 300), new: !!p?.new }));
    for (const [i, p] of ps.entries()) {
      if (!p.name && !p.email) continue;
      if (!p.name) return { error: `Choice ${i + 1}: add their name.` };
      if (p.email && !isEmail(p.email)) return { error: `${p.name}: that email doesn’t look right.` };
      if (p.new && !p.email) return { error: `${p.name} is new to the address book: add their email.` };
    }
    const kept = ps.map(p => (p.name ? p : null));
    while (kept.length && !kept.at(-1)) kept.pop();
    if (kept.length) out[slot] = kept.map(p => p || { name: '', email: '', why: '', new: false });
  }
  return { picks: out };
}
