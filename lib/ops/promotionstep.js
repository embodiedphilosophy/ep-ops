// Steps 7–8 · Promotion, delivery and after (board PDFunnel): the funnel, what "go live" pushes to, and the launch calendar.
// Pure helpers over what the program page already reads (the Foundation answers, the plan, the launch and its steps). Nothing is written.
import { daysBetween } from './plan';
import { generate, SEED_PLAYBOOKS } from './launches';

// The funnel's six layers, widest first. The words follow the program's price and shape; the numbers fill in once it is live.
export function funnelOf(f) {
  const free = f.ptype === 'free', pw = f.ptype === 'pwyc';
  const buy = free ? 'Sign-ups · free' : pw ? 'Purchases · pay what you can' : 'Purchases';
  return [
    { label: 'Reach · ads, social, newsletter, teacher shares', w: 100, bg: '#20302A', fg: '#FFFFFF' },
    { label: 'Landing page visits', w: 84, bg: '#3B4B43', fg: '#FFFFFF' },
    { label: 'Free Module 1 · leads', w: 66, bg: '#A5432A', fg: '#FFFFFF' },
    { label: buy, w: 50, bg: '#C26A4E', fg: '#FFFFFF' },
    { label: 'Upsell · next offer', w: 36, bg: '#D9B26A', fg: '#1E1A14' },
    { label: 'Finishers → next program', w: 26, bg: '#E9DCC5', fg: '#1E1A14' },
  ];
}

// "Go live pushes to": the eight places, each with what it holds and where it stands now
export function pushesOf({ n, plan, entry, lp, tag, launch, steps, teachers, tasks, f }) {
  const social = steps.filter(s => s.type === 'social').length;
  const price = f.ptype === 'pwyc' ? 'PWYC product' : f.ptype === 'free' ? 'Sign-up' : 'Product';
  const home = entry?.circle_course_id || entry?.circle_space_id;
  return [
    { name: 'Master Schedule', text: 'Launch, window and module dates', chip: plan?.launchSaved ? 'Saved' : 'Draft' },
    { name: 'Circle', text: `Course with ${n || 'its'} gated module${n === 1 ? '' : 's'} · stays hidden until you push`, chip: home ? 'Built' : 'Draft' },
    { name: 'Website', text: 'Course Library card + /lp page', chip: lp ? 'Page made' : 'Draft' },
    { name: 'Kit', text: `${price}, tag, campaign emails, welcome sequence`, chip: tag ? 'Tag set' : 'Draft' },
    { name: 'Social Media', text: 'Promo posts in the launch window, with images', chip: social ? 'Scheduled' : 'Draft' },
    { name: 'Campaigns', text: 'Ads with the approved images + promo emails', chip: launch ? (launch.status || 'Planning') : 'Draft' },
    { name: 'Teacher Outreach', text: 'Invitation, onboarding, reminders', chip: teachers ? 'Teachers named' : 'Not started' },
    { name: 'Today', text: 'Tasks for each person, with dates', chip: tasks ? `${tasks} task${tasks === 1 ? '' : 's'}` : 'None yet' },
  ];
}

// The launch calendar's five columns. Dates count from the Launch date; the last two days before the Start date are "Last chance".
// With no launch yet, the Course playbook's steps stand in (suggested), dated from the Start date.
export function calendarOf({ plan, steps, start }) {
  if (!plan) return { cols: [], suggested: false };
  const own = steps.filter(s => s.date), suggested = !own.length;
  const items = suggested ? generate(SEED_PLAYBOOKS.find(p => p.id === 'PB-course'), { event: start || plan.start }).steps : own;
  const L = plan.launch, D = Math.max(1, daysBetween(L, plan.start));
  const openEnd = Math.max(1, D - 2), lastFrom = D > 2 ? D - 1 : 1;
  const place = o => (o < 0 ? 0 : o === 0 ? 1 : o <= openEnd && D > 2 ? 2 : o <= D ? 3 : 4);
  const cols = [['Before launch', ''], ['Launch', 'Day 0'], ['Window open', D > 2 ? `Days 1–${openEnd}` : ''], ['Last chance', `Days ${lastFrom}–${D}`], ['After', `Day ${D + 1} on`]].map(([name, sub]) => ({ name, sub, items: [] }));
  let earliest = 0;
  for (const s of items) {
    const o = daysBetween(L, s.date);
    earliest = Math.min(earliest, o);
    cols[place(o)].items.push(s.step);
  }
  cols[0].sub = `${earliest < 0 ? `−${Math.abs(earliest)} to ` : ''}−1 day${earliest < -1 ? 's' : ''}`;
  return { cols, suggested };
}

// "After the program · easy to forget": the board's four lines
export const AFTER = [
  'Feedback survey, and testimonials asked for with permission to quote',
  'CE certificate under the YACEP credential, if hours apply',
  'A wrap-up report: goal vs actual, cost per student, best audience (feeds Audience insights)',
  'Next offer for finishers, and “Start from this program” for next year',
];

export const goalLine = f => (f.goal ? `Goal: ${f.goal}` : '');
