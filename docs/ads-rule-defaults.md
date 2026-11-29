# Ads rule defaults: Ops' own numbers, and how they differ from Make's Ad Agent

**Decision (Jake, Nov 2026): when Ops' morning rules are switched on, they use Ops' own defaults, not Make's numbers.**
Make's Ad Agent is still on AUTO today (Ad Agent tab, EP Revenue & Metrics sheet) and acts on every ad set in the account. Ops' rules apply only to campaigns built in Ops, and only when all three locks are open: `OPS_LIVE=1`, `META_ADS_LIVE=live`, and Make's Ad Agent mode OFF. Switch Make off before switching Ops' rules on, so two systems never act on the same ad sets.

| | Ops (`RULE_DEFAULTS` in `lib/ops/adsplan.js`, `ensureRules` in `lib/ops/adsdraft.js`) | Make's Ad Agent (as read from the sheet) |
|---|---|---|
| Turn off | below **1.2×** return, after **$40** spent | pause below **1.5×**, after **$40** spent; also a "no sale" cutoff at **$75** |
| Raise | at **1.5×** or better | scale at **2.0×**; "golden" at **3.0×** also widens audiences |
| Step | **+20%**, at most every **48 hours** | +20% steps; days between raises set on the sheet |
| Ceiling | **$60** a day per ad set (editable per campaign) | a "Max daily budget per ad set" cell on the sheet |
| Leads | raise at **$1.50** or less per lead, turn off above **$2.50** | target cost per lead **$2** |
| Traffic campaigns | no automatic rules | judged like the rest |
| Extra guards | real sales (Kit and Circle) can lower the number, never raise it; a raise needs matched real sales; every action is logged and reversible | needs 3 purchases before scaling |

Why Ops' lower turn-off line: the goal is at least $1.50 back for every $1 spent, sustained. The 1.2× line turns off ads that are clearly losing; the 1.5× raise line only scales ads that are already at the goal, so there is a gap where an ad is left to keep learning. Both are editable on each campaign page and in Ads › Settings.

These rules only change Meta for a step a director has switched On (Ads › Autonomy, every step starts as Recommend only), within that step's limits (5 pauses a day, 20% of the total daily budget, 30 changes an hour). See "Ads › Autonomy, Build 1" at the end of ops-handoff.md.

**Campaigns made outside Ops (Build 2).** The same numbers apply to campaigns made in Meta that a director has adopted (Ads › Autonomy › Campaigns under Ops' rules): 1.2× turn-off, 1.5× raise, $40 minimum, +20% every 48 hours (cost per lead: $2.50 and $1.50), each editable per campaign, with no ceiling. Make's Ad Agent still pauses below 1.5× and scales at 2.0×, so the two disagree for an ad set between 1.2× and 1.5× (Make pauses, Ops leaves it) and between 1.5× and 2.0× (Ops raises, Make waits); "Make and Ops side by side" on the Autonomy page counts exactly those. See "Ads › Autonomy, Build 2" at the end of ops-handoff.md.
