// The first faculty plan, The Attention Project 2027 (Wisdom School), as worked out with Jacob and Floss in December 2026: the overview Floss
// reads first, the twelve themes, and everyone in the invitation groups with what they bring. "Load this plan" on Teachers › Faculty planning
// writes it to the sheet once (lib/ops/facultyplan.js seedPlan); after that the sheet is the source and everything is edited in Ops.
// Each person's opening line is a first draft for Floss to rewrite in her own words: the invitation can't be sent until she has changed it.
// Email addresses are filled in from the Team tab where the person is already there; the rest are added in Ops before sending.

export const SEED_PLAN = {
  id: 'attention-2027', name: 'The Attention Project 2027', program: 'Wisdom School', year: '2027', lecture_track: 'WSML', mm_track: 'MM',
  lecture_fee: '200', mm_fee: '50', lecture_minutes: '90', core_until: '2027-03-31', nudge_days: '7', cutoff_days: '14',
  priority_text: 'January, February and March',
  theme_title: 'This Year’s Wisdom School Theme',
  theme_text: 'The Attention Project is Wisdom School’s theme for 2027. Across twelve months we ask what has happened to our attention in the modern world, how the contemplative traditions have trained attention, and what it means to cultivate attention in an age of distraction, and how refining our attention can change the world.',
  needs: ['12 monthly lectures, first Tuesday of the month at 6pm ET (January is the 12th). $200 each.', 'Meditation Mondays: 30-minute sits at 12pm ET. $50 each.', 'A meditation from a guest teacher on the fourth Monday of each month.'].join('\n'),
  how: ['A personal email from Floss, with an opening line to be edited', 'A nudge on day 7 if there is no response, and reaching out to an alternative on day 14',
    'Teachers choose a theme or propose their own, and tick every date they could teach', 'Floss assigns each teacher a month based on responses', 'Confirming someone on a month sends their Ops invitation, then onboarding'].join('\n'),
  order_note: 'Returning faculty of EP are invited first because they are more likely to say yes. The first three months are most urgent, so every invitation asks for help there. After returning faculty, new teachers are invited in order of preference (indicated by the three groups). Teachers should represent a wide range of views on attention: neuroscience, Christian, Sufi and relational practice, ecology and technology are examples. We only invite as many people as there are months left without an offer.',
  guest_note: 'If no guest takes a month’s fourth Monday, move the guest sit to another Monday that month, or give it to a core teacher.',
  themes: [
    'The Scattered Mind | Where did my attention go?', 'The Attention Economy | Who is harvesting my attention?', 'Dhāraṇā: Learning to Hold | Can I stay with one thing?',
    'The Wandering Mind | What does the mind find when it strays?', 'Attention as Love | What does it mean to truly attend to another?', 'Returning to the Senses | What is actually here?',
    'Deep Listening | What do I hear when I stop speaking?', 'Attention Between Us | How do we attend together?', 'Attending to the World | What is the world asking of my attention?',
    'Awareness of Awareness | Who is paying attention?', 'Distraction as Doorway | What if every distraction leads home?', 'The Attentive Life | How do I live what I have learned?',
  ].join('\n'),
  status: 'active',
};

// [role, group, rank, name, approach, fits, why, check, research, opening, status]
// role: lecture | mm_core | mm_guest. status '' = not invited yet; 'ready' = the draft is waiting for Floss.
const L = (group, rank, name, approach, fits, why, opening, { check = '', research = '', status = '' } = {}) => ({ role: 'lecture', group, rank, name, approach, fits, why, check, research, opening, status });
const M = (role, group, rank, name, approach, why, opening, { research = '', status = '' } = {}) => ({ role, group, rank, name, approach, fits: '', why, check: '', research, opening, status });

