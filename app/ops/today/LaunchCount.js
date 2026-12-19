'use client';
import { useEffect, useState } from 'react';

// This Week (Dec 19 2026): a live count of who has enrolled in each program that's in its launch and promotion run-up, in the space
// above the Today / Needs you / Health drawer (beside the calendar's bar), so it pushes nothing down. Reads /api/ops/enrollments
// (Kit tags, read only) every minute; a program drops off once it has started. The full breakdown is Programming › Enrollments.
const EVERY = 60 * 1000;

export default function LaunchCount() {
  const [v, setV] = useState(null);
  useEffect(() => {
    let alive = true;
    const load = () => fetch('/api/ops/enrollments', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(j => { if (alive && j) setV(j); }).catch(() => {});
    load();
    const t = setInterval(() => { if (!document.hidden) load(); }, EVERY);
    return () => { alive = false; clearInterval(t); };
  }, []);
  const live = (v?.programs || []).filter(p => p.days_to_start >= 0);
  if (!v?.ok || !live.length) return null;
  return (
    <a className="tb-launch" href="/ops/enrollments" title="Enrollments in launch, live from Kit. Open the full breakdown">
      <span className="tb-launch-head"><i aria-hidden="true" />In launch · enrolled</span>
      <span className="tb-launch-row">
        {live.map(p => (
          <span key={p.key} className="tb-launch-one">
            <b>{p.count.toLocaleString('en-US')}</b>
            <small>{p.short}</small>
            <em className={p.today ? 'up' : ''}>{p.today ? `+${p.today} today` : p.week ? `+${p.week} this week` : `starts in ${p.days_to_start}d`}</em>
          </span>
        ))}
      </span>
    </a>
  );
}
