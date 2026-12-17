// How a Task Templates row ticks itself off (lib/ops/autocomplete.js does the checking). Pure: the daily job and
// Program Design → Workflows (lib/ops/workflows.js) both read it.
const lower = s => String(s || '').trim().toLowerCase();
export const RULES = ['bio', 'title', 'blurbs', 'readings', 'video_id', 'kit_email', 'teacher', 'zoom', 'reminder', 'manual'];

export function ruleOf(tpl) {
  const set = lower(tpl.done_when);
  if (RULES.includes(set)) return set;
  const t = String(tpl.task);
  if (/guest/i.test(t)) return 'manual'; // CHITHEADS guests don't use onboarding
  if (/\binvite\b.*\bteacher\b|\bname the teacher\b/i.test(t)) return 'teacher';
  if (/\bzoom link\b/i.test(t)) return 'zoom';
  if (/\b(one-hour|1-hour|hour) reminder\b/i.test(t)) return 'reminder';
  if (/bio|headshot/i.test(t)) return 'bio';
  if (/blurb/i.test(t)) return 'blurbs';
  if (/title/i.test(t) && /description/i.test(t)) return 'title';
  if (/^send readings/i.test(t)) return 'readings';
  if (/\b(promo|members|registration) email\b|\blaunch email|mid-launch email|last-chance email/i.test(t)) return 'kit_email';
  if (/video id|(upload|post|add)\b.{0,20}replay|replay.{0,20}(circle|vimeo|link)/i.test(t)) return 'video_id';
  return 'manual';
}

