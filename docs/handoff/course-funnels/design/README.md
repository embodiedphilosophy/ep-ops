# Design references

Approved on Jake's Claude Design canvas, "Evergreen Landing Pages — Wisdom School & Meditation Pass"
(https://claude.ai/code/artifact/5f990b5d-bf97-46fd-ad35-187cb61d6ffa), pages "PWYC thank-you & offer",
"Offer paths in Ops", "Course landing page versions" and "Meditation Pass thank-you". Two copies of each artboard are here:

- `*.jpg`: a full-length picture of the artboard. Drawn locally from the source (not the canvas viewer), so the fonts and
  spacing are close but not pixel-exact. Use them for layout and hierarchy.
- `source/*.dc.html`: the artboard's source. **This is the exact reference**: every colour, size, spacing and word is in the
  inline styles and text. How to read one:
  - The markup is inside `<x-dc>`. `{{name}}` is filled from `renderVals()` in the `<script type="text/x-dc">` at the bottom;
    `<sc-for list="{{rows}}" as="r">` repeats its children for each item; `<sc-if value="{{x}}">` shows them when x is true.
  - The data per path or version (titles, copy, prices) is the object at the top of `renderVals()`. Several artboards are
    the same file with a different default (e.g. `PWYC-ThankYou-A/B/C` differ only in which funnel; `LP-*` only in `version`; `MP-ThankYou-*` only in plan and state).
  - `/_blob/<id>` pictures are Kalighat cut-outs from ep-website `public/`: f212c5… = rui-fish, 161c51… = yogi-shiva,
    c028c8… = yogi-padmasana, 4298f3… = savitri-yama, 09a2f6… = apsara-horn, c8a57a… = holyman-tigers.
  - The gold strip on top of the `LP-*` artboards ("Landing page version: …") is a canvas label. Not on the site.

| File | What it shows | Built in |
|---|---|---|
| LP-Free | Course landing page, version **free**: Module 1 free, no price on the page | ep-website |
| LP-FreePWYC | Version **free_pwyc**: Module 1 free + pay what you can (the Śiva Sūtras build) | ep-website |
| LP-PWYC | Version **pwyc**: pay what you can only | ep-website |
| PWYC-ThankYou-A / B / C | Thank-you page with the next offer for the three example funnels: A Śiva Sūtras → 30-Day Chakra Sādhanā, B the anatomy courses → 2025 TT Workshop Bundle, C the mind courses → Buddhist Psychology certificate (desktop) | ep-website |
| PWYC-ThankYou-Phone | The same, phone width (Śiva Sūtras) | ep-website |
| PWYC-ThankYou-Expired | After the 72 hours: welcome stays, offer says plainly it has ended | ep-website |
| PWYC-Checkout-Unticked / Ticked | Offer checkout on our page: summary, add-on box, Pay button are ours; dashed area = Stripe's Payment Element | ep-website |
| MP-ThankYou / -Switched / -Phone | Meditation Pass thank-you: switch to Wisdom School or Plus, and the page after switching | ep-website (+ Circle setup) |
| OP-Index | Ops › Programs › Offer paths (list) | ep-ops |
| OP-NewPath | New offer path, step 1: choose the landing page version | ep-ops |
| OP-Editor | The editor (step 3, the next offer) with live preview and go-live checks | ep-ops |
| OP-Templates | Step 3 for each of the three templates: season picker, course / pathway / Workshop Bundle builder, certificate picker | ep-ops |
| OP-Touchpoints | Where paths show up elsewhere in Ops (Library, Launches, Ads, Settings) | ep-ops |
| OP-Spec | The system design as approved (superseded in detail by HANDOFF.md where they differ) | both |

The course page (`/learn/<course>`, the "dashboard") has no canvas artboard: it is the page already built on branch
`claude/shiva-sutras-free-module-funnel`, described with screenshots in Jake's doc "Free first module course funnel: page
template brief" (https://claude.ai/artifact/EimTKMFBkAmK73g3Q9Bbpa).
