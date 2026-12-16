// The link in bio's grid and buttons (lib/ops/linkinbio.js): plain functions, no network. node scripts/ops-test/linkinbio.mjs
import { bioFeed, hrefOf, pictureOf, buttonsOf, cleanButtons, DEFAULT_BUTTONS, INSTAGRAM, SITE } from '../../lib/ops/linkinbio.js';
let bad = 0;
const t = (name, ok, extra = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ' ' + extra}`); if (!ok) bad++; };
const D = 'a'.repeat(28), E = 'b'.repeat(28), F = 'c'.repeat(28);
const posts = [
  { post_id: 'P1', publish_date: '2026-12-10', publish_time_ET: '11:00', status: 'Posted', image_url: `https://lh3.googleusercontent.com/d/${D}`, link: 'https://embodiedphilosophy.com/podcast', caption: 'Śabda\nmore' },
  { post_id: 'P2', publish_date: '2026-12-12', publish_time_ET: '11:00', status: 'Posted', media_kind: 'carousel', slides_json: JSON.stringify([{ kind: 'image', drive_file_id: E }]), linked_event: 'E047' },
  { post_id: 'P3', publish_date: '2026-12-13', status: 'Posted', media_kind: 'story', platforms: 'IG Story', image_url: `https://lh3.googleusercontent.com/d/${D}` },
  { post_id: 'P4', publish_date: '2026-12-14', status: 'Approved', image_url: `https://lh3.googleusercontent.com/d/${D}` },
  { post_id: 'P5', publish_date: '2026-12-11', publish_time_ET: '09:00', status: 'Manual', media_kind: 'reel', slides_json: JSON.stringify([{ kind: 'video', drive_file_id: F }]), image_id: 'IMG9', permalink: 'https://www.instagram.com/p/xyz/' },
  { post_id: 'P6', publish_date: '2026-12-15', status: 'Posted', template_id: 'thisweek', image_url: `https://lh3.googleusercontent.com/d/${D}` },
  { post_id: 'P7', publish_date: '2026-12-20', publish_time_ET: '11:00', status: 'Manual', image_url: `https://lh3.googleusercontent.com/d/${D}` },
];
const feed = bioFeed(posts, { events: { E047: { registration_url: 'https://embodiedphilosophy.com/lp/x' } }, library: { IMG9: { drive_file_id: F } }, now: '2026-12-16T12:00' });
t('only posts that went out to the feed, newest first', feed.map(p => p.id).join(',') === 'P2,P5,P1', feed.map(p => p.id).join(','));
t('a post’s own link wins', feed.find(p => p.id === 'P1').href === 'https://embodiedphilosophy.com/podcast');
t('a course post opens its registration page', feed.find(p => p.id === 'P2').href === 'https://embodiedphilosophy.com/lp/x');
t('otherwise the post on Instagram', feed.find(p => p.id === 'P5').href === 'https://www.instagram.com/p/xyz/');
t('…or the profile when there is no permalink', hrefOf({}) === INSTAGRAM);
t('a course without a registration link opens the events page', hrefOf({ linked_event: 'E1' }, { E1: {} }) === `${SITE}/events`);
t('a carousel shows its first slide; a Reel its cover', feed.find(p => p.id === 'P2').drive === E && feed.find(p => p.id === 'P5').drive === F);
t('pictureOf reads an lh3 link', pictureOf({ image_url: `https://lh3.googleusercontent.com/d/${D}=w400` }) === D);
t('the alt text is the caption’s first line', feed.find(p => p.id === 'P1').alt === 'Śabda');
t('no saved buttons: the starting ones', buttonsOf([]) === DEFAULT_BUTTONS);
t('saved buttons are read', buttonsOf([{ values: { setting: 'linkbio_buttons', value: JSON.stringify([{ label: 'Shop', url: 'https://x.com' }]) } }])[0].label === 'Shop');
t('a button without a full https link is dropped', cleanButtons([{ label: 'A', url: 'http://x' }, { label: '', url: 'https://x' }, { label: 'B', url: 'https://y' }]).length === 1);
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
