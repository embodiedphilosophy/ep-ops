# Tarka › Republishing

Read with `docs/ops-handoff.md` (the dashboard brief).


Brief: the "Tarka Republishing desk: design handoff" Claude Doc; design: the "Tarka Republishing desk" canvas. A new place, **Tarka**
(`/ops/tarka`), for directors and the Team tab role **Tarka** (`canTarka` in `nav.js`; add the role for Stephanie Corigliano and Floss Harry).

- Views: **Archive** (the old site's articles: filters with counts run on the server, full-text search, drawer), **Discover** (outside essays
  from the weekly research scan or added by link; shortlist, dismiss with a reason the scan learns from, the permission email, logging the
  reply), **Queue** (the prep view: Substack title, subtitle, republication note, bio, image, section, the cleaned body editable; a checklist;
  Push to Substack draft, Copy for Substack), **In Substack**, **Republished**, and **Setup** (by address and the header button: the editorial
  vision and sources the scan reads, paid or free, the Substack connection, the last import). Setup changes are directors only.
- Data: Neon tables `tarka_pieces` (archive articles and outside pieces in one table, `source` archive|web; body and search text in their own
  columns) and `tarka_settings`, made on first use (`lib/ops/tarka.js`; memory without DATABASE_URL). Every change is in the piece's history.
- **Archive import** (`lib/ops/tarkaimport.js`, `/api/ops/tarka-import`, directors, button on Archive): reads the sitemaps if any and every
  category listing (page 2+ come from ep-archive-pages), then each article page's JSON-LD, meta tags and body; strips theme markup and plugin
  leftovers, keeps text, headings, quotes, lists, links, images (lazy-load addresses resolved), footnotes, embeds as links. Run again at any
  time: what staff did with each article is kept. Flags `-2` reposts. `TARKA_ARCHIVE_ORIGIN` overrides the archive address (tests).
- **Substack** (`lib/ops/substack.js`): drafts through the editor's own endpoint (`POST /api/v1/drafts`), signed in with the staff account's
  `substack.sid` cookie. Env: `TARKA_SUBSTACK_SID` (required for Push), `TARKA_SUBSTACK_USER_ID` (byline), `TARKA_SUBSTACK_URL` (default
  https://tarkajournal.substack.com, the address the substack.sid cookie works on; the custom domain is read.tarkajournal.com, and
  www.tarkajournal.com is the old WordPress journal). The sign-in check reads `/api/v1/drafts?filter=draft&limit=1`; the public post
  list pages by cursor (`/api/v1/archive?sort=new&limit=25&cursor=…`, answering `{ posts, nextCursor }`). Pictures are uploaded to Substack first (`/api/v1/image`); footnotes go across as numbered notes. Ops never
  publishes. A failed push leaves the piece in Queue with a terra notice; Copy for Substack always works (rich text on the clipboard).
- **Jobs** (`vercel.json`, both behind OPS_LIVE): `/api/ops/tarka-sync` daily 14:40 UTC (drafts that went live → Republished; matched by
  draft id, or by title for pieces pasted by hand) and `/api/ops/tarka-scan` Mondays 09:25 UTC (`lib/ops/tarkascan.js`: Claude with web
  search, scored against the editorial vision; only addresses a real search returned are kept). "Scan now" and "Check Substack now" run them by hand.
- **Posts from before Ops** (`lib/ops/tarkamatch.js`, Republished › Already on Tarka’s Substack?): reads every post on Tarka's Substack
  (public list, no sign-in), matches titles against archive articles not yet republished, and lists the probable pairs. Only a person's
  "Yes, same piece" marks the article Republished (with the post's link and date); "Not a match" is remembered. Runs with the daily check
  and on "Look for matches now".
- Not done: writing republished pieces back to the Tarka Operations sheet's Editorial Pipeline tab (its columns need checking first);
  sharing author contacts with Tarka Desk (the brief's open question: Ops or Tarka Desk); scoring archive articles for "best fit" (the sort
  falls back to newest); uploading the author's written OK as a file (it is pasted text or a link).
- Test: `node scripts/ops-test/tarka.cjs` after a fresh `run.sh` (`tarka-mock.mjs` on :4558 stands in for the old site's archive, Tarka's Substack and the scan's research model; `MOCK_NOSUBSTACK=1` runs with no Substack sign-in). Logs: `out/tarka-mock.log` (`SUBSTACK DRAFT`, `SUBSTACK IMAGE`, `ANTHROPIC TARKA SCAN`).
