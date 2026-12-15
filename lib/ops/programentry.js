// Every program has its Course Library entry from the start (Dec 15 2026, Jake): made when the program is created in Program Design,
// so building the program fills it in, and Push to Circle builds its home from it. Older programs get one from their page.
import { getOffering, listOfferings, saveOffering } from './offerings';
import { blankOffering, programmeForTrack, slugify } from './library';

// The program's entry: one already tied to its series (or with its series as id), else a new draft
export async function entryFor(series) {
  const key = String(series || '').trim().toLowerCase();
  if (!key) return null;
  return (await getOffering(key)) || (await listOfferings()).find(o => String(o.series || '').toLowerCase() === key) || null;
}
export async function ensureEntry({ series, title, track = '', teachers = '', start = '' }, who = 'dashboard') {
  const key = String(series || '').trim().toLowerCase();
  if (!key) throw new Error('Which program?');
  const have = await entryFor(key);
  if (have) return { offering: have, made: false };
  const id = slugify(key) || key;
  const o = blankOffering({
    offering_id: id, series: key, title: String(title || '').trim(), programme: programmeForTrack(track), next_date: /^\d{4}-\d{2}-\d{2}$/.test(start) ? start : '',
    teachers: String(teachers || '').split(',').map(n => n.trim()).filter(Boolean).map(name => ({ name, role: '', bio: '', photo: '' })),
    found_at: new Date().toISOString(), onboarding_source: '', status: 'draft',
    history: [{ at: new Date().toISOString(), who, what: 'Made with the program in Program Design' }],
  });
  return { offering: await saveOffering(o), made: true };
}
