# Course funnels (offer paths): handoff for ep-ops

**For:** Claude Code sessions working in `embodiedphilosophy/ep-ops` (ops.embodiedphilosophy.com)
**From:** Jake, with Claude (Cowork), Dec 15 2026
**Companion:** the website half is `docs/handoff/course-funnels/HANDOFF.md` in `embodiedphilosophy/ep-website`.
**Read first:** this repo's `CLAUDE.md` and `docs/ops-handoff.md` (design rules, store, tests), then this file, then `design/README.md`.

## What you are building, in one paragraph
A new view, **Programs › Offer paths**, where a team member who isn't using Claude can set up, edit, preview, launch, pause and
read the results of a course funnel: which landing page version an ad sends people to, the free Module 1, the thank-you page
with one next offer for 72 hours, and an add-on at that offer's checkout. Funnels Jake sets up with Claude must appear here too,
live and editable, because every funnel is the same kind of row whoever made it.

## Why Programs (decided, don't move it)
Programs already owns everything a path is made of: courses and prices (Library), pages (Landing pages), and launches, which
the Ads drafts hang off. A path outlives any one launch or campaign, so it isn't a launch step; Ads only reads its results.

## The shared contract (identical in ep-website and ep-ops)

### What a course funnel is
An ad sends someone to a **course landing page** (`/lp/<slug>`). Depending on the page's version they either give an email and
get **Module 1 free** on their own **course page** (`/learn/<course>`), or go straight to the course's pay-what-you-can
checkout. After paying they land on the **thank-you page** (`/thank-you/<course>`): their welcome, and **one next offer** at a
new-student price for 72 hours from their purchase, with an optional **add-on** (order bump) at that offer's checkout.

In Ops this whole thing is one **offer path** (`OP001`, `OP002`…), managed at Programs › Offer paths. "Offer path" is the
name on screen and in code; Jake also calls them funnels.

### The one rule: a funnel is data, never code
Every funnel, however it was made (in the Ops editor, by a Claude session, or imported from an older page), is **one row on the
`Site Offer Paths` tab** of EP-Programming-Calendar, plus its landing page's row on the existing **`Site Landing Pages`** tab.
The website draws every funnel page from those rows through generic routes; no funnel's words, prices or links live in
ep-website code. That is what guarantees a funnel set up "with Claude" shows in Ops as live, with every field editable by the
team.

- The tab sits with the other `Site *` tabs that the website already reads (`lib/lp/content.js` reads `Site Landing Pages`
  the same way). Columns by header name; `content` is JSON in one cell (keep under 45,000 characters, as `lib/ops/landing.js`).
- Writes only through ep-ops `lib/ops/store.js` (`addPlain` / `updatePlain`): conflict check, Change Log, `refreshSite()`.
- The full shape, filled in for the Śiva Sūtras: `offer-path.example.json` (beside this file).
- `status`: `draft` · `live` · `paused` · `ended`. Rows are never deleted. The website serves `live` rows to everyone and a
  `draft` only with `?preview=<HMAC of the path id with REVALIDATE_SECRET>`, exactly as landing pages do.
- `source`: `ops` · `claude` · `imported`. Display only (a small label in the list). Nothing behaves differently by source.
- One live path per course (`course_id`, and each id in `entry`). Go live refuses a second.

### Where each part's content lives
| Part | Lives in | Notes |
|---|---|---|
| Landing page words, modules, bonuses, teachers, FAQ, tiers | `Site Landing Pages` row, slug = `lp_slug`, new layout `course` | The `CourseLP` fields (see ep-website `components/CourseLP.js`). A folder page (e.g. `app/lp/shiva-sutras`) shows its code until its row exists, then the row: the existing pattern. |
| Which landing page version | path `lp_version` | `free` · `free_pwyc` · `pwyc` |
| Free module: video, crop, what it covers, start-free copy | path `content.free` | Used by the landing page's start-free section and the course page |
| Course price (minimum, suggested, usual value) and checkout | Library offering (`catalog` tab) | Must match the checkout's own settings |
| Welcome, next offer, add-on, Plus line | path `content.welcome / offer / bump / plus_line` | |
| Offer and add-on products | path `offer_id`, `bump_id` (Library offering ids) + prices | Library supplies the defaults (title, image, included lines) |
| Checkout links, coupons, Kit tags | path `checkout`, `kit_tags` | Written by Go live, never typed |

### Funnels set up by a Claude session (not the dashboard)
Jake will often ask Claude to set a funnel up. That session must produce exactly what the dashboard would:
1. Write the rows through ep-ops: `node scripts/offer-paths/upsert.mjs <file.json>` (validates against the shape, writes through
   `store.js`, prints the preview links), or `POST /api/ops/offer-paths` with header `x-ops-key: OFFER_PATHS_KEY` (a new key, same pattern as `app/api/ops/recordings/waiting`). Set `source: claude`
   and `created_by: "Claude (for <person>)"`. The landing page goes to `Site Landing Pages` with `POST /api/ops/landing` as today.
