// Ads › Suggestions: "Build the draft". One button makes a real, UNSENT, PAUSED-by-design draft through the machinery that already exists (createDraft, relaunch, useLibraryAudience, refreshDraft):
// nothing here talks to Meta except the interest search the draft already does (a read). A person reviews it, edits it and presses Launch (lib/ops/adslaunch.js).
//   widen / relaunch  the usual relaunch (adsrelaunch.js): same audiences, pictures, link, budget; fresh copy. A widen then swaps the untried audiences in (useLibraryAudience).
//   new               createDraft from the launch: fresh copy, audiences from the Audience library (Meta's interest search fills gaps), dates and budget from the launch and its playbook.
//   pictures          any ad with no picture gets the next best library picture for the offer (rankPictures), cut to the four ad sizes by the existing crop pipeline. No picture is ever drawn or
//                     given words here: laying a headline over a picture would need a new image generator, which this does not add. The review page's note is how a person asks for that.
import { createDraft, refreshDraft, launchById, eventOf, markEdited } from './adsdraft';
import { relaunch } from './adsrelaunch';
import { useLibraryAudience } from './adsdraft';
import { createRow, getRow, listRows, updateRow } from './adsstore';
import { artChoices, launchArt, cropFrom, CROP_FOCUS } from './adsimages';
import { creativeView } from './adscreative';
import { ask, keyIsSet } from './adsask';
import { verifyClaim, vocabulary, checkTopicWords } from './insightsverify';
import { loadInputs, saveState, readStates } from './adsqueue';
import { buildQueue, rankPictures } from './adsqueuemath';

const plainError = m => Object.assign(new Error(m), { user: true });
const hasAll = x => ['9:16', '4:5', '1:1', '1.91:1'].every(k => /^(https?:|data:image)/.test(x.images?.[k] || ''));

// ---- Pictures
async function pictureChoices(ev) {
  const cover = await launchArt({ ev }), lib = await artChoices({ ev, limit: 60 }).catch(() => []);
  const sales = (await creativeView().catch(() => null))?.groups?.find(g => g.key === 'sales');
  return { cover, ranked: rankPictures(lib, sales?.images || []) };
}
// The ranked gallery for one ad's "Suggest a change" (library art only: that is what the picture swap accepts)
export async function rankedGallery(tree) {
  const launch = tree.campaign.launch_id ? await launchById(tree.campaign.launch_id) : null;
  return (await pictureChoices(launch ? await eventOf(launch) : null)).ranked.slice(0, 12).map(a => ({ id: a.id, name: a.name, note: a.note, tier: a.tier, overused: a.overused }));
}
async function fillPictures(draftId, ev) {
  const notes = [], rows = (await listRows('creatives', { campaign_id: draftId })).sort((a, b) => a.position - b.position), need = rows.filter(x => x.kind === 'image' && !hasAll(x));
  if (!need.length) return notes;
  const { cover, ranked } = await pictureChoices(ev), used = new Set(rows.filter(hasAll).map(x => x.source)), pool = [...(cover ? [cover] : []), ...ranked].filter(a => !used.has(a.source));
  let c = await getRow('campaigns', draftId);
  for (const x of need) {
    let done = false;
    while (!done && pool.length) {
      const a = pool.shift();
      try { await updateRow('creatives', x.id, { name: `Ad ${x.position}`, images: await cropFrom(a, `${draftId}/${x.position}`), source: a.source }); c = await updateRow('campaigns', draftId, { meta_settings: markEdited(c, 'creatives', x.position) }); done = true; } catch { /* that picture could not be cut: try the next one */ }
    }
    if (!done) notes.push(`Ad ${x.position} has no picture yet: there were no more library pictures for this offer. Choose or upload one.`);
  }
  return notes;
}
// Cut the picture again with another point of focus (the four sizes). Only possible for library art: an uploaded picture's original is not kept.
export async function recrop(campaignId, creativeId, focus, who) {
  const c = await getRow('campaigns', campaignId), x = await getRow('creatives', creativeId); if (!c || !x || x.campaign_id !== campaignId) throw plainError('No such ad');
  if (!CROP_FOCUS.some(f => f[0] === focus)) throw plainError('Choose where the picture should be centred.');
  const launch = c.launch_id ? await launchById(c.launch_id) : null, ev = launch ? await eventOf(launch) : null, cover = await launchArt({ ev });
  const art = [...(cover ? [cover] : []), ...await artChoices({ ev, limit: 200 })].find(a => a.source === x.source);
  if (!art) throw plainError('This picture was uploaded, so Ops no longer has the original to cut again. Upload it again, or leave a note for the picture to be changed.');
  await updateRow('creatives', x.id, { images: await cropFrom(art, `${campaignId}/${x.position}`, focus) });
  await updateRow('campaigns', campaignId, { meta_settings: markEdited(c, 'creatives', x.position, who) });
}

