import { SIDEBAR } from '@/lib/ops/nav';

// The loading.js of the main places (Publish, Programs, Teachers…). Not at app/ops itself: a loading screen there would turn the
// redirects of the older addresses (/ops/admin, /ops/content…) into after-the-fact ones.
// Shown the moment a dashboard page is opened, while its data is read (Dec 2026: pages were a blank screen until every sheet read
// had come back). The same frame as Shell, so the page settles into place instead of jumping.
export default function Loading() {
  return (
    <div className={`ops-shell${SIDEBAR === 'pine' ? ' pine' : ''}`}>
      <aside className="ops-side">
        <a href="/ops" className="ops-brand"><img src={`/brand/ep-wordmark-${SIDEBAR === 'pine' ? 'white' : 'black'}.png`} alt="Embodied Philosophy" width={184} height={45} /></a>
      </aside>
      <main className="ops"><div className="ops-page">
        <p className="ops-loading" role="status">Loading…</p>
      </div></main>
    </div>
  );
}
