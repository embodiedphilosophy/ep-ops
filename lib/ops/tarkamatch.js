// Posts that ran on Tarka's Substack before Ops existed: each is matched by title against the archive's articles, and the probable
// matches wait in Republished for a person to say "same piece" or "not a match". Nothing is marked without that yes, because a
// republished piece often has a changed title, and some titles are close without being the same essay. Reads Substack's public list
// of posts (no sign-in). Runs with the daily check, and on "Look for matches now".
import { allPieces, getSettings, setSetting, confirmPastPost, plain } from './tarka';
import { allPosts } from './substack';

const STOP = new Set(['the', 'a', 'an', 'and', 'of', 'in', 'on', 'to', 'for', 'with', 'is', 'as', 'at', 'by', 'from', 'or', 'its', 'what', 'how', 'why', 'part']);
const words = t => plain(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(w => w && !STOP.has(w));
// 0 to 1: half how much of the shorter title is in the longer, half how much they share overall
function similarity(a, b) {
  const A = new Set(words(a)), B = new Set(words(b));
  if (!A.size || !B.size) return 0;
  if ([...A].join(' ') === [...B].join(' ')) return 1;
  const both = [...A].filter(w => B.has(w)).length;
  if (Math.min(A.size, B.size) < 2 && both < Math.max(A.size, B.size)) return 0;
  return 0.5 * both / Math.min(A.size, B.size) + 0.5 * both / new Set([...A, ...B]).size;
}
const THRESHOLD = 0.6;

// Look again: every published post not already tied to a piece, and not already decided, gets its best archive article if close enough
export async function findPastMatches() {
  const [pieces, posts, s] = await Promise.all([allPieces(), allPosts(), getSettings()]);
  const decided = s.pastDecided || {};
  const linked = new Set(pieces.flatMap(d => [d.substack_post_id, d.substack_draft_id]).filter(Boolean).map(String));
  const archive = pieces.filter(d => d.source === 'archive' && d.status !== 'republished');
  const found = [];
  for (const post of posts) {
    if (linked.has(post.id) || decided[post.id] === 'yes') continue;
    let best = null;
    for (const d of archive) {
      if ((decided[post.id + ':' + d.id]) === 'no') continue;
      const score = Math.max(similarity(post.title, d.title), post.subtitle ? similarity(`${post.title} ${post.subtitle}`, d.title) * 0.95 : 0);
      if (score >= THRESHOLD && (!best || score > best.score)) best = { score, id: d.id };
    }
    if (best) found.push({ post, pieceId: best.id, score: Math.round(best.score * 100) / 100 });
  }
  const run = { at: new Date().toISOString(), posts: posts.length, candidates: found.length };
  await setSetting('pastMatches', found);
  await setSetting('pastRun', run);
  return { ...run, found };
}
// The matches waiting for a person, with the archive article each one names
export async function pastMatches() {
  const [pieces, s] = await Promise.all([allPieces(), getSettings()]);
  const byId = new Map(pieces.map(d => [d.id, d]));
  return {
    run: s.pastRun || null,
    rows: (s.pastMatches || []).map(m => ({ ...m, piece: byId.get(m.pieceId) })).filter(m => m.piece && m.piece.status !== 'republished')
      .map(({ piece, ...m }) => ({ ...m, piece: { id: piece.id, title: piece.title, author: piece.author, published: piece.published, url: piece.url, status: piece.status } })),
  };
}
export async function decidePast(postId, pieceId, yes, who) {
  const s = await getSettings();
  const m = (s.pastMatches || []).find(x => x.post.id === String(postId) && x.pieceId === pieceId);
  if (!m) throw new Error('That match isn’t waiting any more. Reload the page.');
  const decided = { ...(s.pastDecided || {}) };
  if (yes) { await confirmPastPost(pieceId, who, m.post); decided[m.post.id] = 'yes'; }
  else decided[`${m.post.id}:${pieceId}`] = 'no';
  await setSetting('pastDecided', decided);
  await setSetting('pastMatches', (s.pastMatches || []).filter(x => x !== m && !(yes && x.pieceId === pieceId)));
  return { ok: true };
}
