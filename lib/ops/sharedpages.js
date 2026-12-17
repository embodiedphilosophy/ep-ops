// Pages that stand for a whole strand of programs rather than one program (Jake, 10 Dec 2026): every Living Room Lecture shares
// embodiedphilosophy.com/living-room-lectures, and Wisdom School's monthly lectures and workshops share /wisdom-school (its learning
// pathways can have pages of their own, so they keep Build and Connect). Each lecture's card links to it and edits its words in place (no Build or Connect);
// the words are a "Site Landing Pages" row with the page's slug as its series, and the lectures on it are the sheet's own sessions.
import { SITE } from '../siteurl';
import { groupOf } from './programindex';
import { wsKind } from './programoutline';

const PAGES = {
  lrl: { slug: 'living-room-lectures', series: 'living-room-lectures', path: '/living-room-lectures', name: 'Living Room Lectures', note: 'one page for every Living Room Lecture' },
  wisdom: { slug: 'wisdom-school', series: 'wisdom-school', path: '/wisdom-school', name: 'Wisdom School', note: 'the Wisdom School page, shared by its lectures and workshops', only: r => wsKind(r) !== 'pathway' },
};
const withUrl = p => p && { ...p, url: `${SITE}${p.path}` };
export const sharedPageOf = r => { const g = r?.groups || (r ? [groupOf(r)] : []); const k = Object.keys(PAGES).find(x => g.includes(x) && (!PAGES[x].only || PAGES[x].only(r))); return k ? withUrl(PAGES[k]) : null; };
export const sharedBySeries = s => withUrl(Object.values(PAGES).find(p => p.series === s));
// A program with no sessions of its own that stands for a strand (Wisdom School 2027): its shared page, from its title
export const sharedPageForTitle = title => (/wisdom\s*school/i.test(String(title || '')) ? withUrl(PAGES.wisdom) : null);
// The address a lecture's ad opens: the shared page, leading with that lecture (ep-website lib/upnext.js slugify and matchEvent)
export const eventLinkOf = (page, title) => `${page.url}?event=${String(title || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}`;
