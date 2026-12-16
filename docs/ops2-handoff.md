# EP Ops 2: handoff for a fresh session

Written so a new chat can pick up the Program Design / EP Ops 2 build without the old conversation.

## First, do this (before building anything)
The earlier chat drifted from the mockups: several screens (Tidy up, the folded front page, calendar layers, container pages) were built from
Jacob's descriptions, not measured against the boards. In the new chat:
1. Open the three artifacts again: build handoff doc `272b07b8-564e-46d0-bac5-0f429b67315b`, Program Design brief `a872456f-ac58-444d-b5f5-2d6d383b8de2`
   (read with the Docs read tool), design canvas boards `b2d520a6-59ac-48b7-b872-a7b6257b2348` (board HTML is under `project/` in the artifact files).
2. Screenshot every Program Design screen at 1440px and put each next to its board. List every difference in layout, spacing, type, colour, wording, order.
3. Show Jacob the list; fix in order. Rule: "Where a doc's words and a mockup disagree on looks, the mockup wins. Where they disagree on how something works, ask."

## Jacob's ground rules (verbatim in spirit)
- Reorganisation of what exists, not a new layer. Nothing may break: tool links, Make scenarios, Kit automations, Circle sync, the crons (vercel.json has 32).
- One branch and one PR per item; do all git yourself (Jacob does not use git); stop after each PR for review and merge.
- Test only with the mocks in `scripts/ops-test/`. No real writes (Sheets, Neon, Kit, Circle, Make, Meta, Zoom, Instagram) without explicit OK. Keep OPS_LIVE, META_ADS_LIVE, PD_LIVE off.
- Never print secrets. Need a new key/setting: tell Jacob its name and where to add it in Vercel.
- Every PR description: a 1440px screenshot of each changed screen next to its mockup, a plain-English note of what changed, and what to click to check.
- Commits end with the Co-Authored-By and Claude-Session lines; PRs end with the Generated-with line and session link (see the session's attribution reminder). No model names in commits or PRs.

## Mechanics
- Clone `/home/user/ep-ops`. New piece: `git fetch -q origin main && git checkout -q -B <branch> origin/main`. Push: `git -c push.negotiate=true push -q -u origin <branch>`.
- `gh pr create` is blocked; open PRs with `gh api repos/embodiedphilosophy/ep-ops/pulls -f title=… -f head=<branch> -f base=main -F body=@<file> --jq .html_url`.
- Screenshots live in `docs/pr-screens/<dir>/`; link as `https://github.com/embodiedphilosophy/ep-ops/blob/<branch>/docs/pr-screens/<dir>/<file>.png?raw=true`.
- Tests: `npm run build`, then `bash scripts/ops-test/run.sh --no-build` (mock :4555, app :3100, cookie `scripts/ops-test/out/cookie.txt`). Each test needs a FRESH mock
  (state persists between tests; restart both servers). `export NODE_PATH=$(npm root -g):/opt/node-tools/node_modules`; run `node scripts/ops-test/<x>.cjs`.
  The bash tool times out at 120s, so run long tests with nohup and poll. `final-sweep.cjs` baseline is 15 FAIL. Don't rebuild while a server runs. Kill servers before committing.
- The light cached sheet read lags ~30s: tests poll.

## What has been built (all merged unless noted)
Programs live in Neon (`ops_offerings`, `ops_program_templates`, `ops_moments`, a generic key/data table; prefixes `kind: hide: cat: catdef: note:`), over the Sheets (Schedule, Event Details).
- `lib/ops/offerings.js`, `lib/ops/programentry.js`, route `app/api/ops/program/route.js` (actions: partof, partof-many, container, template-*, create, moment/unmoment, hide/unhide, category, describe, launch-date, plan, mood, words, modules, add-session…).
- Nesting: `lib/ops/parts.js` (part_of, up to 3 levels, no loops, rollups), `lib/ops/frontgroups.js` (folds same-category standalone programs and single events), `lib/ops/moveitems.js`.
- Front page `app/ops/programs/Index.js` / `Home.js` / `HomeTable.js` (folded tree; `?open=all` opens everything).
- Tidy up `app/ops/programs/consolidate/page.js` (weekend workshops, make a program, attach/hide events, categories + short descriptions, "Programs that are really parts of another", and the new bulk section).
- Calendar `ScheduleCalendar.js` + `MoveItem.js`: layers incl. Launches & promotions (program launch dates, launch posts/pages/tasks/ads, Email Plan items); moves with a preview via `/api/ops/email/launches`.
- Container pages `app/ops/programs/[id]/Container.js`: Parts, Foundation, Mood board, Words, Promotion (step 7), `ContainerLaunch.js`.
- Existing ledgers reused, not duplicated: Email Plan (`lib/ops/emailplan.js`) and Launches/Playbooks (`lib/ops/launches.js`).

## Open PR with this handoff: branch `claude/bulk-parts`
1. "Labelled “X”, but not inside it" on Tidy up with one button to file all of them (`BulkParts.js`, action `partof-many`). Reason: the twelve Meditation Mondays months showed "Meditation Pass" only as a GUESSED label from the schedule's track (`lib/ops/programindex.js` GROUPS), not real nesting, so Meditation Pass showed "0 parts".
2. A program's page and the front-page tag now also show events attached to it (Wisdom School's Monthly Lectures were attached as events, which the Parts tab did not list, so it said "no parts").
Tests: `bulkparts.cjs` 7 PASS (fresh mock); tidy passes on a fresh mock; final-sweep 15 FAIL (baseline). No mockup exists for these two pieces; no screenshot-beside-mockup possible.

