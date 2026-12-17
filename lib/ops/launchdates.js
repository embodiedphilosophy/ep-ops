// A program's launch dates, worked out from its start date (Jacob, 17 Dec 2026): the Weekly Scaffolding newsletter starts telling people
// 2 months before, ads and emails 3 weeks before, and never less than 2 weeks before. Either can be moved by hand; blank means the default. Pure.
export const NEWSLETTER_MONTHS = 2, ADS_DAYS = 21, ADS_MIN_DAYS = 14;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const minusMonths = (d, n) => { const x = new Date(`${d}T12:00:00Z`), day = x.getUTCDate(); x.setUTCDate(1); x.setUTCMonth(x.getUTCMonth() - n); x.setUTCDate(Math.min(day, new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate())); return x.toISOString().slice(0, 10); };
export const daysBefore = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5);

// → { start, newsletter, ads, newsletterDefault, adsDefault, latestAds } ('' where there's no start date)
export function launchesOf({ start_date = '', launch_newsletter = '', launch_ads = '' } = {}) {
  if (!DATE.test(start_date)) return { start: '', newsletter: '', ads: '', newsletterDefault: '', adsDefault: '', latestAds: '' };
  const newsletterDefault = minusMonths(start_date, NEWSLETTER_MONTHS), adsDefault = addDays(start_date, -ADS_DAYS), latestAds = addDays(start_date, -ADS_MIN_DAYS);
  return { start: start_date, newsletter: DATE.test(launch_newsletter) ? launch_newsletter : newsletterDefault, ads: DATE.test(launch_ads) ? launch_ads : adsDefault, newsletterDefault, adsDefault, latestAds };
}
// Check a save: the start date, and any launch date moved by hand. → { error } or { start_date, launch_newsletter, launch_ads, launch_date }
export function datesChanges({ start_date = '', launch_newsletter = '', launch_ads = '' }) {
  const S = String(start_date || '').trim(), N = String(launch_newsletter || '').trim(), A = String(launch_ads || '').trim();
  if ([S, N, A].some(d => d && !DATE.test(d))) return { error: 'Pick a date.' };
  if (!S && (N || A)) return { error: 'Choose the start date first: the launch dates are worked out from it.' };
  if (!S) return { start_date: '', launch_newsletter: '', launch_ads: '', launch_date: '' };
  const l = launchesOf({ start_date: S, launch_newsletter: N, launch_ads: A });
  if (l.ads > l.latestAds) return { error: `Ads and emails need to start at least ${ADS_MIN_DAYS} days before: by ${l.latestAds}.` };
  if (l.newsletter >= S) return { error: 'The newsletter has to start before the program does.' };
  // launch_date (what the calendars show as the launch) is when ads and emails begin
  return { start_date: S, launch_newsletter: N === l.newsletterDefault ? '' : N, launch_ads: A === l.adsDefault ? '' : A, launch_date: l.ads };
}
