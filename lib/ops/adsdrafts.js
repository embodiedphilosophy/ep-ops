// Wisdom School campaign drafts. For each monthly lecture (track WSML on the Master Schedule), Ops makes that lecture's campaign draft from a
// template campaign, and a 7-day retargeting draft for the people who bought the drop-in.
//   campaign:     starts 14 days before the lecture, ends on the lecture day (the strategy doc's "ads run the two weeks before")
//   retargeting:  the 7 days after the lecture, for drop-in buyers, pointing at "join Wisdom School"
// Drafts are made `lead_days` (default 14) before the campaign starts, so there is time to look at the ads. A draft is a PAUSED copy in Meta (a dry
// run unless META_ADS_LIVE=live) and a row on the Ads Schedule with status "planned"; it only becomes startable when a person sets it to "built".
// Off by default. Pure rules first; the run (Meta copy + sheet rows) after.
import { readSettingValue, writeSetting } from './alerts.js';
import { toCampaign } from './adscalendar';
import { copyCampaign } from './meta-ads.js';
import { exclusionIds, excludeInCampaign } from './adsexclude.js';
import { readPlain, addPlain } from './store';
import { loadCalendar } from '../calendar';
import { nyDate } from './adssync.js';
import { sendEmail, layout, button, esc } from './email';

const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const KEY = 'wisdom_drafts', MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const short = d => `${MONTHS[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}`;
export const META_ID = /^[A-Za-z0-9_]{3,40}$/;

export async function readDrafts() {
  const r = (await readSettingValue(KEY, null)) || {};
  return { on: r.on === true, lead_days: Number(r.lead_days) > 0 ? Number(r.lead_days) : 14, skip: String(r.skip || ''), template: String(r.template || ''), retarget_template: String(r.retarget_template || ''), by: r.by || '', at: r.at || '' };
}
// → an error in plain words, or ''. Saves through writeSetting; `log` records each changed field on the Change Log.
export async function saveDrafts(v, { who, log = async () => {} }) {
  const was = await readDrafts();
  const next = { on: v.on === true, lead_days: Math.round(Number(v.lead_days) || 14), skip: String(v.skip || '').trim(), template: String(v.template || '').trim(), retarget_template: String(v.retarget_template || '').trim() };
  if (next.lead_days < 1 || next.lead_days > 60) return 'Lead time is a number of days from 1 to 60.';
  for (const k of ['template', 'retarget_template']) if (next[k] && !META_ID.test(next[k])) return 'A template campaign is the number from Meta (letters and digits only).';
  const bad = next.skip.split(/[\s,]+/).filter(Boolean).find(d => !/^\d{4}-\d{2}-\d{2}$/.test(d));
  if (bad) return `“${bad}” isn’t a date like 2027-03-16.`;
  await writeSetting(KEY, { ...next, by: who, at: new Date().toISOString() }, who);
  const label = { on: 'Wisdom School drafts', lead_days: 'Draft lead days', skip: 'Skipped lectures', template: 'Lecture template campaign', retarget_template: 'Retargeting template campaign' };
  for (const k of Object.keys(label)) if (String(was[k]) !== String(next[k])) await log(who, 'Ads settings', label[k], k, String(was[k]), String(next[k])).catch(() => {});
  return '';
}

// events: the Master Schedule ({ date, track, title }), rows: the Ads Schedule rows, s: readDrafts().
// → [{ lecture, title, main: values|null, retarget: values|null }] (null = already on the schedule)
export function planWisdomDrafts({ events, rows, s, today }) {
  const skip = s.skip.split(/[\s,]+/).filter(Boolean), have = rows.map(r => toCampaign(r.values || r, r.row)), out = [];
  for (const e of events.filter(e => String(e.track).toUpperCase() === 'WSML' && /^\d{4}-\d{2}-\d{2}$/.test(e.date || '')).sort((a, b) => a.date.localeCompare(b.date))) {
    const lecture = e.date, starts = addDays(lecture, -14);
    if (lecture < today || skip.includes(lecture) || today < addDays(starts, -s.lead_days)) continue;
    const title = String(e.title || '').trim(), reStarts = addDays(lecture, 1);
    const hasMain = have.some(c => c.kind === 'wisdom' && c.ends === lecture), hasRe = have.some(c => c.kind === 'retarget' && c.starts === reStarts);
    const note = `Draft made from the template ${today}.${title ? ` Lecture: ${title}.` : ''} Check the ads, then set it to built.`;
    out.push({
      lecture, title,
      main: hasMain ? null : { campaign: `Wisdom School: ${short(lecture)} lecture`, kind: 'wisdom', goal: 'Sales', starts, ends: lecture, feeds: 'Wisdom School or Plus', landing: '/wisdom-school', status: 'planned', note },
      retarget: hasRe ? null : { campaign: `Wisdom School: ${short(lecture)} drop-in retargeting`, kind: 'retarget', goal: 'Sales', starts: reStarts, ends: addDays(lecture, 7), feeds: 'Wisdom School', landing: '/wisdom-school', status: 'planned', note: `Drop-in buyers of the ${short(lecture)} lecture, 7 days, “join Wisdom School”. ${note}` },
    });
  }
  return out.filter(p => p.main || p.retarget);
}