## Jacob's data decisions
- Master Schedule screen = editable bird's-eye calendar; sheets are hidden storage. "Launch date" = when promotions begin; "Start Date" = when the program starts.
- Category is saved in Ops only (sheet Parent Program is not written). Related items move together with a preview ("Move all, or just this one"). Drafts are editable and never auto-sent.
- His structure: Wisdom School (Lectures, Workshops, Learning Pathways incl. Christian Mysticism / Pilgrimage Project; Meditation Pass is a part of it and also its own program; Meditation Mondays monthly, rotating teachers); Sādhana School (three 8-week terms, summer retreat, 8 Sat/Sun Weekend Workshops under Sahṛdaya Upāya: Saturday open to all SS students and single sign-ups, Sunday only for Sahṛdaya Upāya mentorship students; "Open Session"/"Practicum" are types, not programs); Special Events; Living Room Lectures. Terms keep their titles (e.g. The Heart of Recognition) with a description like "Fall SS Term 2026".

## Open questions for Jacob
- Allow 4 nesting levels? (Wisdom School → Learning Pathways → a pathway → its parts is 4; the limit is 3.)
- Merge the older "Part of" (Parent Program) and Foundation "School" with Category?
- Redraw boards 36/37 for the two dates (design canvas, not app).

## Next up (one PR each)
1. Mockup-fidelity pass (above). 2. Playbook/steps per layer. 3. "Go live" creating Email Plan drafts (approval required, never auto-send).
4. Faculty Planning absorption: Jacob asked to "study this whole section (hoping it will be absorbed into the new program designer, but at least it holds the pieces)": `/ops/teachers?view=planning&plan=attention-2027`.
   Not yet studied beyond the data model. Code: `app/ops/teachers/PlanningView.js`, `PlanningClient.js`, `page.js`; `lib/ops/facultyplan.js` (plans, people, offers, placements; invitations sent from Gmail; reply page; place/unplace; approve rota), `facultyplanmath.js` (groups, nudges, cut-offs, lecture board, suggested rota, guest board), `facultyplanseed.js` (The Attention Project 2027: Wisdom School, lecture track WSML, Meditation Mondays track MM, 12 themes, ranked people);
   route `app/api/ops/planning/route.js`; four sheet tabs on EP-Programming-Calendar (Faculty Plans, Plan People, Plan Offers, Plan Placements). Report what pieces it holds and how they map onto the designer before building.
