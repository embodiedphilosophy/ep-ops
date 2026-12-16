// Categories: the kind of program something is (Special Events, Wisdom School, Living Room Lectures, or one you add). Saved in Ops only, per program or
// event, and used for the labels and groups in Program Design and the Master Schedule. The sheet's Parent Program column is not written, so the website
// is unaffected. Pure helpers; the store is in offerings.js.
import { GROUPS, groupOf, groupsOf } from './programindex';

export const BUILTIN = GROUPS.filter(g => g[0] !== 'all');
export const catIdFor = label => `c-${String(label || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)}`;
export const allCategories = (custom = []) => [...BUILTIN, ...custom];
export const categoryLabel = (id, custom = []) => (allCategories(custom).find(x => x[0] === id) || [])[1] || '';

// A row's group: the category set in Ops, else the one guessed from its track and titles
export const groupFor = (row, by) => by.get(row.key) || groupOf(row);
export const groupsFor = (row, by) => (by.get(row.key) ? [by.get(row.key)] : groupsOf(row));
