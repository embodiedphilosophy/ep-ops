// "What stands out" on Ads › Quiz: a few short statements WRITTEN BY CODE from the quiz's counts. No model, no advice, no causes: each one only restates numbers that are on the page.
// A statement is made only when its group is big enough (MIN_QUIZ people, and a cell of a two-way breakdown at least 5), and the same threshold decides when to say "not enough people yet".
import { MIN_QUIZ } from './insightsverify.js';

const pc = (a, b) => Math.round((a / b) * 100);
const list = names => names.length < 3 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
const plural = (n, one, many) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

// → { list: [string], note: string }
export function standOut(p) {
  const now = p.people.now, prev = p.people.prev, out = [];
  if (now < MIN_QUIZ) return { list: [], note: `Not enough people yet to say much: ${plural(now, 'person has', 'people have')} finished the quiz in ${p.thisLabel}, and we start saying what stands out from ${MIN_QUIZ}. The counts below are still right; they are just early.` };
  const comparable = p.hasPrev && prev >= MIN_QUIZ;

  // 1. the most common result (or the tie), with last period's share when it was big enough
  const top = p.rasas[0];
  if (top) {
    const tied = p.rasas.filter(r => r.now === top.now);
    if (tied.length > 2) out.push(`${tied.length} results are level as the most common, with ${plural(top.now, 'person', 'people')} each (${pc(top.now, now)}% of ${now.toLocaleString('en-US')}).`);
    else if (tied.length > 1) out.push(`${list(tied.map(r => r.name))} are level as the most common results, with ${plural(top.now, 'person', 'people')} each (${pc(top.now, now)}% of ${now.toLocaleString('en-US')}).`);
    else {
      let s = `${top.name} is the most common result: ${pc(top.now, now)}% (${top.now.toLocaleString('en-US')} of ${now.toLocaleString('en-US')})`;
      if (comparable) { const was = pc(top.prev, prev), d = pc(top.now, now) - was; s += Math.abs(d) < 2 ? `, about the same as in ${p.prevLabel} (${was}%, ${top.prev} of ${prev}).` : `, ${d > 0 ? 'up' : 'down'} from ${was}% (${top.prev} of ${prev}) in ${p.prevLabel}.`; }
      else s += '.';
      out.push(s);
    }
  }
  // 2. how many finished, against the period before
  if (comparable) { const d = pc(now - prev, prev); out.push(`${plural(now, 'person', 'people')} finished the quiz in ${p.thisLabel}, compared with ${prev.toLocaleString('en-US')} in ${p.prevLabel}${d === 0 ? ' (no change)' : ` (${d > 0 ? 'up' : 'down'} ${Math.abs(d)}%)`}.`); }

  // 3. the biggest gap between one result and everyone, on any question: the one place where a result differs most (only a result with MIN_QUIZ people and a visible cell)
  let best = null;
  for (const q of p.questions || []) {
    if (q.total.now < MIN_QUIZ) continue;
    for (const row of q.cross.rows) {
      if (row.base < MIN_QUIZ) continue;
      for (const c of row.cells) {
        if (c.count === null) continue;
        const all = q.answers.find(a => a.key === c.key); if (!all) continue;
        const gap = c.pct - (all.now / q.total.now) * 100;
        if (gap >= 15 && (!best || gap > best.gap)) best = { gap, q, row, c, all };
      }
    }
  }
  if (best) out.push(`Of the ${best.row.base.toLocaleString('en-US')} people who got ${best.row.name}, ${Math.round(best.c.pct)}% (${best.c.count}) chose “${best.q.answers.find(a => a.key === best.c.key).answer}” for “${best.q.label}”, compared with ${pc(best.all.now, best.q.total.now)}% (${best.all.now} of ${best.q.total.now}) of everyone who answered.`);

  // 4. the most common answer to one question: the stuck-point question, else the practice stage, else what draws them (never the one a statement above already used)
  const q4 = ['edge', 'stage', 'draw'].map(key => (p.questions || []).find(x => x.key === key)).find(x => x && x.answers[0] && x.total.now >= MIN_QUIZ && x !== best?.q);
  if (q4) {
    const a = q4.answers[0], tied = q4.answers.filter(x => x.now === a.now);
    out.push(tied.length > 2 ? `No single answer stands out for “${q4.label}”: ${tied.length} answers are level at ${plural(a.now, 'person', 'people')} each (${pc(a.now, q4.total.now)}% of the ${q4.total.now.toLocaleString('en-US')} who answered).`
      : tied.length > 1 ? `For “${q4.label}”, ${list(tied.map(x => `“${x.answer}”`))} are level at ${plural(a.now, 'person', 'people')} each (${pc(a.now, q4.total.now)}% of the ${q4.total.now.toLocaleString('en-US')} who answered).`
      : `The most common answer to “${q4.label}” is “${a.answer}”: ${pc(a.now, q4.total.now)}% (${a.now.toLocaleString('en-US')} of ${q4.total.now.toLocaleString('en-US')} who answered).`);
  }
  // 5. where most people started the quiz, from the events
  const started = p.funnel?.find(x => x.key === 'Quiz Started'), email = p.funnel?.find(x => x.key === 'Email Submitted');
  if (started && started.now >= MIN_QUIZ && email) {
    let s = `${started.now.toLocaleString('en-US')} people started the quiz and ${email.now.toLocaleString('en-US')} (${pc(email.now, started.now)}%) went on to give their email`;
    if (comparable && started.prev >= MIN_QUIZ) s += `, compared with ${pc(email.prev, started.prev)}% (${email.prev} of ${started.prev}) in ${p.prevLabel}`;
    out.push(s + '.');
  }
  // 6. the most common source, or the fact that the biggest group arrived with no tag at all
  const srcs = p.from?.source?.rows || [], src = srcs[0], srcTied = srcs.filter(x => src && x.now === src.now);
  if (src && src.now > 0) out.push(srcTied.length > 1 ? `${srcTied.length} sources are level as the most common, with ${plural(src.now, 'person', 'people')} each (${pc(src.now, now)}% of ${now.toLocaleString('en-US')}).`
    : src.key === '' ? `The biggest group (${pc(src.now, now)}%, ${src.now.toLocaleString('en-US')} of ${now.toLocaleString('en-US')}) arrived with no source tag; where they came from is not recorded.`
    : `The most common source is “${src.label}”: ${pc(src.now, now)}% (${src.now.toLocaleString('en-US')} of ${now.toLocaleString('en-US')}).`);
  const dev = p.device?.[0], devTotal = (p.device || []).reduce((n, d) => n + d.now, 0);
  if (dev && devTotal >= MIN_QUIZ && dev.now > 0 && !(p.device[1] && p.device[1].now === dev.now)) out.push(`The most common device is a ${dev.label.toLowerCase()}: ${pc(dev.now, devTotal)}% (${dev.now.toLocaleString('en-US')} of ${devTotal.toLocaleString('en-US')} who started the quiz).`);
  return { list: out.slice(0, 6), note: '' };
}
