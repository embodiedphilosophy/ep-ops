import InboxView from './InboxView';

// Teachers › Reminders (18 Dec 2026): a pop-up over the Teacher Outreach inbox (./RemindersBody.js, data lib/ops/remindersched.js):
// when each confirmed teacher's reminders go out, and the recent ones that went or didn't. This older address (?view=reminders, with
// ?when=past for the recent list) still opens it, over the inbox.
export default async function RemindersView({ searchParams } = {}) {
  return InboxView({ searchParams, reminders: true });
}
