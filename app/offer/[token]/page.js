import { replyContext } from '@/lib/ops/facultyplan';
import Reply from './Reply';

export const dynamic = 'force-dynamic';

// The invited teacher's reply page (no sign-in: the signed link is the key). Lectures: choose a theme or propose your own, and tick every date
// you could teach. Meditation Mondays: core teachers mark the Mondays they can't make; guests tick the fourth Mondays they could lead.
export default async function Offer({ params }) {
  const { token } = await params;
  const ctx = await replyContext(token).catch(() => null);
  if (!ctx) return (<><h1>This link has expired</h1><p>Please reply to the invitation email and we’ll send a fresh one.</p></>);
  const { candidate: c, plan, dates, mine } = ctx, first = String(c.name).split(' ')[0];
  if (c.status === 'declined') return (<><p className="eyebrow">Thank you</p><h1>Thank you for letting us know, {first}</h1><p>We hope to teach together another time. If you change your mind, just reply to the email.</p></>);
  const intro = c.role === 'lecture'
    ? <>Thank you for considering it, {first}. The year’s theme is <b>{plan.name.replace(/\s+\d{4}$/, '')}</b>. Choose a topic, or propose your own, then tick every date you could teach. We’ll confirm a date with you once replies are in.</>
    : c.role === 'mm_core'
      ? <>Thank you for leading Meditation Mondays again, {first}. In {plan.year} each sit is 30 minutes at 12pm ET, and the fee is ${plan.mm_fee}. Tick any Monday you’re <b>not</b> available. We’ll build the rota from everyone’s replies and send it round.</>
      : <>On the fourth Monday of each month a guest teacher leads the sit: 30 minutes at 12pm ET, live on Zoom, from your own tradition. The fee is ${plan.mm_fee}. Tick every date you could do, and we’ll confirm one with you.</>;
  const title = c.role === 'lecture' ? `Teach at Wisdom School in ${plan.year}` : c.role === 'mm_core' ? 'Which Mondays can’t you make?' : `Lead a guest Meditation Monday in ${plan.year}`;
  return (<>
    <p className="eyebrow">{c.role === 'lecture' ? 'An invitation to teach' : 'Meditation Mondays'}</p>
    <h1>{title}</h1>
    <p>{intro}</p>
    {c.role === 'lecture' && <p className="muted">Lectures are live on Zoom at 6pm ET on a Tuesday, {plan.minutes} minutes for the lecture and Q&amp;A together, and recorded for members. The honorarium is ${plan.lecture_fee}.</p>}
    {mine && <p className="facts">You replied on {String(mine.at).slice(0, 10)}. Sending again replaces that answer.</p>}
    <Reply token={token} role={c.role} themes={plan.themes} dates={dates.map(d => d.date)} priorityEnd={ctx.priorityEnd} priorityText={plan.priority_text} mine={mine} />
  </>);
}
