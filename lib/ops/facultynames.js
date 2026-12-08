import { readPlain } from './store';
import { loadTeam } from '../calendar';

// The names to offer when choosing who teaches a session: everyone with a teacher profile (the Teachers tab, hidden
// and test entries left out), then the team. Read only, light cached reads; a name typed that isn't here is still allowed.
const TEST = /\btest\b/i;
export async function facultyNames() {
  const [t, team] = await Promise.all([readPlain('Teachers', { light: true }).catch(() => null), loadTeam().catch(() => [])]);
  const profiles = (t?.rows || []).map(r => r.values)
    .filter(v => v.name && String(v.hidden).toUpperCase() !== 'TRUE' && !TEST.test(v.name))
    .map(v => String(v.name).trim());
  const staff = team.map(m => String(m.name || '').trim());
  return [...new Set([...profiles, ...staff].filter(Boolean))].sort((a, b) => a.localeCompare(b));
}
