import CalendarView from './CalendarView';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Create a post — Embodied Philosophy', robots: { index: false, follow: false } };

// Create Post: the Instagram Feed with the chooser open as a popup over it (?type= opens on that type's example)
export default function Page(props = {}) { return CalendarView({ ...props, create: true }); }
