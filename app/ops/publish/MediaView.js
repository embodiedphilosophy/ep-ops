import CalendarView from './CalendarView';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Media — Embodied Philosophy', robots: { index: false, follow: false } };

// Media (Dec 18 2026): the Instagram Feed with the Library (pictures, videos, quotes, Add in bulk) open as a popup over it
export default function Page(props = {}) { return CalendarView({ ...props, media: true }); }
