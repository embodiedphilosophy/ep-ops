// The session reminder email ("We begin in one hour."), built the way EP's hand-made reminders are (studied 9 Dec 2026 from
// Kit: Tasting the Real 27476244, the Weekend Practicum 27489517, The Contemplative Heart 26982950): logo band; a gold eyebrow;
// the heading; "Dear {first name},"; one paragraph with the session in bold and the start and end in ET and UK; the amber
// "Join the session on Zoom →" button; the meeting ID; a rule; an optional "Before we start" list; the recording line;
// "See you shortly," and Jacob's signature; an optional "Trouble joining?" band; the dark footer.
// Made as Kit's own editor blocks (content_tree), so it opens editable in Kit like the hand-made ones; plus the same email
// as HTML, for the fallback when Kit refuses blocks. lib/ops/reminders.js sends it; app/ops/programs/HourDialog.js edits it.
import { C, F } from '../scaffolding';
import { minutesOf } from './templates/facts';

export const LOGO = 'https://embed.filekitcdn.com/e/x8NRZ83fCR5nzjGX8kcfRN/sNy6tXg8PBU4u8j7rBoKXX';
export const MARK = 'https://embed.filekitcdn.com/e/x8NRZ83fCR5nzjGX8kcfRN/2EUaDr5877kQGXdy9Lae7T';
export const FIRST_NAME = '{{ subscriber.first_name | default: "friend" }}';

// The wording, every part editable (the pop-up and the rule keep it as template_json). {placeholders} fill themselves in.
export const DEFAULT_TEMPLATE = {
  subject: 'We begin {soon}: {title}',
  preview: 'Live at {time} ET / {uk} UK. Here’s your Zoom link.',
  eyebrow: '{program}',
  heading: 'We begin {soon}.',
  greeting: 'Dear {first name},',
  intro: '{Day’s} {kind}, **{title}**, starts **at {time} ET / {uk} UK** on Zoom and runs until {end} ET / {end_uk} UK{with}. Find a quiet seat and join a few minutes early so we can begin together.',
  button: 'Join the session on Zoom →',
  checklist: '',
  closing: 'Can’t make it live? The recording will be shared after the session.',
  signoff: 'See you shortly,',
  name: 'Jacob Kyle',
  title_line: 'Founding Director, Embodied Philosophy',
  trouble: '',
};
export const TEMPLATE_KEYS = Object.keys(DEFAULT_TEMPLATE);
// The Sahṛdaya Upāya Weekend Practicum version (from Kit 27489517): mentees only, a short note, the checklist, a help band
export const PRACTICUM_TEMPLATE = {
  ...DEFAULT_TEMPLATE,
  preview: 'We begin at {time} ET / {uk} UK. Your Zoom link is inside.',
  eyebrow: 'Sahṛdaya Upāya · Weekend Practicum',
  greeting: 'Hi {first name},',
  intro: '{Day’s} practicum, **{title}**, begins at {time} ET / {uk} UK and runs until {end} ET / {end_uk} UK. Click below to join us.',
  button: 'Join the Zoom room →',
  checklist: 'Arrive a few minutes early so we can begin together on time.\nHave your practice notes and *The Teacher Formation Manual* to hand.\nAfterward? Drop a note and reflection in Mentorship Chat on your [Mentorship Dashboard](https://ss.embodiedphilosophy.com/c/mentorship-sessions).',
  closing: '',
  trouble: 'Reply to this email and we’ll get you in.',
};
// A rule's saved wording, or the starting version that fits its sessions
export function templateOf(json, ev) {
  let t = {}; try { t = JSON.parse(json || '{}') || {}; } catch {}
  const base = ev && /practicum/i.test(`${ev.program_name || ''} ${ev.title || ''} ${ev.series || ''}`) ? PRACTICUM_TEMPLATE : DEFAULT_TEMPLATE;
  return { ...base, ...Object.fromEntries(TEMPLATE_KEYS.filter(k => typeof t[k] === 'string').map(k => [k, t[k]])) };
}

