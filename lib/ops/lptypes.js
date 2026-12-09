// The kinds of landing page the builder makes (lib/ops/lpbuild.js; the pop-up, app/ops/programs/BuildPage.js). Pure, for both.
// The kinds of page. layout: the website design it is drawn with; example: the page whose words and shape the draft follows.
// soon: the kind is listed but its website layout is still to come.
export const TYPES = [
  { key: 'course', label: 'Course or learning pathway', sub: 'Weeks of sessions with a guide or a rotating faculty, like The Many Faces of Kālī', layout: 'season', example: 'many-faces-of-kali' },
  { key: 'workshop', label: 'Workshop', sub: 'A weekend or a single deep session, like Tasting the Real', layout: 'season', example: 'many-faces-of-kali' },
  { key: 'pwyc', label: 'Pay what you can', sub: 'A gathering open to everyone, with suggested amounts, like Meditation Resolution', layout: 'symposium', example: 'meditation-resolution' },
  { key: 'leadmagnet', label: 'Lead magnet', sub: 'Just collecting an email: a free guide, quiz or class', soon: true },
  { key: 'lecture', label: 'Lecture or special event', sub: 'A single session: a Living Room Lecture, a one-off event', soon: true },
  { key: 'annual', label: 'Annual program', sub: 'A year of study with tiers, like Wisdom School and Sādhana School', soon: true },
];
