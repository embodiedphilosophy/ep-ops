// Study pods that are waiting for staff, for the Ops front page: students who asked to lead a pod, and running pods that still need a chat link.
// (The full page is Settings → Study pods.) Quiet when the database isn't connected.
import { podsAvailable, leaders, listPods, chatLeavers } from '../pods/store';

export async function podsWaiting() {
  if (!podsAvailable()) return null;
  const [ls, { pods, membersBy }, gone] = await Promise.all([leaders(), listPods({ all: true }), chatLeavers()]);
  return {
    requests: ls.filter(l => l.status === 'applied').map(l => ({ uid: l.uid, name: l.name || l.email, email: l.email, note: String(l.note || ''), at: l.applied_at })),
    needChat: pods.filter(p => p.status === 'active' && !p.chat_url).map(p => ({ id: String(p.id), topic: p.topic, leader: p.leader_name, count: (membersBy[String(p.id)] || []).length })),
    // Pods whose Circle chat needs people added (joined later) or taken out (left)
    chatChanges: pods.filter(p => p.chat_url && ['open', 'active'].includes(p.status)).map(p => ({ id: String(p.id), topic: p.topic,
      add: (membersBy[String(p.id)] || []).filter(m => !m.inChat).length, remove: gone.filter(g => String(g.pod_id) === String(p.id)).length })).filter(c => c.add || c.remove),
    open: pods.filter(p => p.status === 'open').length,
  };
}
