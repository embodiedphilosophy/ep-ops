import { groupView } from './GroupView';

// Ad Campaigns › Rules & automation: the morning rules (who pauses and raises: Make, Ops or nobody), the safety net (its checks, ceilings and who is alerted), and the older step-by-step controls
export const PARTS = [
  { key: 'rules', label: 'Morning rules', hint: 'Who pauses and raises budgets', load: () => import('./RulesView') },
  { key: 'pwyc', label: 'Pay-what-you-can plan', hint: 'Run longer or move up, by itself', load: () => import('./PwycPlanView') },
  { key: 'autostart', label: 'Auto-start', hint: 'Start planned campaigns on their day', load: () => import('./AutostartView') },
  { key: 'wisdom', label: 'Wisdom drafts', hint: 'Lecture campaigns drafted ahead', load: () => import('./WisdomView') },
  { key: 'pass', label: 'Meditation Pass', hint: 'Cost per drop-in or trial, Monday ad', load: () => import('./PassView') },
  { key: 'kit', label: 'Kit audiences', hint: 'Kit lists sent to Meta daily', load: () => import('./KitAudiencesView') },
  { key: 'members', label: 'Members', hint: 'Keep members out of new ad sets', load: () => import('./MembersView') },
  { key: 'safety', label: 'Safety net', hint: 'Hourly checks and alerts', load: () => import('./SafetyView') },
  { key: 'library', label: 'Audience library rules', hint: 'What makes an audience Proven or Retired', load: () => import('./LibraryRulesView') },
  { key: 'autonomy', label: 'Detailed controls', hint: 'The step-by-step limits', load: () => import('./AutonomyView') },
];
export default function SettingsView(props) { return groupView('settings', PARTS, props); }
