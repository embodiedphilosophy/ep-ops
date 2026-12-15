import CalendarView from './CalendarView';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Compose — Embodied Philosophy', robots: { index: false, follow: false } };

// Social › Compose: the Calendar with the composer open as a popup over it (?row=, ?type=, ?date= and ?seed= still work). Emails are
// written in Marketing › Campaigns and video cuts in YouTube; their older ?kind=email|video addresses are sent there (lib/ops/redirects.mjs).
export default function Page(props = {}) { return CalendarView({ ...props, compose: true }); }