// ---- Notes from whoever reviews: kept on the draft (who and when) and in its history
export async function addReviewNote(campaignId, { ad = 0, text }, who) {
  const c = await getRow('campaigns', campaignId); if (!c) throw plainError('No such campaign');
  const t = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 500); if (t.length < 3) throw plainError('Write a few words for the note.');
  const note = { at: new Date().toISOString(), by: who, ad: Math.max(0, Math.min(5, Number(ad) || 0)), text: t };
  await updateRow('campaigns', campaignId, { meta_settings: { ...c.meta_settings, review_notes: [...(c.meta_settings.review_notes || []), note] } });
  await createRow('actions', { campaign_id: campaignId, kind: 'review_note', by: who, dry_run: false, detail: `${note.ad ? `Ad ${note.ad}: ` : ''}${t}` }).catch(() => {});
  return note;
}

// ---- The "why", worded by the model from verified numbers only (the same pattern as the weekly read): it cites the numbers by id, every number must match, nothing may be promised, no outside claim is sent.
const PROMISE = /\b(will|won't|guarantee[ds]?|guaranteed|double[ds]?|doubling|triple[ds]?|certain(?:ly)?|surely|definitely|always|ensure[ds]?|sure to|bound to)\b/i;
const GLUE = 'ads ad offer offers returned return spent spend purchases purchase customers customer people campaign campaigns bought again days day last quiz got took raise line real sales counted run whole audience picture pictures best better first within took results result worked working untried new'.split(' ');
const SYSTEM = 'You help the team of a small online school read its own ad numbers. You are given numbers with ids (m1, m2 ...). Write ONE or TWO plain, warm sentences that restate what those numbers say about this suggestion. Use only the numbers given, exactly as written. No advice, no cause, no promise of a result, no outside facts, no links. Answer with JSON only: {"why":{"text":"...","metric_ids":["m1"]}}';
export async function wordWhy(card) {
  if (!keyIsSet() || !card.numbers?.length) return '';
  const metrics = card.numbers.map(n => ({ id: n.id, label: n.label, value: n.value, unit: n.unit, text: n.text })), byId = new Map(metrics.map(m => [m.id, m]));
  const r = await ask(SYSTEM, { kind: 'suggestion_why', headline: card.headline, metrics }, { timeoutMs: 20000, maxTokens: 400 });
  const w = r.state === 'ok' ? r.json?.why : null; if (!w) return '';
  const text = String(w.text || '').trim(), ids = Array.isArray(w.metric_ids) ? w.metric_ids.map(String) : [];
  if (verifyClaim(text, ids, byId, [card.headline])) return '';
  if (PROMISE.test(text) || /@|https?:|www\./i.test(text) || text.length > 320) return '';
  const vocab = vocabulary([card.headline, ...metrics.map(m => m.label), ...GLUE]);
  return checkTopicWords(text, vocab).length ? '' : text;
}

// ---- The button. One at a time per suggestion: a second press gets the first one's answer.
const working = new Map();
export function buildFromSuggestion(id, who, opts = {}) {
  if (working.has(id)) return working.get(id);
  const p = run(id, who, opts).finally(() => working.delete(id));
  working.set(id, p);
  return p;
}
async function run(id, who, opts) {
  const { inp } = await loadInputs(), have = (await readStates())[id];
  if (have?.state === 'built' && inp.campaigns.some(c => c.id === have.draft_id && c.status === 'draft')) return { id: have.draft_id, existing: true, notes: ['A draft was already built from this suggestion, so it was not made again.'] };
  const open = { ...inp.states }; delete open[id];
  const card = buildQueue({ ...inp, states: open }).cards.find(c => c.id === id && c.status === 'suggested');
  if (!card) throw plainError('That suggestion isn’t on the list any more. Open Suggestions again to see what stands now.');
  let draftId, notes = [];
  if (card.kind === 'new') {
    const launch = await launchById(card.launch_id); if (!launch) throw plainError('That launch isn’t there any more.');
    const made = await createDraft({ launch, goal: 'Purchase', structure: 'test', who, fill: async (d, ctx) => { await refreshDraft(d.id, 'copy', ctx); await refreshDraft(d.id, 'audiences', ctx); } });
    draftId = made.id; notes = [...(made.meta_settings.notes || [])];
  } else {
    const r = await relaunch(card.source_campaign_id, { who });
    draftId = r.campaign.id; notes = [...(r.notes || [])];
    if (r.existing) notes.push('A draft made from this campaign was already waiting, so that one is used.');
    else if (card.kind === 'widen') {
      const sets = (await listRows('adsets', { campaign_id: draftId })).sort((a, b) => a.position - b.position);
      if (r.campaign.structure !== 'test') notes.push('This draft is Advantage+ (Meta finds the audience), so the untried audiences were not swapped in. Switch it to a targeting test and use the Audience library on step 1.');
      else {
        let n = 0;
        for (const [i, a] of sets.entries()) { const aud = card.candidates[i] && await getRow('audiences', card.candidates[i].id); if (!aud) break; await useLibraryAudience(draftId, a.id, aud); n++; }
        if (n) notes.push(`${n} untried audience${n === 1 ? '' : 's'} swapped into the ad sets.`);
      }
    }
  }
  const c0 = await getRow('campaigns', draftId), launch = c0.launch_id ? await launchById(c0.launch_id) : null;
  notes.push(...await fillPictures(draftId, launch ? await eventOf(launch) : null));
  const why = await wordWhy(card).catch(() => ''), built_at = new Date().toISOString();
  const snapshot = { id, kind: card.kind, kind_label: card.kind_label, headline: card.headline, lines: card.lines, contains: card.contains, floor_line: card.floor_line, confidence: card.confidence, note: card.note, why: card.why, numbers: card.numbers, idea_keys: card.idea_keys || [], candidates: card.candidates || [], offer: card.contains?.offer || '', control: card.control || null, source_campaign_id: card.source_campaign_id || '', own_life: card.own_life || null };
  const c1 = await getRow('campaigns', draftId);
  await updateRow('campaigns', draftId, { meta_settings: { ...c1.meta_settings, notes: [...new Set([...(c1.meta_settings.notes || []), ...notes])], suggestion: { ...snapshot, built_at, built_by: who, why_worded: why, ...(opts.auto ? { auto: true } : {}) } } });
  await createRow('actions', { campaign_id: draftId, kind: 'suggestion_draft', by: who, dry_run: false, detail: `${opts.auto ? 'Draft built automatically by Ops, waiting for a person’s approval, from' : 'Draft built from'} the suggestion “${card.headline}”` }).catch(() => {});
  await saveState(id, { state: 'built', draft_id: draftId, built_at, built_by: who, snapshot, why_worded: why, ...(opts.auto ? { auto: true, waiting_for_approval: true } : {}) }, who);
  return { id: draftId, existing: false, notes, why_worded: !!why };
}
