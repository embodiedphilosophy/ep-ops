// Pages that stand for a whole strand of programs rather than one program (Jake, 10 Dec 2026): every Living Room Lecture shares
// embodiedphilosophy.com/living-room-lectures. Each lecture's card links to it and edits its words in place (no Build or Connect);
// the words are a "Site Landing Pages" row with the page's slug as its series, and the lectures on it are the sheet's own sessions.
import { SITE } from '../siteurl';
import { groupOf } from './programindex';

const PAGES = { lrl: { slug: 'living-room-lectures', series: 'living-room-lectures', path: '/living-room-lectures', name: 'Living Room Lectures', note: 'one page for every Living Room Lecture' } };
const withUrl = p => p && { ...p, url: `${SITE}${p.path}` };
export const sharedPageOf = r => { const g = r?.groups || (r ? [groupOf(r)] : []); const k = Object.keys(PAGES).find(x => g.includes(x)); return k ? withUrl(PAGES[k]) : null; };
export const sharedBySeries = s => withUrl(Object.values(PAGES).find(p => p.series === s));