// Makes each draft: a paused copy of the template in Meta, then its row on the ads schedule (the row is made even when the copy can't be, with the reason in its note).
// deps: { copy(templateId, name), addRow(values) }. → [{ campaign, lecture, row, metaId, dry, error }]
export async function makeDrafts({ plans, s, copy = copyCampaign, addRow, preview = false }) {
  const out = [];
  for (const p of plans) for (const [which, values, tpl] of [['main', p.main, s.template], ['retarget', p.retarget, s.retarget_template]]) {
    if (!values) continue;
    let metaId = '', dry = false, error = '';
    if (!tpl) error = `No template campaign is set for ${which === 'main' ? 'the lecture campaign' : 'retargeting'} (Ad Campaigns › Rules & automation › Wisdom drafts), so only the schedule row was made.`;
    else if (!preview) { const r = await copy(tpl, values.campaign).catch(e => ({ ok: false, error: e.message }));
      if (r.ok) {
        metaId = r.id || ''; dry = !!r.dryRun;
        const ex = await excludeInCampaign(metaId, await exclusionIds().catch(() => [])).catch(e => ({ ok: false, error: e.message }));   // members are excluded from every ad set Ops makes
        if (!ex.ok) error = `The copy is made, but the members couldn’t be excluded from it (${ex.error}). Add the exclusion in Meta before starting it.`;
      } else error = `Meta couldn’t copy the template (${r.error}).`; }
    const row = preview ? 0 : await addRow({ ...values, meta_campaign_id: dry ? '' : metaId, note: [values.note, dry ? 'Meta draft not made yet (live changes are off).' : '', error].filter(Boolean).join(' ') });
    out.push({ campaign: values.campaign, lecture: p.lecture, row, metaId, dry, error });
  }
  return out;
}

// The morning job's part. Never throws a reason the rest of the job needs to hear about. → { on, today, made: [...] }
export async function morningDrafts({ now = new Date(), preview = false, events, copy } = {}) {
  const s = await readDrafts(), today = nyDate(now);
  if (!s.on) return { on: s.on, today, made: [] };
  const [{ rows }, ev] = await Promise.all([readPlain('Ads Schedule'), events || loadCalendar({ fresh: true })]);
  const plans = planWisdomDrafts({ events: ev, rows, s, today });
  const made = await makeDrafts({ plans, s, copy, preview, addRow: v => addPlain('Ads Schedule', v, { who: 'Wisdom School drafts' }) });
  return { on: true, today, made };
}
export async function sendDraftEmail(run, { to, base }) {
  if (!run.made.length || !to?.length) return false;
  const html = layout('Ads: Wisdom School drafts are ready to look at',
    run.made.map(m => `<p><b>${esc(m.campaign)}</b><br>${m.error ? esc(m.error) : m.dry ? 'Planned on the calendar. Live changes are off, so no copy was made in Meta.' : 'A paused copy is in Meta.'}</p>`).join('')
    + '<p>Nothing is running. Check the ads, then set each to “built” on the calendar.</p>' + button(`${base}/ops/campaigns?view=calendar`, 'Open the calendar'));
  for (const email of to) await sendEmail({ to: email, subject: `Ads ${run.today}: ${run.made.length} Wisdom School draft${run.made.length === 1 ? '' : 's'} to check`, html });
  return true;
}
