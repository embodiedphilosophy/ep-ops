import { groupView } from './GroupView';

// Ads › Next steps: ideas that can become drafts, and tests worth running (with what earlier tests found)
export const PARTS = [
  { key: 'suggestions', label: 'Suggestions', hint: 'Ideas ready to become a draft', load: () => import('./SuggestionsView') },
  { key: 'experiments', label: 'Experiments', hint: 'Tests to run, and what past tests found', load: () => import('./ExperimentsView') },
];
export default function NextView(props) { return groupView('next', PARTS, props); }
