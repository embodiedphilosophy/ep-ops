import { groupView } from './GroupView';

// Ads › Settings: the safety net (its checks, ceilings and who is alerted) and Autonomy (what Ops may change in Meta by itself, and the stop switch)
export const PARTS = [
  { key: 'safety', label: 'Safety net', hint: 'Hourly checks and alerts', load: () => import('./SafetyView') },
  { key: 'autonomy', label: 'Autonomy', hint: 'What Ops may change by itself', load: () => import('./AutonomyView') },
];
export default function SettingsView(props) { return groupView('settings', PARTS, props); }
