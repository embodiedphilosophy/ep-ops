// Splitting a passage into sentences, the same way in the browser (the passage picker) and on the server (the renderer checks that an
// excerpt is the passage's own words), so an excerpt's id ("<passage>~<first>-<last>") always names the same sentences.
export const splitSentences = text => String(text || '').split(/(?<=[.!?…][”’"')\]]?)\s+(?=[“‘"(A-Z0-9À-ž])/).map(s => s.trim()).filter(Boolean);
export const MAX_CARD_TEXT = 700; // the longest passage a translation slide holds legibly
export const excerptOf = (text, a, b) => splitSentences(text).slice(a, b + 1).join(' ');
