// Ads › Suggestions, Experiments and Findings: the small rows they keep in ads_settings. Kept apart from adsqueue.js (which loads the whole page's inputs) so the engine and its tests can read and write them on their own.
import { peekRows, createRow, updateRow } from './adsstore.js';
import { dbReason } from './adsdb.js';

export { dbReason };
// State rows: one `suggestion:<id>` row per suggestion (suggested / built / launched / dismissed), one `experiment:<id>` per experiment, one `finding:<id>` per finding
const KEY = id => `suggestion:${id}`;
// ONE read of the small settings table gives the suggestions' states, the experiments and the findings (Autonomy Build 3 keeps them as rows of the same table: `experiment:<id>`, `finding:<id>`), so nothing extra wakes the database.
export async function readSettingGroups() {
  const out = { states: {}, experiments: [], findings: [] };
  try {
    for (const r of await peekRows('settings', {}, { limit: 2000 })) {
      if (r.key.startsWith('suggestion:')) out.states[r.key.slice(11)] = r.value || {};
      else if (r.key.startsWith('experiment:')) out.experiments.push({ ...(r.value || {}), id: r.key.slice(11) });
      else if (r.key.startsWith('finding:')) out.findings.push({ ...(r.value || {}), id: r.key.slice(8) });
    }
  } catch { /* no table yet: nothing has a state */ }
  return out;
}
export const readStates = async () => (await readSettingGroups()).states;
// Keeps a value under a key in ads_settings (made if new, replaced if there)
export async function putSetting(key, value, who) {
  const have = (await peekRows('settings', { key }, { limit: 1 }))[0];
  if (have) await updateRow('settings', have.id, { value, updated_by: who }); else await createRow('settings', { key, value, updated_by: who });
  return value;
}
export async function saveState(id, patch, who) {
  const have = (await peekRows('settings', { key: KEY(id) }, { limit: 1 }))[0];
  return putSetting(KEY(id), { ...(have?.value || {}), ...patch }, who);
}
