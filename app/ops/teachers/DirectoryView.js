import InboxView from './InboxView';

// Teachers › People (the address book), Dec 18 2026: a pop-up over the Teacher Outreach inbox (./AddressBody.js). This older address
// (?view=directory, with ?f=, ?q= and ?t=<person>) still opens it, over the inbox.
export default async function DirectoryView({ searchParams } = {}) {
  const sp = (await searchParams) || {}, one = v => String((Array.isArray(v) ? v[0] : v) || '');
  return InboxView({ searchParams, addressBook: { f: one(sp.f), q: one(sp.q), t: one(sp.t) } });
}
