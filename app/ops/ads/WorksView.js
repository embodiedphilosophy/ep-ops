import { groupView } from './GroupView';

// Ad Campaigns › What works: everything that reads results back (read only). "What we’ve learned" first: it reads every ad ever run, so it has something to say from day one.
export const PARTS = [
  { key: 'learned', label: 'What we’ve learned', hint: 'Patterns from every ad you’ve run', load: () => import('./LearnedView') },
  { key: 'creative', label: 'Creative results', hint: 'Pictures and words that did best', load: () => import('./CreativeView') },
  { key: 'library', label: 'Audience library', hint: 'Every audience tried, ready to reuse', load: () => import('./LibraryView') },
  { key: 'insights', label: 'Audience insights', hint: 'The week’s read, and the quiz funnel', load: () => import('./InsightsView') },
  { key: 'customers', label: 'Customer value', hint: 'What a customer is worth over time', load: () => import('./CustomersView') },
];
export default function WorksView(props) { return groupView('works', PARTS, props); }
