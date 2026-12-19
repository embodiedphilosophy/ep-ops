// The words of teacher onboarding (/teach), editable in Ops (Faculty → Onboarding). Each key has the default below;
// a row on the "Onboarding Copy" tab (key, text) replaces it. {first} = the teacher's first name; a few keys have
// their own placeholders, named in their hint. Plain text: line breaks are kept, no formatting.
// Shared by the server (loading, the emails) and the browser (onboarding, the Ops editor), so nothing here imports.
export const COPY = [
  // [key, step, label, default, hint?]
  ['welcome_title', 'welcome', 'Heading', 'We’re glad you’re teaching with us, {first}'],
  ['welcome_title_back', 'welcome', 'Heading for returning teachers', 'Good to have you back, {first}'],
  ['welcome_lede', 'welcome', 'Introduction', 'This takes about fifteen minutes. By the end, your course page will be with our team for review, you’ll know how to use your dashboard, and you’ll know which emails to expect.'],
  ['welcome_none', 'welcome', 'When they aren’t on any session yet', 'You aren’t on the schedule for any upcoming sessions yet. Once the team adds you, your offering will appear here.'],

  ['agreement_title', 'agreement', 'Heading', 'Your teaching agreement'],
  ['agreement_lede', 'agreement', 'Introduction', 'Before we build your course page, please read our standard teaching agreement. It covers what you’ll teach, who owns your work (you do), how recordings are used and how you’re paid. Sign it by typing your name; Jacob Kyle countersigns for Embodied Philosophy, and you’ll get a copy by email.'],
  ['agreement_signed_title', 'agreement', 'Heading once signed', 'Thank you, {first}. Your agreement is signed'],
  // For a talk inside a larger program (Dec 19 2026): short terms to confirm instead of the full agreement
  ['talk_terms_title', 'agreement', 'Talk: heading', 'The details of your talk'],
  ['talk_terms_lede', 'agreement', 'Talk: introduction', 'Here’s what we’ve arranged for your talk: how long it is, whether there’s a Q&A, and your fee. Please check it and confirm by typing your name.'],
  ['talk_terms_note', 'agreement', 'Talk: the standing note under the terms (kept with what they confirm)', 'Embodied Philosophy records the talk and shares the recording with everyone who joins the program. You keep the rights to your own teaching. If anything here doesn’t look right, reply to your onboarding email before you confirm.'],
  ['talk_terms_pending', 'agreement', 'Talk: when the details aren’t settled yet', 'We’re still settling a few details of your talk. Carry on with the rest of onboarding, and we’ll email you when they’re ready to confirm.'],
  ['talk_terms_done_title', 'agreement', 'Talk: heading once confirmed', 'Thank you, {first}. Your talk’s details are confirmed'],

  ['profile_onfile_title', 'profile', 'Heading when we have their bio', 'We have you on file'],
  ['profile_onfile_lede', 'profile', 'Introduction when we have their bio', 'This is how you appear on the Teachers page and your course page. Update it if anything has changed.'],
  ['profile_title', 'profile', 'Heading for a new bio', 'Introduce yourself'],
  ['profile_lede', 'profile', 'Introduction for a new bio', 'Your bio appears on your course page and the Teachers page. Please write it in the third person.'],
  ['profile_bio_hint', 'profile', 'Bio guidance', '60–100 words. Lead with what you teach, and the lineage or scholarship behind it.'],
  ['profile_photo_hint', 'profile', 'Headshot guidance', 'Square works best, at least 800 × 800 px, JPG or PNG. Drop a file here or click to choose.'],

  ['course_title', 'course', 'Heading', 'Tell students what they’ll find'],
  ['course_lede', 'course', 'Introduction', 'This becomes your course page{emails}. You’ll see a preview next.', '{emails} = “ and the description in our emails” when we write the emails ourselves'],
  ['course_title_hint', 'course', 'Public title guidance', 'Short and evocative. The subtitle can carry the detail.'],
  ['course_summary_hint', 'course', 'Description guidance', 'The first thing people read on your page.'],
  ['course_explore_hint', 'course', '“What we’ll explore” guidance', 'One per line, three to five.'],
  ['course_audience_hint', 'course', '“Who it’s for” guidance', 'Experience level, and anything students should know before joining.'],
  ['readings_intro', 'course', 'Readings', 'You can share all your readings now, or send them a week before {when}. If you send them weekly, your dashboard and reminder emails will prompt you.', '{when} = “each session” or “the course”'],
  ['promo_intro', 'course', 'Promotional emails', 'Because this is your own course, we’ll send three emails to our community in your voice. Write a blurb for each (about 80–150 words). We’ll add the dates, links and design.'],
  ['promo_1_label', 'course', 'First email: name', 'First email: the announcement'],
  ['promo_1_hint', 'course', 'First email: guidance', 'Goes out about five weeks before. Introduce the course and why it matters now.'],
  ['promo_2_label', 'course', 'Second email: name', 'Second email: the invitation'],
  ['promo_2_hint', 'course', 'Second email: guidance', 'About three weeks before. Go deeper: a story, a teaching or a question students will explore with you.'],
  ['promo_3_label', 'course', 'Third email: name', 'Third email: last call'],
  ['promo_3_hint', 'course', 'Third email: guidance', 'The week it begins. Short and warm: who it’s for, and what they’ll miss.'],
  ['clip_hint', 'course', 'Promo video guidance', 'A 30–60 second clip for ads and social. A Google Drive or Dropbox link is fine.'],

  ['preview_title', 'preview', 'Heading', 'Here’s your page'],
  ['preview_lede', 'preview', 'Introduction', 'This is a draft. Nothing is public until you approve it and the EP team publishes it.'],

  // Teaching space (Dec 19 2026): where they teach, the Zoom link and/or their Circle space, whichever Ops has on for their offering
  ['space_title', 'space', 'Heading', 'Where you’ll teach'],
  ['space_lede', 'space', 'Introduction', 'Everything you need to walk into your sessions: your Zoom link, and where your students gather.'],
  // Best practices for their Zoom space (Dec 19 2026), shown above the link
  ['zoom_tips_title', 'space', 'Zoom best practices: heading', 'Best practices for setting up your Zoom space'],
  ['remind_tips_title', 'mail', 'Reminders, the day before and the day of: heading above the Zoom best practices', 'Before you go live: setting up your Zoom space'],
  ['zoom_tips_lede', 'space', 'Zoom best practices: introduction', 'A few minutes of setting up makes the live session, and its recording, much better for everyone watching. Please run through these before each session.'],
  ['zoom_tip_1_title', 'space', 'Tip 1: heading', 'Lighting'],
  ['zoom_tip_1_body', 'space', 'Tip 1: text', 'Face a window or a lamp so the light falls evenly on your face. Avoid sitting with a bright window behind you, which leaves you in silhouette, and don’t rely on an overhead light alone, which casts shadows under the eyes.'],
  ['zoom_tip_2_title', 'space', 'Tip 2: heading', 'Background and framing'],
  ['zoom_tip_2_body', 'space', 'Tip 2: text', 'Look for balance and depth behind you: a room that recedes, books, art or a plant reads better on camera than sitting flat against a wall. Keep it tidy rather than busy, and please don’t use a virtual background, which blurs at the edges whenever you move. Raise your camera to eye level, about an arm’s length away, with your head and shoulders in the frame.'],
  ['zoom_tip_3_title', 'space', 'Tip 3: heading', 'Audio'],
  ['zoom_tip_3_body', 'space', 'Tip 3: text', 'Your laptop’s built-in microphone is fine if that’s what you have. A headset or an external microphone, if you have one, picks up less of the room. A room with soft furnishings sounds warmer than a bare one, and joining ten minutes early lets us check your sound together before students arrive.'],
  ['zoom_tip_4_title', 'space', 'Tip 4: heading', 'Avoiding disturbances'],
  ['zoom_tip_4_body', 'space', 'Tip 4: text', 'Silence your phone and turn off notifications on your computer, and close any apps or browser tabs that might make a sound. Let the people you live with know you’re teaching, close the door, and keep pets out of the room. On Wi-Fi, sit near the router or use a cable if you can.'],
  ['zoom_title', 'space', 'Zoom: heading', 'Your Zoom link'],
  // Promo images to share with their own audience (Dec 19 2026), shown when Ops has any for their program
  ['zoom_lede', 'space', 'Zoom: introduction', 'You’ll teach live on Zoom. Join with this link a few minutes early; the EP team hosts and records the session.'],
  ['zoom_pending', 'space', 'Zoom: when there’s no link yet', 'Your Zoom link isn’t made yet. It will be on your dashboard and in your reminder emails as soon as it is.'],
  ['circle_title', 'circle', 'Heading', 'Your course lives in Circle'],
  ['circle_lede', 'circle', 'Introduction', 'Circle is where your students gather, find session links and materials, and talk with you between sessions.'],
  ['circle_1_when', 'circle', 'Card 1: when', 'Before each session'],
  ['circle_1_title', 'circle', 'Card 1: heading', 'Post your readings'],
  ['circle_1_body', 'circle', 'Card 1: text', 'If you didn’t share them all up front, post readings in your course space a week before each session: choose New post and attach files or links. Students are notified when you post.'],
  ['circle_2_when', 'circle', 'Card 2: when', 'Live sessions'],
  ['circle_2_title', 'circle', 'Card 2: heading', 'Teach on Zoom, linked from Circle'],
  ['circle_2_body', 'circle', 'Card 2: text', 'Each session appears as an Event in your space with the Zoom link. Your reminder emails carry the same link.'],
  ['circle_3_when', 'circle', 'Card 3: when', 'The day after each session'],
  ['circle_3_title', 'circle', 'Card 3: heading', 'Send your slides as a PDF'],
  ['circle_3_body', 'circle', 'Card 3: text', '{host} posts the recording, and your slides once you send them, in the space. You don’t need to upload the recording yourself.', '{host} = the course host'],
  ['circle_4_when', 'circle', 'Card 4: when', 'Between sessions'],
  ['circle_4_title', 'circle', 'Card 4: heading', 'Answer questions in the threads'],
  ['circle_4_body', 'circle', 'Card 4: text', 'Students comment under posts; reply there so everyone benefits. In Notifications, turn on email digests so you don’t miss anything.'],

  // Promotion (Dec 19 2026, Jake: "a new step for Promotions where the optional images and proposed variations of copy are offered"), a step of its
  // own that Ops can leave out for a teacher who won't promote. The pictures come in groups and the wording in versions, both set per program in Ops.
  ['promote_title', 'promote', 'Heading', 'Help spread the word'],
  ['promote_lede', 'promote', 'Introduction', 'Entirely optional: if you’d like to tell your own students and followers, everything here is ready to use on social media, in a newsletter or on your website.'],
  ['share_title', 'promote', 'Pictures: heading', 'Pictures to share'],
  ['share_lede', 'promote', 'Pictures: introduction', 'Download any you like, and please keep the dates and details as they are.'],
  ['words_title', 'promote', 'Wording: heading', 'Words you can use'],
  ['words_lede', 'promote', 'Wording: introduction', 'Copy any of these as they are, or make them your own. Your own voice always lands best with your own audience.'],
  ['dash_title', 'dashboard', 'Heading', 'A quick tour of your dashboard'],
  ['dash_lede', 'dashboard', 'Introduction', 'From now on, your dashboard is home base. Bookmark it: everything you owe us and every Zoom link is there. Sign in with this email any time.'],
  ['tour_1', 'dashboard', 'Tour 1: Past due', 'Anything late shows here first, in red, so nothing slips.'],
  ['tour_2', 'dashboard', 'Tour 2: This week', 'What needs doing in the next seven days. Tick the box when it’s done; the EP team sees it straight away.'],
  ['tour_3', 'dashboard', 'Tour 3: Coming up', 'Everything further out, with due dates worked out from your teaching schedule.'],
  ['tour_4', 'dashboard', 'Tour 4: Teaching & meetings', 'Your sessions for the next three weeks, each with its Zoom link. This is the one place to find your link.'],
  ['tour_5', 'dashboard', 'Tour 5: Recently done', 'What you’ve finished, including what you just completed here.'],

  ['emails_title', 'emails', 'Heading', 'What lands in your inbox, and when'],
  ['emails_lede', 'emails', 'Introduction', 'We keep email to a minimum. Reminders go only to the people teaching and hosting that session, never to a list.'],
  ['emails_contacts', 'emails', 'Contacts note', 'Add our address to your contacts so reminders don’t end up in spam or Promotions.'],

  ['done_title', 'done', 'Heading', 'Thank you, {first}. You’re ready.'],
  ['done_lede', 'done', 'Introduction', 'From here on, your dashboard is the place to check. We’ll email you when your course page goes live.'],

  // The emails a teacher gets after onboarding (Dec 18 2026, Jake: "edit all the emails he would receive"). The session details, links and
  // buttons are added below each message, so only the words are here.
  ['welcome_mail_subject', 'mail', 'Welcome email (when they finish): subject', 'Welcome to the Embodied Philosophy faculty'],
  ['welcome_mail_body', 'mail', 'Welcome email (when they finish): message', 'Thank you for teaching with us, {first}. Your dashboard lists everything we need from you, with due dates and your Zoom links.\n\nReminders arrive a week before, the day before and the day of each session, from this address. Add it to your contacts so they don’t land in spam.', 'Their sessions are listed under it, then the dashboard button'],
  ['remind_subject', 'mail', 'Session reminders: subject', 'Reminder: you’re {role} {title} {when}', '{role} = teaching or hosting · {title} = the session · {when} = in one week, tomorrow or today'],
  ['remind_body', 'mail', 'Session reminders: message', 'Hi {first}, a reminder that you’re {role} {title} {on}.', '{on} = “on Friday, January 1 at 9am ET” (or “today”). The Zoom link and anything still to send are added under it'],
  // Teacher steps that email ahead (Workflows › First email reminder / Deadline email, Dec 19 2026), each only while it isn't in yet
  ['first_subject', 'mail', 'First email reminder: subject', 'For {title}: {task}', '{task} = the step · {title} = the session · {session} = its date · {due} = the deadline'],
  ['first_body', 'mail', 'First email reminder: message', 'Hi {first}, as you get ready for {title} on {session}, please {task} as soon as you can. It’s due by {due}, so we have time to share it with students.\n\nYou can send it from your dashboard. Once it’s in, you won’t hear from us about it again.', '{task} = the step, e.g. “send session title and short description”'],
  ['deadline_subject', 'mail', 'Deadline email: subject', 'Due today for {title}: {task}', '{task} = the step · {title} = the session · {session} = its date'],
  ['deadline_body', 'mail', 'Deadline email: message', 'Hi {first}, a reminder that {task} for {title} on {session} is due today.\n\nYou can send it from your dashboard. If it’s already on its way, thank you.'],
  ['late_subject', 'mail', 'Past due (a teacher added late): subject', 'For {title}: {task}', 'Sent once, when a teacher joins a session after its deadline'],
  ['late_body', 'mail', 'Past due: message', 'Hi {first}, welcome aboard for {title} on {session}. We usually ask for this by {due}, so please {task} as soon as you can.\n\nYou can send it from your dashboard.'],
  ['catchup_subject', 'mail', 'Round-up (several at once): subject', '{first}, {count} things we need for your sessions', 'Sent instead of separate emails when a teacher has more than one waiting the same morning'],
  ['catchup_body', 'mail', 'Round-up: message', 'Hi {first}, here’s what we need from you for your upcoming sessions.{late} Please send them as soon as you can, from your dashboard.', '{count} = how many · {late} = “One is already past due.” when any are. The list goes under it'],
  ['slides_subject', 'mail', 'Slides request (the day after): subject', 'Your slides from {title}'],
  ['slides_body', 'mail', 'Slides request (the day after): message', 'Hi {first}, thank you for teaching yesterday.\n\nIf you used slides, please reply to this email with them attached as a PDF. We’ll share them with students alongside the recording.\n\nNo slides? No need to reply.'],
  ['agree_mail_subject', 'mail', 'Signed agreement email: subject', 'Signed: your teaching agreement with Embodied Philosophy'],
  ['agree_mail_body', 'mail', 'Signed agreement email: message', 'Thank you, {first}. Your General Teaching Agreement is signed and countersigned. Keep this link to read or print it.', 'The link to the signed agreement and the Gusto note are added under it'],

  ['invite_subject', 'invite', 'Onboarding invitation: subject', 'Welcome to Embodied Philosophy: your teacher onboarding'],
  ['invite_body', 'invite', 'Onboarding invitation: message', 'Here is your link to teacher onboarding. It takes a few minutes: your bio and headshot, then the details for what you’re teaching with us.', 'The button and the 7-day note are added below it'],
];
export const STEPS = [['invite', 'The invitation email'], ['welcome', 'Welcome'], ['agreement', 'Agreement'], ['profile', 'Bio & headshot'], ['course', 'Your offering'], ['preview', 'Course page'], ['space', 'Teaching space'], ['promote', 'Promotion'], ['dashboard', 'Your dashboard'], ['emails', 'Emails to expect'], ['done', 'All set']];
export const DEFAULTS = Object.fromEntries(COPY.map(([k, , , d]) => [k, d]));
// Words can differ by program (Dec 18 2026, Jake): a saved row keyed `welcome_title@sadhana` replaces the general wording for teachers whose
// offering is in that program. The scope is the offering's program (Track Defaults → program), or its track when it has none.
export const PROGRAMS = { wisdom: 'Wisdom School', sadhana: 'Sādhana School', seasonal: 'Seasonal Sādhanas', lrl: 'Living Room Lectures', chitheads: 'CHITHEADS Live', special: 'Special Events' };
// The EVENT track is Special Events (Dec 19 2026, Jake: Meditation Resolution is a Special Event, not a Seasonal Sādhana), whatever program
// Track Defaults gives it
export const scopeOf = o => !o ? '' : String(o.track || '').toUpperCase() === 'EVENT' ? 'special' : String(o.program || '').trim().toLowerCase() || (o.track ? `track-${String(o.track).toLowerCase()}` : '');
export const scopeLabel = s => PROGRAMS[s] || (String(s).startsWith('track-') ? `the ${String(s).slice(6).toUpperCase()} track` : String(s).startsWith('o-') ? 'this offering' : s);
// One offering's own words (Dec 18 2026): a key written `welcome_title@o-e207` is for that offering only (its Series, or its event ID)
export const offeringScope = key => key ? `o-${String(key).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 56)}` : '';
// The words one teacher sees: the general wording, then their program's own, then their offering's own. scope: one key or a list, widest first.
export const copyFor = (copy, by, scope) => Object.assign({}, copy || {}, ...[].concat(scope || []).filter(Boolean).map(s => (by && by[s]) || {}));
// The scopes of an offering (or a session), widest first. A session inside a larger program (o.whole: Meditation Resolution 2027) has the
// program's own words (its series) and then the talk's own (its event ID) instead: its track's program doesn't describe it.
export const scopesOf = o => !o ? [] : o.whole ? [offeringScope(o.series || o.key), offeringScope(o.talk_id || '')].filter(Boolean)
  : [scopeOf(o), offeringScope(o.key || o.series || o.sched_id)];
