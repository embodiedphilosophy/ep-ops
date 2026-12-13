'use client';
import { useView } from '../content/SocialEngine';
import SocialCalendar from '../social/SocialCalendar';

// Social › Calendar (Dec 2026: social only). The full Social calendar (drag to move, day categories, the grid and feed views) on the one
// read of the Weekly Plan. Emails have their own calendar in Programs › Launch emails, and YouTube cuts are in YouTube.
export default function PublishCalendar({ socialProps }) {
  const plan = useView('plan');
  return (
    <div className="pub">
      <div className="pub-bar">
        <span className="pub-new"><a className="soc-btn small" href="/ops/publish?view=review">Review &amp; approve</a></span>
      </div>
      <SocialCalendar {...socialProps} plan={plan} />
    </div>);
}
