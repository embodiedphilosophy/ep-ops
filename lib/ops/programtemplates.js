// Program templates: the shape of a program saved once, so a new program can start from it (Program Design › Design a new program › Start from).
// A template carries the number of sessions and how often they meet, the time, the track, the module titles and descriptions, and the Foundation
// answers. It never carries dates, teachers, emails or links. A template can be a program made of parts: each part keeps its own shape and how
// many days after the program's start it begins. Pure helpers; the store is in offerings.js.
import { slugify } from './library';
import { foundationOf, foundationChanges } from './foundation';

const text = (v, n) => String(v ?? '').trim().slice(0, n);
const EVERY = ['weekly', 'biweekly', 'daily', 'monthly'];
const DAY = 864e5;

export const templateId = name => slugify(String(name || '').trim()) || '';

// How often a run of dates meets, from the gaps between them
export function everyOf(dates) {
  const d = [...new Set((dates || []).filter(Boolean))].sort();
  if (d.length < 2) return 'weekly';
  const gaps = d.slice(1).map((x, i) => Math.round((Date.parse(x) - Date.parse(d[i])) / DAY)).sort((a, b) => a - b);
  const g = gaps[Math.floor(gaps.length / 2)];
  return g <= 1 ? 'daily' : g >= 26 ? 'monthly' : g >= 12 ? 'biweekly' : 'weekly';
}

const modulesOf = list => (list || []).slice(0, 60).map(m => ({ title: text(m.title, 120), summary: text(m.summary, 600) }));

// A cleaned template from what was sent or read, or { error }
export function cleanTemplate(t) {
  const name = text(t?.name, 80);
  if (!name) return { error: 'Give the template a name.' };
  const id = templateId(name);
  if (!id) return { error: 'Use letters or numbers in the name.' };
  const parts = Array.isArray(t.parts) && t.parts.length ? t.parts.slice(0, 24).map(p => ({
    name: text(p.name, 80), offset_days: Math.max(0, Math.min(1500, Math.round(Number(p.offset_days) || 0))), count: Math.max(1, Math.min(60, Math.round(Number(p.count) || 1))),
    every: EVERY.includes(p.every) ? p.every : 'weekly', time: text(p.time, 40), modules: modulesOf(p.modules),
  })) : null;
  if (parts && parts.some(p => !p.name)) return { error: 'Each part needs a name.' };
  const f = foundationChanges(t.foundation || {});
  if (f.error) return { error: f.error };
  delete f.title;
  return {
    id, name, note: text(t.note, 300), track: text(t.track, 20).toUpperCase(), parent: text(t.parent, 60), time: text(t.time, 40),
    count: Math.max(1, Math.min(60, Math.round(Number(t.count) || 1))), every: EVERY.includes(t.every) ? t.every : 'weekly',
    modules: modulesOf(t.modules), foundation: f, parts, updated_at: t.updated_at || '',
  };
}

// The template a finished program makes. sessions: its sessions ({ date, values: { 'Module Title', Summary, Time } }, in date order), entry: its Course
// Library entry. For a program made of parts, pass parts: [{ title, sessions }] in date order and no sessions of its own.
export function templateFrom({ name, note = '', track = '', parent = '', sessions = [], entry = {}, parts = null }) {
  const f = { ...foundationOf(entry), opens: entry.opens || '', forget: entry.forget || [] };
  delete f.title; delete f.modules;
  const shape = ss => ({ count: ss.length || 1, every: everyOf(ss.map(s => s.date)), time: ss.map(s => s.values?.Time).find(Boolean) || '',
    modules: ss.map(s => ({ title: s.values?.['Module Title'] || '', summary: s.values?.Summary || '' })) });
  if (parts?.length) {
    const firsts = parts.map(p => p.sessions[0]?.date).filter(Boolean).sort(), base = firsts[0];
    return cleanTemplate({ name, note, track, parent, foundation: f, ...shape([]), parts: parts.map(p => ({
      name: p.title, offset_days: base && p.sessions[0] ? Math.round((Date.parse(p.sessions[0].date) - Date.parse(base)) / DAY) : 0, ...shape(p.sessions) })) });
  }
  return cleanTemplate({ name, note, track, parent, foundation: f, ...shape(sessions) });
}

// Where each part of a template begins, from the program's first date
export const partStarts = (t, start) => (t?.parts || []).map(p => ({ ...p, start: new Date(Date.parse(start) + p.offset_days * DAY).toISOString().slice(0, 10) }));

// One line for the form: "8 weekly sessions" or "4 parts"
export function describe(t) {
  if (t?.parts?.length) return `${t.parts.length} part${t.parts.length === 1 ? '' : 's'}: ${t.parts.map(p => p.name).join(', ')}`;
  const word = { weekly: 'weekly', biweekly: 'every other week', daily: 'daily', monthly: 'monthly' }[t?.every] || '';
  return `${t?.count || 0} ${word} session${t?.count === 1 ? '' : 's'}${t?.modules?.some(m => m.title) ? ', with module titles' : ''}`;
}
