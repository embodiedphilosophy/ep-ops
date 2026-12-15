import CalendarView from './CalendarView';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'This Week at EP — Embodied Philosophy', robots: { index: false, follow: false } };

// This Week at EP: the week with the Sunday carousel's builder open as a popup over it (?date= picks the Sunday)
export default function Page(props = {}) { return CalendarView({ ...props, thisWeek: true }); }
