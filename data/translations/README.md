# Translations for social posts

The EP Sanskrit library (`data/sanskrit-library.json`, 254 verses tagged with its 89 concepts) is always included; files here add to it.

Ops › Social makes **yoga concept**, **storytelling carousel** and **Sanskrit translation** posts from the files in this folder.
The poster searches a concept, then a passage, and the chosen passage's Devanāgarī, IAST and translation are copied onto the
slides exactly as they are written here. Nothing is retyped or written by a machine, so what is in these files is what goes out.

## Adding translations

1. On GitHub, open `embodiedphilosophy/ep-ops` › `data/translations` › **Add file › Upload files**.
2. Drop in one file per text (JSON or CSV, formats below) and press **Commit changes** (straight to `main` is fine).
3. Vercel redeploys Ops in a few minutes; the new passages then show in the search. Uploading a file with the same name replaces it.

`README.md` and `example.json` are never read as translations.

## JSON (one file per text)

```json
{
  "work": "Spandakārikā",
  "author": "Vasugupta",
  "translator": "Jacob Kyle",
  "verses": [
    {
      "ref": "1.1",
      "devanagari": "…",
      "iast": "…",
      "translation": "…",
      "concepts": ["spanda", "śakti", "recognition"],
      "note": "optional, never shown on a post"
    }
  ]
}
```

## CSV (a spreadsheet saved as CSV, one passage a row)

Headers: `work, author, translator, ref, devanagari, iast, translation, concepts`. Separate several concepts with `;`
(`spanda; śakti`). `work`, `author` and `translator` can be left empty on rows after the first only if every row is the same
text, so it is simplest to fill them on every row.

## What each passage needs

- `translation`, and `iast` or `devanagari` (both is best). A passage without them is skipped.
- `concepts`: the yoga concepts the passage is about. This is what "Search yoga concepts" lists, so tag generously, spelt
  the way you want them shown on the cover (with diacritics). Search ignores diacritics, so `sakti` finds `śakti`.
- `ref`: the verse or section number, shown on the slide and in the credit line.
