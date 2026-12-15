import InboxView from '../teachers/InboxView';

// Teachers › Inbox (was People › Invitations, then Teachers › Invitations). The inbox is the page; the invitation form opens in a drawer over it,
// empty (?new=1) or with a program already chosen (?for=<offering>, from Gaps, Programs and the pencilled programs).
export default async function InvitationsView({ searchParams } = {}) {
  const sp = (await searchParams) || {}, forOff = String(sp.for || '');
  const one = v => String((Array.isArray(v) ? v[0] : v) || '');
  // from a teacher's record in People: the form opens with their name and email filled in
  const prefill = one(sp.e) ? { email: one(sp.e), name: one(sp.n) } : undefined;
  return InboxView({ searchParams, invite: forOff || sp.new ? { forOffering: forOff, prefill } : null });
}
