// The leave log's pure rules (no imports): what an entry is, who may change it, and the return briefing. Plain node can test them.
export const LL_TAB = 'Leave Log';
export const LL_COLS = ['id', 'kind', 'what', 'detail', 'area', 'who', 'when', 'status', 'cost', 'added_by', 'closed_by', 'closed_at'];
export const KINDS = ['Decision', 'Issue', 'Waiting for Jake'];
export const AREAS = ['Programs', 'Students', 'Email', 'Ads', 'Money', 'Tech', 'Faculty', 'Other'];
export const STATUSES = ['Open', 'Done'];

export const parseCost = s => { const n = Number(String(s ?? '').replace(/[^0-9.\-]/g, '')); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0; };
export const money = n => `$${n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
export const toEntry = v => ({ id: v.id || '', kind: KINDS.includes(v.kind) ? v.kind : 'Issue', what: String(v.what || ''), detail: String(v.detail || ''), area: AREAS.includes(v.area) ? v.area : 'Other',
  who: String(v.who || ''), when: String(v.when || ''), status: /^done$/i.test(v.status || '') ? 'Done' : 'Open', cost: parseCost(v.cost), added_by: v.added_by || '', closed_by: v.closed_by || '', closed_at: v.closed_at || '' });
export const isOpen = e => e.status !== 'Done';

// Matt and the directors change anything; everyone else adds, and closes or reopens what they added or what is theirs.
// who: { lead, name }
export const mayEdit = (e, who) => !!who.lead;
export const mayClose = (e, who) => !!who.lead || (!!who.name && (e.added_by === who.name || e.who === who.name));

const dayWord = d => /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : '';
const daysBetween = (a, b) => Math.max(0, Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5));
const byWhen = (a, b) => String(a.when).localeCompare(String(b.when));

// Jake's return briefing: decisions by area, issues still open, what waits for him (oldest first), and the money spent.
export function briefing(entries, today) {
  const all = entries.map(e => (e.cost === undefined ? toEntry(e) : e));
  const decisions = AREAS.map(area => ({ area, items: all.filter(e => e.kind === 'Decision' && e.area === area).sort(byWhen) })).filter(g => g.items.length);
  const issues = all.filter(e => e.kind === 'Issue' && isOpen(e)).sort(byWhen);
  const solved = all.filter(e => e.kind === 'Issue' && !isOpen(e)).length;
  const waiting = all.filter(e => e.kind === 'Waiting for Jake' && isOpen(e)).sort(byWhen).map(e => ({ ...e, days: e.when ? daysBetween(e.when, today) : 0 }));
  const spent = all.filter(e => e.cost > 0).sort(byWhen);
  const total = Math.round(spent.reduce((n, e) => n + e.cost, 0) * 100) / 100;
  const line = e => `- ${[dayWord(e.when), e.what].filter(Boolean).join(': ')}${e.detail ? ` (${e.detail.replace(/\s+/g, ' ')})` : ''}${e.who ? ` — ${e.who}` : ''}`;
  const out = [`While you were away (as of ${dayWord(today)})`, ''];
  out.push('DECISIONS MADE'); if (!decisions.length) out.push('- None recorded.');
  for (const g of decisions) { out.push(`${g.area}:`); out.push(...g.items.map(line)); }
  out.push('', 'OPEN ISSUES'); out.push(...(issues.length ? issues.map(e => `${line(e)} [${e.area}]`) : ['- None open.']));
  out.push('', 'WAITING FOR YOU (oldest first)'); out.push(...(waiting.length ? waiting.map(e => `${line(e)} [${e.area}${e.days ? `, ${e.days} ${e.days === 1 ? 'day' : 'days'} waiting` : ''}]`) : ['- Nothing waiting.']));
  out.push('', `MONEY SPENT: ${money(total)}`); out.push(...spent.map(e => `- ${[dayWord(e.when), e.what].filter(Boolean).join(': ')} — ${money(e.cost)}`));
  return { decisions, issues, solved, waiting, spent, total, text: out.join('\n') };
}