// "10am ET" + a date → "10 a.m." in ET and the same moment in the UK
const pretty = mins => { const h = Math.floor(mins / 60) % 24, m = mins % 60; return `${h % 12 || 12}${m ? ':' + String(m).padStart(2, '0') : ''} ${h >= 12 ? 'p.m.' : 'a.m.'}`; };
const ukOf = (date, mins) => {
  const g = new Date(`${date}T${String(Math.floor(mins / 60) % 24).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}:00Z`);
  const ny = new Date(g.toLocaleString('en-US', { timeZone: 'America/New_York' })), at = new Date(g.getTime() + (g - ny));
  const [h, m] = at.toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).split(':').map(Number);
  return pretty(h * 60 + m);
};
const DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const names = s => String(s || '').split(/,|&|\band\b/i).map(x => x.trim()).filter(Boolean);
const andList = xs => xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`;

// soon: 'in one hour', 'in 30 minutes', 'tomorrow' or 'today', from how long before the start the email goes out
export function soonOf(minutesBefore) {
  if (minutesBefore == null) return 'in one hour';
  if (minutesBefore >= 18 * 60) return 'tomorrow';
  if (minutesBefore > 150) return 'today';
  if (minutesBefore >= 45) return minutesBefore === 60 ? 'in one hour' : minutesBefore % 60 === 0 ? `in ${minutesBefore / 60} hours` : `in ${minutesBefore} minutes`;
  return `in ${minutesBefore} minutes`;
}

// What each {placeholder} becomes for one session
export function factsOf(ev, { zoom = '', minutesBefore = 60 } = {}) {
  const start = minutesOf(ev.time), dur = Number(ev.duration_minutes) || 90;
  const d = new Date(`${ev.date}T12:00:00Z`), soon = soonOf(minutesBefore), tomorrow = soon === 'tomorrow';
  const teachers = names(ev.teachers).filter(n => !/^jacob kyle$/i.test(n) || names(ev.teachers).length > 1);
  const kind = String(ev.program_name || '').trim() || 'session';
  const parent = String(ev.parent_program || ev.host_label || ev.program || '').trim();
  return {
    title: String(ev.module_title || '').trim() || ev.public_title || ev.title || '',
    program: [parent, kind !== 'session' ? kind : ''].filter(Boolean).join(' · ') || 'Embodied Philosophy',
    kind, soon, 'Day’s': tomorrow ? 'Tomorrow’s' : 'Today’s', 'day’s': tomorrow ? 'tomorrow’s' : 'today’s',
    day: DOW[d.getUTCDay()], date: `${DOW[d.getUTCDay()]} ${d.getUTCDate()} ${MON[d.getUTCMonth()]}`,
    time: start == null ? '{time}' : pretty(start), uk: start == null ? '{uk}' : ukOf(ev.date, start),
    end: start == null ? '{end}' : pretty(start + dur), end_uk: start == null ? '{end_uk}' : ukOf(ev.date, start + dur),
    teachers: andList(teachers), with: teachers.length ? `, with ${andList(teachers)}` : '',
    zoom, meeting_id: (String(zoom).match(/\/j\/(\d{9,11})/) || [])[1]?.replace(/^(\d{3})(\d{3,4})(\d{4})$/, '$1 $2 $3') || '',
    'first name': FIRST_NAME,
  };
}
export const fillIn = (text, facts) => String(text || '').replace(/\{([^{}]+)\}/g, (all, k) => (k in facts ? facts[k] : all));

// **bold**, *italic* and [link](https://…) → Kit text runs
function runs(text) {
  const out = []; const re = /\*\*(.+?)\*\*|\*(?!\s)(.+?)\*|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g; let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push({ text: text.slice(last, m.index) });
    if (m[1] != null) out.push({ text: m[1], bold: true });
    else if (m[2] != null) out.push({ text: m[2], italic: true });
    else out.push({ type: 'link', href: m[4], children: [{ text: m[3] }] });
    last = re.lastIndex;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out.length ? out : [{ text: '' }];
}
const paraBlocks = t => String(t || '').split(/\n\s*\n/).map(s => s.trim()).filter(Boolean).map(s => ({ type: 'paragraph', children: runs(s.replace(/\s*\n\s*/g, ' ')) }));
const lines = t => String(t || '').split('\n').map(s => s.replace(/^\s*[-•*]\s*/, '').trim()).filter(Boolean);

const THEME = {
  'heading-two': { color: C.gold2, fontFamily: F.serif, fontSize: 30, fontWeight: 400, lineHeight: 1.2 },
  'heading-three': { color: C.ink, fontFamily: F.serif, fontSize: 19, fontWeight: 700, lineHeight: 1.3 },
  'heading-four': { color: C.gold, fontFamily: F.sans, fontSize: 11, fontWeight: 700, letterSpacing: 0.18, textTransform: 'uppercase' },
  'heading-five': { color: C.muted, fontFamily: F.sans, fontSize: 12, fontWeight: 400, lineHeight: 1.4 },
  'heading-six': { color: C.muted, fontFamily: F.sans, fontSize: 10, fontWeight: 700, letterSpacing: 0.14, textTransform: 'uppercase' },
  paragraph: { color: C.body, fontFamily: F.sans, fontSize: 15, fontWeight: 400, lineHeight: 1.6 },
  link: { color: C.gold }, button: { backgroundColor: C.amber, color: C.ink },
};

// The email for one session: { subject, preview_text, content_tree, theme, content (HTML) }
export function buildHourEmail(template, ev, { zoom = '', minutesBefore = 60 } = {}) {
  const t = { ...DEFAULT_TEMPLATE, ...template }, f = factsOf(ev, { zoom, minutesBefore }), x = s => fillIn(s, f);
  const body = [
    ...(x(t.eyebrow).trim() ? [{ type: 'heading', level: 4, children: [{ text: x(t.eyebrow) }] }] : []),
    { type: 'heading', level: 2, children: [{ text: x(t.heading) }] },
    ...paraBlocks(x(t.greeting)), ...paraBlocks(x(t.intro)),
    { type: 'button', href: zoom, backgroundColor: C.amber, color: C.ink, borderColor: C.amber, margin: { top: 10, bottom: 14 }, align: 'left',
      typography: { fontFamily: F.sans, fontWeight: 700, fontSize: 14, letterSpacing: 0.04 }, children: [{ text: x(t.button) }] },
    ...(f.meeting_id ? [{ type: 'paragraph', children: [{ text: `Meeting ID: ${f.meeting_id}`, color: C.muted }] }] : []),
    { type: 'divider', color: C.rule, width: 100, height: 1, margin: 10 },
    ...(lines(x(t.checklist)).length ? [{ type: 'heading', level: 3, children: [{ text: 'Before we start' }] },
      { type: 'list', children: lines(x(t.checklist)).map(l => ({ type: 'list_item', children: runs(l) })) },
      { type: 'divider', color: C.rule, width: 100, height: 1, margin: 10 }] : []),
    ...paraBlocks(x(t.closing)), ...paraBlocks(x(t.signoff)),
    ...(x(t.name).trim() ? [{ type: 'heading', level: 3, children: [{ text: x(t.name) }] }] : []),
    ...(x(t.title_line).trim() ? [{ type: 'heading', level: 5, children: [{ text: x(t.title_line) }] }] : []),
  ];
  const row = (children, extra = {}) => ({ type: 'row', margin: 0, backgroundColor: C.cream, ...extra, children: [{ type: 'column', children }] });
  const tree = [
    row([{ type: 'image', fullWidth: false, width: 190, margin: 4, src: LOGO, showCaption: false, alt: 'Embodied Philosophy', href: 'https://embodiedphilosophy.com' }],
      { padding: { top: 28, bottom: 22, right: 24, left: 24 }, border: { color: C.ink, width: { bottom: 2 } } }),
    row(body, { padding: { top: 28, bottom: 24, right: 32, left: 32 } }),
    ...(x(t.trouble).trim() ? [row([{ type: 'paragraph', children: [{ text: 'Trouble joining? ', bold: true, color: C.ink }, ...runs(x(t.trouble))] }],
      { backgroundColor: '#F3ECD6', padding: { top: 16, bottom: 16, right: 32, left: 32 }, border: { color: '#E3D9BD', width: { top: 1, bottom: 1 } }, theme: { paragraph: { fontSize: 14 } } })] : []),
    row([{ type: 'image', fullWidth: false, width: 36, margin: 4, src: MARK, showCaption: false, alt: 'EP' },
      { type: 'heading', align: 'center', level: 6, children: [{ text: 'Embodied Philosophy' }] },
      { type: 'paragraph', align: 'center', children: [{ text: 'A school of interdisciplinary, contemplative education. ' }, { type: 'link', href: 'https://embodiedphilosophy.com', children: [{ text: 'embodiedphilosophy.com' }] }] }],
      { backgroundColor: C.ink, padding: { top: 24, bottom: 22, right: 24, left: 24 }, theme: { 'heading-six': { color: C.goldLight, fontSize: 11 }, paragraph: { color: '#B1A982', fontSize: 12, textAlign: 'center' } } }),
  ];
  return { subject: x(t.subject), preview_text: x(t.preview), content_tree: tree, theme: THEME, content: treeHtml(tree) };
}

// The same blocks as plain email HTML (the fallback, and what the Email Plan keeps)
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const runHtml = r => r.type === 'link' ? `<a href="${esc(r.href)}" style="color:${C.gold}">${r.children.map(runHtml).join('')}</a>`
  : (s => r.bold ? `<strong>${s}</strong>` : r.italic ? `<em>${s}</em>` : s)(r.color ? `<span style="color:${r.color}">${esc(r.text)}</span>` : esc(r.text));
const STY = {
  2: `color:${C.gold2};font-family:${F.serif};font-size:30px;font-weight:400;line-height:1.2;margin:0`,
  3: `color:${C.ink};font-family:${F.serif};font-size:19px;font-weight:700;line-height:1.3;margin:0`,
  4: `color:${C.gold};font-family:${F.sans};font-size:11px;font-weight:700;letter-spacing:1.98px;text-transform:uppercase;margin:0`,
  5: `color:${C.muted};font-family:${F.sans};font-size:12px;line-height:1.4;margin:0`,
  6: `color:${C.goldLight};font-family:${F.sans};font-size:11px;font-weight:700;letter-spacing:1.54px;text-transform:uppercase;margin:0;text-align:center`,
};
const P = `color:${C.body};font-family:${F.sans};font-size:15px;line-height:1.6;margin:8px 0`;
function blockHtml(b, dark) {
  if (b.type === 'heading') return `<h${b.level} style="${STY[b.level]}">${b.children.map(runHtml).join('')}</h${b.level}>`;
  if (b.type === 'paragraph') return `<p style="${dark ? `color:#B1A982;font-family:${F.sans};font-size:12px;line-height:1.6;margin:8px 0;text-align:center` : P}">${b.children.map(runHtml).join('')}</p>`;
  if (b.type === 'button') return `<p style="margin:10px 0 14px 0"><a href="${esc(b.href)}" style="background-color:${C.amber};color:${C.ink};display:inline-block;text-decoration:none;padding:12px 20px;font-size:14px;border-radius:4px;font-family:${F.sans};font-weight:700">${b.children.map(runHtml).join('')}</a></p>`;
  if (b.type === 'divider') return `<hr style="width:100%;height:1px;margin:10px 0;border:none;background-color:${C.rule}"/>`;
  if (b.type === 'list') return `<ul style="${P}">${b.children.map(li => `<li>${li.children.map(runHtml).join('')}</li>`).join('')}</ul>`;
  if (b.type === 'image') return `<p style="margin:4px 0;text-align:center">${b.href ? `<a href="${esc(b.href)}">` : ''}<img src="${esc(b.src)}" alt="${esc(b.alt)}" width="${b.width}" style="max-width:100%;width:${b.width}px;height:auto"/>${b.href ? '</a>' : ''}</p>`;
  return '';
}
export function treeHtml(tree) {
  return `<table cellPadding="0" cellSpacing="0" style="width:100%;margin:0 auto"><tbody><tr><td>${tree.map(r => {
    const p = r.padding || {}, dark = r.backgroundColor === C.ink;
    return `<table width="100%" border="0" cellPadding="0" cellSpacing="0" bgcolor="${r.backgroundColor}" style="background-color:${r.backgroundColor};padding:${p.top || 0}px ${p.right || 0}px ${p.bottom || 0}px ${p.left || 0}px"><tbody><tr><td>${r.children[0].children.map(b => blockHtml(b, dark)).join('')}</td></tr></tbody></table>`;
  }).join('')}</td></tr></tbody></table>`;
}

// A program's welcome email (the auto-responder new students get when they enrol, lib/ops/studentemails.js), in the same EP look as
// the reminder: logo band, gold eyebrow, heading, the letter (blank lines between paragraphs, **bold** works), an optional button,
// Jacob's signature and the dark footer. w: { eyebrow, heading, body, button, href, signoff, name, title_line } with nothing left to fill in.
export function buildWelcomeEmail(w) {
  const tree = buildHourEmail({ ...DEFAULT_TEMPLATE, eyebrow: '', heading: '', greeting: '', intro: '', checklist: '', closing: '', trouble: '' }, { date: '2000-01-01', time: '' }, {}).content_tree;
  const body = [
    ...(String(w.eyebrow || '').trim() ? [{ type: 'heading', level: 4, children: [{ text: w.eyebrow }] }] : []),
    ...(String(w.heading || '').trim() ? [{ type: 'heading', level: 2, children: [{ text: w.heading }] }] : []),
    ...paraBlocks(w.body),
    ...(String(w.button || '').trim() && /^https:\/\//.test(String(w.href || '')) ? [{ type: 'button', href: w.href, backgroundColor: C.amber, color: C.ink, borderColor: C.amber, margin: { top: 10, bottom: 14 }, align: 'left',
      typography: { fontFamily: F.sans, fontWeight: 700, fontSize: 14, letterSpacing: 0.04 }, children: [{ text: w.button }] }] : []),
    ...paraBlocks(w.signoff ?? 'Warmly,'),
    ...(String(w.name ?? DEFAULT_TEMPLATE.name).trim() ? [{ type: 'heading', level: 3, children: [{ text: w.name ?? DEFAULT_TEMPLATE.name }] }] : []),
    ...(String(w.title_line ?? DEFAULT_TEMPLATE.title_line).trim() ? [{ type: 'heading', level: 5, children: [{ text: w.title_line ?? DEFAULT_TEMPLATE.title_line }] }] : []),
  ];
  // the reminder's frame (logo band first, footer last), with the letter in the middle
  const framed = [tree[0], { ...tree[1], children: [{ type: 'column', children: body }] }, tree.at(-1)];
  return { content_tree: framed, theme: THEME, content: treeHtml(framed) };
}
