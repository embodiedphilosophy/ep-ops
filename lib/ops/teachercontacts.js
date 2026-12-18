// Teachers added by hand (Jake, 18 Dec 2026): someone new can go into the address book with just a name and an email, before they have
// taught, been invited or made a profile. Added from Teacher Outreach › Address book, or as a new choice in Program Design › Teachers.
// Kept on the Teacher Contacts tab (made on first use) through store.js; the website never reads it.
import { addPlain, readPlain, createTab } from './store';

export const CONTACTS = 'Teacher Contacts';
const COLS = ['name', 'email', 'note', 'added_at', 'added_by'];
const lower = s => String(s || '').trim().toLowerCase();
const EMAIL = /^[^\s@,]+@[^\s@,]+\.[a-z]{2,}$/i;

// → [{ name, email, note, added_at, added_by }] ([] before the tab exists)
export async function loadContacts({ light = true } = {}) {
  const t = await readPlain(CONTACTS, { light }).catch(() => null);
  return (t?.rows || []).map(r => r.values).filter(c => c.name && c.email);
}

// Add one. A known email is left as it is (no error), so saving Program Design's choices twice adds nobody twice. → { added, name, email }
export async function addContact({ name, email, note = '' }, who) {
  const n = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 120), e = lower(email);
  if (n.length < 2) throw new Error('Their name, please');
  if (!EMAIL.test(e)) throw new Error('A valid email address, please');
  let t = await readPlain(CONTACTS, { light: false }).catch(() => null);
  if (!t) { await createTab(CONTACTS, COLS, [], { who }); t = { rows: [] }; }
  if (t.rows.some(r => lower(r.values.email) === e)) return { added: false, name: n, email: e };
  await addPlain(CONTACTS, { name: n, email: e, note: String(note || '').trim().slice(0, 300), added_at: new Date().toISOString(), added_by: who }, { who });
  try { (await import('./refresh')).refreshSite(); } catch (er) { console.error('Refresh after adding a teacher failed', er.message); }
  return { added: true, name: n, email: e };
}

// After Program Design's choices are saved: everyone marked new, with an email, goes into the address book (best effort)
export async function rememberNew(picks, who) {
  const seen = new Set();
  for (const p of Object.values(picks || {}).flat()) {
    if (!p?.new || !p.email || seen.has(lower(p.email))) continue;
    seen.add(lower(p.email));
    try { await addContact({ name: p.name, email: p.email, note: p.why }, who); } catch (e) { console.error('Adding a new teacher to the address book failed', e.message); }
  }
}
