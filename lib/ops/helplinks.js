// Where "What to do" links point in the Handbook. One place, so that when the break-fix pages are named and their headings settled, only
// this changes. Until then a link searches the Handbook for the words, which finds the entry wherever it is written.
// (A page address is /ops/handbook/<slug>#<heading>; give a check { slug, anchor } here and it uses that instead of searching.)
export const HELP = {};
export const handbookFor = (key, q) => {
  const h = HELP[key];
  return h?.slug ? `/ops/handbook/${h.slug}${h.anchor ? `#${h.anchor}` : ''}` : `/ops/handbook?q=${encodeURIComponent(q || key)}`;
};