2. Leave it `draft`. Going live is pressing **Go live** in Ops (directors and the GM). If Jake explicitly tells a session to make
   it live, the session calls the same Go live action, which runs the same checks and records `approved_by: "Jacob Kyle (via Claude)"`.
3. Never add a funnel's content to ep-website code, a new `app/lp/<slug>` folder or `lib/learn/courses.js`. If a page truly
   needs bespoke code, the words still come from the rows.

Both repos' `CLAUDE.md` get one line saying this (part of the first PR in each).

### Pages built in code before this existed
The website publishes a feed, `GET /api/offer-paths` (like `/api/landing-pages`): every funnel it can serve, each with
`id`, `status`, `source`, the landing page, course page and thank-you addresses, and a `codeOnly: true` flag for any funnel page
the site serves without a row (today: the Śiva Sūtras branch's `lib/learn/courses.js` entry). Ops lists `codeOnly` ones under
**Made outside Ops** with **Connect**, which imports their content into a row (as "Connect an existing landing page" does).
After that the row wins. So nothing the site serves is ever invisible to Ops.

### The honest countdown and the held price
- The deadline is the buyer's purchase time + `window_hours`. It never restarts.
- The thank-you link carries a signed token `t` (path id, a hash of the buyer's email, purchase time; HMAC with
  `REVALIDATE_SECRET` or a new `OFFER_TOKEN_SECRET`). The Kit purchase handler (`/api/members/kit-purchase`) mints it and puts it
  on the link in the welcome email. For the redirect straight after checkout: **verify** what Kit's "redirect after purchase"
  can carry (order or subscriber id). If it can identify the purchase, mint from that. If not, mint on the first visit to
  `/thank-you/<course>` and record it in a cookie, so a reload or a second device via the email link shows the same deadline.
- `/offer/<path>?t=` checks the token server-side, then redirects to the offer checkout with its coupon inside the window, or
  without it after. The page never claims a price the checkout won't honour.
- No token (a shared link): the welcome and the course only. No offer card, no countdown.

### Open decisions (ask Jake if still open)
1. **Where the offer and add-on are paid.** SamCart has order bumps built in. It is not confirmed whether Circle paywalls or Kit
   products support one. Until decided, build the add-on box to post to whichever checkout `checkout.bump` names.
2. **Offer name for path A:** the approved design says "Matsyendrasaṃhitā: thirty days of practice"; the product on the branch is
   "30-Day Chakra Sādhanā". The example JSON uses the product name with the design's italic line. Confirm.
3. Fixed $79 for the offer, or the pay-what-you-can product with $79 suggested (from Jake's brief).
4. Prices still `[price]`: path B offer, path C offer, every add-on, standard prices on expired cards. Path C's add-on is not chosen.

## The screens (designs in `design/`)
House style as the rest of EP Ops 2 (light sidebar, ivory workspace with hairlines, terra accent, Cormorant headings, Inter UI,
mono numbers). Copy in plain, warm English.

### 1. Programs › Offer paths (`design/OP-Index.jpg`)
- A new entry in `VIEWS.programs` (`lib/ops/nav.js`), after Landing pages: `{ key: 'offer-paths', label: 'Offer paths', who: isStaff }`.
- Top: title, one line on what a path is, **Duplicate a path**, **New offer path**. Four count cards (live paths, buyers this
  month, took the next offer, revenue per buyer), from Kit tags; show "—" until there is data, never a made-up number.
- Table: path id (mono), name with "Landing page: <version>" under it, the courses it follows, next offer and price, add-on,
  status pill, "took offer · add-on" rates. A small `Claude` or `Imported` label beside the name when `source` isn't `ops`.
- **Made outside Ops**: funnels from the website feed with `codeOnly: true`, each with **Connect** (imports its content into a
  row; then it is an ordinary path). Hidden when empty.
- **Start from a template**: the three templates (course → sādhana, course → collection, course → certificate).
- Live checks per row (the website feed's `liveChecks`): a quiet warning if a live path's pages don't answer.

### 2. New offer path, step 1: the landing page (`design/OP-NewPath.jpg`)
Pick the course (Library), then one of three cards: **Module 1 free**, **Module 1 free + pay what you can**, **Pay what you can
only**. Each card: a small sketch of the page, one line, "The journey", "Use it when", "See the full page design" (opens the
landing page preview). Rules:
- The two free cards can't be chosen unless the course has a Module 1 recording (a Vimeo id) and the course page exists; the
  card says which is missing.
- Changing version later is a field change, never a rebuild. Moving a live `free` path to `free_pwyc` needs the course's
  checkout price set (Library) first.
- Choosing starts the path's landing page from the course's existing row if there is one ("Connect"), else from the Library listing
  (as "Start a landing page" does today in `lib/ops/landing.js`).
- **Save for later** works as the Launches wizard's does (a draft row, status `draft`).

### 3. The editor (`design/OP-Editor.jpg`)
`/ops/programs/offer-paths/[id]`. Left: six steps with done/current marks. Middle: the current step's form. Right: a live
preview (the real website page through its preview token: Phone, Desktop, After 72 hours, Checkout) and **Ready to go live?**
1. **Landing page**: the version (as step 1 above) and a link to edit the page's words in the existing Landing page editor.
2. **Course page (Module 1)**: `content.free`: video id, crop, preview minutes, "what it covers" lines, the practice line, the
   start-free heading, paragraphs, three steps and note. Hidden for `pwyc`.
3. **The next offer**: the offer (from Library), new-student price, usual price, window (72 h default; 48 h, 7 days), heading +
   italic turn, why line (with **Draft it for me** from the two Library listings, the model call pattern of `lib/ops/adscopy.js`:
   a person must edit or confirm it before Go live), included lines (3–5, from the listing, reorderable), picture, and a plain
   panel explaining how the price is held.
4. **Add-on at checkout**: optional; product, price, the bold line, why, picture.
5. **Follow-up emails**: links to the path's Kit sequence drafts (made as drafts, never sent, as Launches does).
6. **Check and go live**: the checks below and the button.

### 4. Elsewhere in Ops (`design/OP-Touchpoints.jpg`)
- **Library listing:** an "After purchase" row naming the path (link, status), or "Give it an offer path".
- **Launches:** a new playbook "PWYC ad run (2 weeks)". Its review step asks which path follows the purchase (or starts one
  from a template as a draft). The ads switch is unchanged: the ad links to the landing page.
- **Ads › What works:** an Offer paths card (buyers, took offer, add-on, revenue per buyer by path), from Kit purchase tags, the
  same real sales the rules use. Revenue per buyer includes offer and add-on.
- **Settings › Templates:** Offer path templates (shape only: window, headings, the questions the why line answers; never a
  product or price). "Save as a template" on any path.

## Rules
- **Who:** all staff see paths and results. Build and edit: `canEditSite` plus the Marketing and Ads roles. **Go live, pause,
  change a live price:** `isDirectorOrGM`.
- **Go live checks** (`lib/ops/offerpathcheck.js`, pure, tested): course published (and pay what you can unless `lp_version` is
  `free`) · landing page row exists · free versions: Module 1 video set · offer and add-on published in Library · no `[price]`
  or `[` placeholder anywhere in the row · checkout answers (HTTP) · coupon can be made · pictures chosen · why line confirmed by a
  person · Kit follow-ups exist as drafts · someone opened the phone preview · no other live path on the same course. The button
  says how many are left.
- **Go live does:** makes the coupon at the offer price (if the platform allows; otherwise records it as a manual step for a
  person, shown as an unchecked item), makes the two Kit tags, writes `checkout`/`kit_tags`/`approved_*`, sets `live`,
  `refreshSite()`. Every external write is a dry run in tests (the mocks), like Ads.
- **Pause:** status `paused`, `refreshSite()`; the website drops the offer card and the start-free section within its cache window.
- Every change on the Change Log, as all store writes are.

## For Claude sessions that set funnels up without the dashboard
- `scripts/offer-paths/upsert.mjs <file.json>`: validates against `offer-path.example.json`'s shape (one schema in
  `lib/ops/offerpaths.js`, shared by the API, the editor and the script), writes through `store.js` (as `addPlain`/`updatePlain`),
  prints the Ops editor link and the three preview links. `--dry` prints what would be written.
- `POST /api/ops/offer-paths` (create/update) and `POST /api/ops/offer-paths/go-live` with header `x-ops-key: OFFER_PATHS_KEY`.
  The same checks run; nothing skips them.
- Add the CLAUDE.md line from the contract.

## Pull requests (one branch and PR each; Jake merges)
1. **O1, the data and the list:** `lib/ops/offerpaths.js` (the tab, the schema, read/write via store), the API (incl. the key),
   `scripts/offer-paths/upsert.mjs`, the read-only list with counts and **Made outside Ops › Connect**. Seed the three paths from
   this handoff with the script **only after Jake says so**: OP001 Śiva Sūtras (`free_pwyc`), OP002 the four anatomy-and-body courses →
   2025 Teacher Training workshops, add-on Awakened Body (`pwyc`), OP003 The Inner Saboteur, Dream Yoga, Tibetan Book of the Dead →
   Buddhist Psychology (add-on not chosen; draft).
2. **O2, new path and editor:** step 1 cards, the six-step editor, preview, checks, Go live, Pause, Duplicate.
3. **O3, touchpoints:** Library row, the Launches playbook, Ads › What works card, Settings › Templates.
4. **O4, the Handbook page:** "Setting up a course funnel", for the team, written from the finished screens.

Before each PR: `npm run build`, the `scripts/ops-test/` flows (add synthetic `Site Offer Paths` rows and the website feed to
the mocks; a new `offer-paths.cjs` click-through at desktop and phone), `final-sweep.cjs`. Nothing real is written in a test.

## Done means
- A team member who has never used Claude can, from Ops alone: start a path from a template, choose the landing page version,
  fill in the offer, preview all pages on a phone, and (as GM) take it live.
- A path made by the script or by a Claude session through the API is indistinguishable in Ops from one made in the editor,
  apart from its small source label.
- Every funnel page the website serves appears in the list, either as a path or under Made outside Ops.
