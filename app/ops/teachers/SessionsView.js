import InboxView from './InboxView';

// Teachers › Gaps (Sessions to fill), Dec 18 2026: a pop-up over the Teacher Outreach inbox (./GapsBody.js). This older address
// (?view=sessions, with ?program= and ?open=1) still opens it, over the inbox.
export default async function SessionsView({ searchParams } = {}) {
  return InboxView({ searchParams, gaps: true });
}
