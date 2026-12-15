// The daily Substack check: reads Tarka's public posts and moves every piece whose draft has gone live to Republished, with its public
// link and date. A Substack draft keeps its id when it is published, so the id is the match; a piece pasted by hand (no draft id) is
// matched by its title. Then it looks for posts that went out before Ops (lib/ops/tarkamatch.js). Read only on Substack.
import { pipeline, markLive, setSetting } from './tarka';
import { livePosts, sameTitle } from './substack';
import { findPastMatches } from './tarkamatch';

export async function syncLive() {
  const [waiting, posts] = await Promise.all([pipeline('insubstack'), livePosts(50)]);
  const moved = [];
  for (const d of waiting) {
    const post = posts.find(p => d.substack_draft_id && p.id === String(d.substack_draft_id)) || (!d.substack_draft_id && posts.find(p => sameTitle(p.title, d.prep?.title || d.title)));
    if (post) { await markLive(d.id, post); moved.push({ id: d.id, title: d.prep?.title || d.title, url: post.url }); }
  }
  // posts that went out before Ops (or by hand, without a link): new probable matches for Republished
  const past = await findPastMatches().catch(e => ({ error: e.message, candidates: 0 }));
  const out = { at: new Date().toISOString(), checked: waiting.length, moved: moved.length, pastCandidates: past.candidates || 0 };
  await setSetting('lastSync', out);
  return { ...out, pieces: moved };
}