// The text for a key, with its placeholders filled ({first}, {host}…)
export const fillCopy = (copy, key, vars = {}) => String((copy && copy[key]) || DEFAULTS[key] || '').replace(/\{(\w+)\}/g, (m, v) => v in vars ? String(vars[v] ?? '') : m);

// The Teaching space words that don't apply to a teacher (Dec 19 2026, Jake: "since i clicked off no readings or slide PDFs, we shouldn't see the
// cards associated with them"): the Circle section when none of their offerings has a Circle space, its readings card (1) when nothing asks
// them for readings, its slides card (3) when nothing asks for slides, and the Zoom words when the Zoom link is off everywhere.
// offs: onboardingData's offerings (deliverables already without what Ops took out). → Set of copy keys to leave out, in the editor and onboarding
export function spaceKeysOut(offs = []) {
  const out = new Set(), circle = offs.filter(o => o.circle), kinds = new Set(circle.flatMap(o => (o.deliverables || []).map(d => d.kind)));
  const drop = pre => COPY.filter(c => c[0].startsWith(pre)).forEach(c => out.add(c[0]));
  if (!circle.length) COPY.filter(c => c[1] === 'circle').forEach(c => out.add(c[0]));
  if (!kinds.has('readings')) drop('circle_1_');
  if (!kinds.has('slides')) drop('circle_3_');
  if (!offs.some(o => o.zoom !== false)) drop('zoom_');
  return out;
}
