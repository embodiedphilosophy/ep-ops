// Where the money goes, by kind: cold (new people), Pass (Meditation Pass), Wisdom School (lecture campaigns and their retargeting) and tests (5 × 5 creative tests).
// Pure, from the campaign rows the safety net already reads (no extra Meta calls). A campaign is in the first bucket that fits:
//   an Ops-made campaign built as a test, or a name with "test" → tests; "pass" or "meditation" → Pass; "wisdom" → Wisdom School; anything else → cold.
export const BUCKETS = [['cold', 'cold'], ['pass', 'Pass'], ['wisdom', 'Wisdom School'], ['tests', 'tests']];
export function bucketOf(name, ops) {
  const n = String(name || '').toLowerCase();
  if (ops?.structure === 'test' || /\btests?\b/.test(n)) return 'tests';
  if (/\bpass\b|meditation/.test(n)) return 'pass';
  if (/wisdom/.test(n)) return 'wisdom';
  return 'cold';
}
// rows: campaign daily rows [{ campaign_id, spend_cents }]; nameOf(id); opsOf(id) → the Ops row or undefined. → { cold, pass, wisdom, tests } in cents
export function spendByBucket(rows, nameOf, opsOf = () => undefined) {
  const out = { cold: 0, pass: 0, wisdom: 0, tests: 0 };
  for (const r of rows || []) out[bucketOf(nameOf(r.campaign_id), opsOf(r.campaign_id))] += r.spend_cents || 0;
  return out;
}
const usd = c => `$${Math.round(c / 100).toLocaleString('en-US')}`;
// → "Last 7 days by kind: cold $120, Pass $80." (kinds with nothing spent are left out; '' when nothing was spent)
export function bucketLine(b) {
  const parts = BUCKETS.filter(([k]) => b[k] > 0).map(([k, label]) => `${label} ${usd(b[k])}`);
  return parts.length ? `Last 7 days by kind: ${parts.join(', ')}.` : '';
}