export const SEED_PEOPLE = [
  L('returning', 1, 'Andrew Holecek', 'Tibetan Buddhism, dream yoga, working with distraction', 'The Wandering Mind', 'One of the best-known teachers who has taught with EP.', 'It’s been a while since you last taught with us, and your teaching on dream yoga and the wandering mind keeps coming up as we plan this year.', { status: 'ready' }),
  L('returning', 2, 'Edwin Bryant', 'Translator of the Yoga Sūtras; dhāraṇā opens book 3', 'Dhāraṇā: Learning to Hold', 'The strongest fit for the Dhāraṇā month.', 'This year’s theme sent me straight back to your Yoga Sūtras, and to book three, where dhāraṇā begins.', { status: 'ready' }),
  L('returning', 3, 'Joe Loizzo', 'Contemplative neuroscience and Tibetan Buddhist psychology', 'The Scattered Mind', 'Floss’s January pick; could also lead a Meditation Monday.', 'Your work bringing contemplative neuroscience and Tibetan Buddhist psychology together is exactly where this year begins.', { status: 'ready' }),
  L('returning', 4, 'Neil Dalal', 'Advaita Vedānta and self-inquiry', 'Awareness of Awareness', 'Advaita and self-inquiry for the year’s most inward question.', 'Your teaching on self-inquiry has been on my mind as we shape a year around the question of who is paying attention.', { status: 'ready' }),
  L('returning', 5, 'Tias Little', 'Somatic and subtle-body practice', 'Returning to the Senses', 'Also a Meditation Mondays guest teacher, so the email can offer both.', 'Your somatic teaching has stayed with our students, and we’d love to bring it into a year about attention.', { status: 'ready' }),
  L('returning', 6, 'Tova Olsson', 'History, philosophy and mythology of yoga and Tantra', 'Distraction as Doorway', 'Taught Navarātri with EP this autumn.', 'Having you teach with us this autumn was such a gift, and I’d love to keep that going into next year.', { status: 'ready' }),
  L('returning', 7, 'Floss Harry', 'Practical and embodied philosophy, the attention economy', 'The Attention Economy', 'In-house: Floss offers her own dates from the link.', '', { status: 'ready' }),
  L('returning', 8, 'Pilar Jennings', 'Psychoanalysis and Buddhism', 'Any month that opens up', 'First in line if a month opens up or someone drops out.', 'Your work joining psychoanalysis and Buddhist practice would bring something no one else does to this year.', { status: 'ready' }),
  L('returning', 9, 'Igor Kufayev', 'Meditation and Kashmir Śaiva teaching', 'Any month that opens up', 'First in line if a month opens up or someone drops out.', 'Your teaching on meditation in the Kashmir Śaiva tradition speaks straight to this year’s question.', { status: 'ready' }),
  L('g1', 1, 'Iain McGilchrist', 'Psychiatrist-philosopher: the two hemispheres attend in different ways, and that shapes the world we see', 'Attending to the World', 'UK-based: 6pm ET is 11pm there; a pre-recorded talk with live Q&A may suit.', 'The Matter with Things changed how I think about attention, and it sits at the heart of this year.'),
  L('g1', 2, 'Cynthia Bourgeault', 'Christian contemplative, Centering Prayer and the Wisdom tradition', 'Attention as Love', 'The Christian contemplative voice of the year.', 'Your teaching on Centering Prayer and the Wisdom tradition is one of the voices I most hoped to bring into this year.', { check: 'Check whether she has been on CHITHEADS or taught for EP' }),
  L('g1', 3, 'Amishi Jha', 'Cognitive neuroscientist who studies attention and how training changes it', 'Any open month', 'The science of attention.', 'Peak Mind is one of the clearest books I know on attention, and a year on the subject wouldn’t feel complete without your voice.'),
  L('g1', 4, 'Gregory Kramer', 'Founder of Insight Dialogue, a relational meditation practice', 'Attention Between Us', 'Attention as something we do together.', 'Insight Dialogue is the practice I think of first when we ask how people attend together.', { check: 'Check whether he has been on CHITHEADS or taught for EP' }),
  L('g1', 5, 'David Abram', 'Ecological phenomenology: perception as a conversation with the more-than-human world', 'Deep Listening', 'Ecology and the senses.', 'The Spell of the Sensuous has shaped how many of us think about perception, and about listening to a world that isn’t only human.'),
  L('g2', 1, 'Omid Safi', 'Sufism and Islamic mysticism, the attention of the heart', 'Attention as Love, Deep Listening', 'The only Islamic voice in the year.', 'Your book Radical Love has stayed with me, especially the way it treats love as something we practise with our attention.', { check: 'Check whether he has been on CHITHEADS or taught for EP', research: 'Author of Radical Love; teaches widely on Rumi' }),
  L('g2', 2, 'John Vervaeke', 'Cognitive science, relevance realisation and the meaning crisis', 'The Attentive Life', 'Cognitive science and wisdom.', 'Your work on relevance realisation and the meaning crisis gives a language for attention that our students would love.', { check: 'Check whether he has been on CHITHEADS or taught for EP' }),
  L('g2', 3, 'Valentin Gerlier', 'Simone Weil, imagination and poetics', 'Attention as Love, The Attentive Life', 'UK-based.', 'Simone Weil’s writing on attention is never far from this year’s theme, and I’d love to hear you teach it.', { check: 'Check whether he has been on CHITHEADS or taught for EP' }),
  L('g2', 4, 'Wakanyi Hoffman', 'Ubuntu philosophy and the ethics of AI', 'Attention Between Us', 'Ubuntu and technology.', 'Your work on Ubuntu, and what “I am because we are” asks of us in an age of AI, would open this year up in an important way.', { check: 'Check whether she has been on CHITHEADS or taught for EP' }),
  L('g2', 5, 'Jenny Odell', 'Artist and writer on resisting the attention economy', 'Attending to the World, The Attentive Life', 'The attention economy from an artist’s side.', 'How to Do Nothing is a book many of our students have passed hand to hand.'),
  L('g2', 6, 'James Williams', 'Former Google strategist, now writing on technology ethics and attention', 'Any open month', 'Technology ethics.', 'Stand Out of Our Light put words to something many of us feel about technology and attention.'),
  L('g3', 1, 'Kamala Rose', 'Classical yoga, and compassion in the Bhagavad Gītā', 'Attending to the World', 'Floss’s September pick.', 'Listening to A Woman’s Gita, I kept thinking of how you’d speak to a year about attention.', { check: 'Check whether she has been on CHITHEADS or taught for EP' }),
  L('g3', 2, 'Mark Vernon', 'William Blake and the poetics of imagination', 'Attention as Love, The Attentive Life', 'UK-based.', 'Your writing on William Blake and the imagination has been on my mind as we plan a year about attention.', { check: 'Check whether he has been on CHITHEADS or taught for EP' }),
  L('g3', 3, 'Aamir Khaderbai', 'Mokṣopāya and Tantric philosophy', 'Any open month', 'Floss’s October pick.', 'Your work on the Mokṣopāya would bring a text our students rarely meet into this year.', { check: 'Check whether he has been on CHITHEADS or taught for EP' }),
  L('g3', 4, 'Beverley Nolan', 'Embodied anatomy and somatics', 'Returning to the Senses', 'Somatics.', 'Your teaching on embodied anatomy would ground a year about attention in the body.', { check: 'Check whether she has been on CHITHEADS or taught for EP' }),
  L('g3', 5, 'Susan Cain', 'Introversion and the inner life. A long shot.', 'Deep Listening', 'A long shot.', 'Quiet changed how many people value the inner life, and it belongs in a year about attention.'),
  L('bench', 1, 'Daniel Simpson', 'Yoga philosophy', 'Dhāraṇā: Learning to Hold', 'Quick yes for any late gap; Floss’s first pick for March.', 'You were the first person Floss thought of for our month on dhāraṇā.'),
  L('bench', 2, 'Abha Rajbhandari', 'Wisdom School faculty', 'The Scattered Mind', 'Quick yes for any late gap.', ''),
  L('bench', 3, 'Mary Reilly Nichols', 'Wisdom School faculty', 'Any open month', 'Quick yes for any late gap.', ''),
  L('bench', 4, 'James Bae', 'Guest faculty', 'Any open month', 'Quick yes for any late gap.', ''),
  M('mm_core', 'core', 1, 'Mary Reilly Nichols', 'Mystical stream', 'Core teacher, returning.', 'Thank you for everything you gave Meditation Mondays this year.', { status: 'ready' }),
  M('mm_core', 'core', 2, 'Abha Rajbhandari', 'Core teacher', 'Core teacher, returning.', 'Thank you for everything you gave Meditation Mondays this year.', { status: 'ready' }),
  M('mm_core', 'core', 3, 'Floss Harry', 'Somatic stream', 'Core teacher, returning (in-house).', '', { status: 'ready' }),
  M('mm_core', 'alternate', 1, 'Reggie Hubbard', 'Alternate', 'An alternate if a core Monday needs covering.', ''),
  M('mm_core', 'alternate', 2, 'Bex Nagy', 'Alternate', 'An alternate if a core Monday needs covering.', ''),
  M('mm_guest', 'guest', 1, 'Tias Little', 'Somatic and subtle-body practice', 'Returning guest teacher.', 'Your sits are always among our students’ favourites.', { status: 'ready' }),
  M('mm_guest', 'guest', 2, 'Tracee Stanley', 'Yoga nidra and Tantric practice', 'Returning guest teacher.', 'It was lovely having you guide our members, and we’d love you back.', { status: 'ready' }),
  M('mm_guest', 'guest', 3, 'Lorin Roche', 'The Radiance Sutras, his rendering of the Vijñāna-bhairava', 'Returning guest teacher; a good match for the Dhāraṇā month.', 'The Radiance Sutras feel made for a year about attention.', { status: 'ready' }),
  M('mm_guest', 'wave1', 1, 'Loch Kelly', 'Effortless Mindfulness, a nondual practice drawing on Mahāmudrā and Dzogchen', 'Short “glimpse” practices suit a 30-minute sit.', 'Your glimpse practices are exactly the kind of thing our members could carry into their week.'),
  M('mm_guest', 'wave1', 2, 'Kaira Jewel Lingo', 'Plum Village Zen and Vipassana', 'A widely loved teacher of mindfulness in daily life.', 'Your teaching on mindfulness in daily life is something our members would treasure.'),
  M('mm_guest', 'wave1', 3, 'Martin Laird', 'Christian contemplation using a prayer word', 'His teaching is about returning from distraction, the year’s theme exactly.', 'Into the Silent Land is the book I give people who think distraction means they’re failing at prayer.'),
  M('mm_guest', 'wave2', 1, 'Judith Blackstone', 'The Realization Process, an embodied approach to nondual practice', 'A strong fit for the Somatic stream.', 'The Realization Process brings attention into the body in a way our members would love.'),
  M('mm_guest', 'wave2', 2, 'Richard Miller', 'iRest Yoga Nidra', 'Yoga nidra brings a practice no one else on the rota teaches.', 'iRest has helped so many people, and a guided sit with you would be a gift to our members.'),
  M('mm_guest', 'wave2', 3, 'Mirabai Starr', 'Interspiritual; translator of Teresa of Ávila and John of the Cross', 'A strong fit for the Mystical stream.', 'Your translations of the mystics have been close companions for many of our students.'),
  M('mm_guest', 'wave3', 1, 'Sebene Selassie', 'Insight meditation and belonging', 'Reaches a younger audience.', 'Your teaching on belonging would bring warmth to a year about attention.'),
  M('mm_guest', 'wave3', 2, 'Lama Rod Owens', 'Kagyu Tibetan Buddhism', 'A leading teacher of the newer generation.', 'Your teaching would mean a great deal to our members.'),
  M('mm_guest', 'wave3', 3, 'Reginald Ray', 'Somatic meditation in Trungpa’s lineage (Dharma Ocean)', 'Offer a single guest sit.', 'Your somatic meditation teaching has shaped how many of us sit.'),
  M('mm_guest', 'wave3', 4, 'Tara Brach', 'Insight meditation and RAIN', 'From Floss’s list. A long shot.', 'RAIN is a practice so many of our members already lean on.'),
];
