#!/usr/bin/env python3
"""Turn the Sādhaka's Sourcebook interior text (the PDF exported to text) into data/sadhakas-sourcebook.json, the same way
data/song-of-sadhana.json feeds the Stotra post. Re-run when a new edition is printed:
    python3 scripts/import-sourcebook.py Sourcebook_INTERIOR.pdf.txt data/sadhakas-sourcebook.json
Labels and headings the PDF letter-spaces (S TOT R A …) are written in by hand below (LABELS, SUBHEADS, MAP_TITLES, SUBS), and
SPLIT marks where a commentary begins when the translation's last line filled the printed line. Check those after a re-run."""
import json, re, sys, unicodedata

SRC, OUT = sys.argv[1], sys.argv[2]
raw = open(SRC, encoding='utf-8').read().split('\n')

# ---------- IAST -> Devanagari (letter by letter; a director checks every line before it posts) ----------
V = {'a': ('अ', ''), 'ā': ('आ', 'ा'), 'i': ('इ', 'ि'), 'ī': ('ई', 'ी'), 'u': ('उ', 'ु'), 'ū': ('ऊ', 'ू'), 'ṛ': ('ऋ', 'ृ'), 'ṝ': ('ॠ', 'ॄ'),
     'ḷ': ('ऌ', 'ॢ'), 'e': ('ए', 'े'), 'ai': ('ऐ', 'ै'), 'o': ('ओ', 'ो'), 'au': ('औ', 'ौ')}
C = {'kh': 'ख', 'gh': 'घ', 'ch': 'छ', 'jh': 'झ', 'ṭh': 'ठ', 'ḍh': 'ढ', 'th': 'थ', 'dh': 'ध', 'ph': 'फ', 'bh': 'भ',
     'k': 'क', 'g': 'ग', 'ṅ': 'ङ', 'c': 'च', 'j': 'ज', 'ñ': 'ञ', 'ṭ': 'ट', 'ḍ': 'ड', 'ṇ': 'ण', 't': 'त', 'd': 'द', 'n': 'न',
     'p': 'प', 'b': 'ब', 'm': 'म', 'y': 'य', 'r': 'र', 'l': 'ल', 'v': 'व', 'ś': 'श', 'ṣ': 'ष', 's': 'स', 'h': 'ह'}
DIG = str.maketrans('0123456789', '०१२३४५६७८९')

def to_deva(text):
    t = unicodedata.normalize('NFC', text.lower()).replace('ṁ', 'ṃ')
    t = re.sub(r'\|\|?|‖', lambda m: '॥' if len(m.group()) == 2 or m.group() == '‖' else '।', t)
    t = re.sub(r"(?<=\w)-(?=\w)", '', t)            # compounds are written joined
    out, i, prev_c = [], 0, False
    while i < len(t):
        ch2, ch = t[i:i + 2], t[i]
        if ch2 in C or ch in C:
            k = ch2 if ch2 in C else ch
            if prev_c: out.append('्')
            out.append(C[k]); i += len(k); prev_c = True; continue
        if ch2 in ('ai', 'au') or ch in V:
            k = ch2 if ch2 in ('ai', 'au') else ch
            out.append(V[k][1] if prev_c else V[k][0]); i += len(k); prev_c = False; continue
        if ch in "'’‘" and not prev_c: out.append('ऽ'); i += 1; continue
        if prev_c: out.append('्'); prev_c = False
        out.append({'ṃ': 'ं', 'ḥ': 'ः', 'm̐': 'ँ'}.get(ch, ch)); i += 1
    if prev_c: out.append('्')
    d = ''.join(out)
    # written Sanskrit joins a final consonant to the next word (raktaś cety- -> रक्तश्चेत्य-, tad asti -> तदस्ति)
    d = re.sub('\u094d[ \\t]+(?=[\u0915-\u0939])', '\u094d', d)
    MATRA = {'अ': '', 'आ': 'ा', 'इ': 'ि', 'ई': 'ी', 'उ': 'ु', 'ऊ': 'ू', 'ऋ': 'ृ', 'ए': 'े', 'ऐ': 'ै', 'ओ': 'ो', 'औ': 'ौ'}
    d = re.sub('\u094d[ \\t]+([अआइईउऊऋएऐओऔ])', lambda m: MATRA[m.group(1)], d)
    return d.translate(DIG)

# ---------- page furniture ----------
FOOT = re.compile(r'(\d+) T H E S Ā D H A K A’ S S O U R C E B O O K|'
                  r'(?:O R I E N TAT I O N T O T H E PAT H O F S Ā D H A N A|E L E M E N T S O F S Ā D H A N A|M A P S O F S Ā D H A N A|'
                  r'S E L E C T E D T R A N S L AT I O N S O F P R I M A R Y S A N S K R I T T E X T S|'
                  r'K E Y P H I L O S O P H E R S O F T H E Ś Ā K TA - Ś A I VA T R A D I T I O N|K E Y T E X T S O F T H E Ś Ā K TA - Ś A I VA T R A D I T I O N|'
                  r'A G L O S S A R Y O F S Ā D H A N A) ?(\d+)?$')
DEVA = re.compile(r'[\u0900-\u097F\u0200-\u02FF]')

lines, page, footers = [], 0, []  # (text, page); footers: (index of the next line, page number)
i = 0
while i < len(raw):
    s = raw[i].rstrip()
    m = FOOT.search(s) if i > 100 else None
    if m:
        n = m.group(1) or m.group(2)
        s = s[:m.start()].rstrip()
        if n: footers.append((len(lines), int(n)))
    # a sidebar of glossary terms at the top of a page (the glossary in Appendix C holds them all)
    if raw[i - 1].strip() == '' if i else False:
        head = [x for x in raw[i:i + 3]]
        if any(DEVA.search(x) for x in head) and len(s) <= 40 and not s.startswith(('Mahārthamañjarī', 'Paramārthasāra')):
            last = ''
            while i < len(raw):
                x = raw[i].strip()
                if not x or len(x) > 52: break
                if last.endswith(('.', '…')) and not any(DEVA.search(y) for y in raw[i:i + 3]): break
                last = x; i += 1
            continue
    if s.strip() in ('–', '') or re.fullmatch(r'\d\. ?', s.strip()):
        lines.append(('', page)) if s.strip() == '' else None
        i += 1; continue
    lines.append((s.strip().replace('\x02', '\u00ad'), page)); i += 1

text = [t for t, _ in lines]
pg, f = [0] * len(lines), 0
for k in range(len(lines)):
    while f < len(footers) and footers[f][0] <= k: f += 1
    pg[k] = footers[f][1] if f < len(footers) else (footers[-1][1] + 1)
    # a footer closes its page: lines before footer index belong to it

def find(marker, start=0):
    for k in range(start, len(text)):
        if text[k].startswith(marker): return k
    raise SystemExit('marker not found: ' + marker)

def despace(s):  # "S Ū T R A 1 W I T H" -> "SŪTRA 1 WITH"
    return re.sub(r'(?<=\b\S) (?=\S\b)', '', s)

ENDP = re.compile(r'[.!?:”’)\]—…]$')
def paragraphs(block):
    """Join wrapped lines into paragraphs: a short line ending a sentence closes a paragraph."""
    out, cur = [], []
    for s in block:
        if not s:
            if cur and ENDP.search(cur[-1]) and len(cur[-1]) < 58: out.append(' '.join(cur)); cur = []
            continue
        if cur and cur[-1].endswith('\u00ad'): cur[-1] = cur[-1][:-1] + s  # soft hyphen at a line end
        elif cur and cur[-1].endswith('-') and not cur[-1].endswith(' -'): cur[-1] = cur[-1] + s  # hyphen split across lines
        elif cur and cur[-1].endswith('‐'): cur[-1] = cur[-1][:-1] + s
        else: cur.append(s)
        if ENDP.search(s) and len(s) < 58: out.append(' '.join(cur)); cur = []
    if cur: out.append(' '.join(cur))
    return [re.sub(r'\s+', ' ', p).replace('\u00ad', '').strip() for p in out if p.strip()]

def is_heading(s, nxt):
    return (s and len(s) < 64 and not ENDP.search(s.rstrip('?')) and s[0].isupper() and nxt[:1].isupper()
            and not re.search(r'[,;]$', s) and len(s.split()) <= 10)

STOP = set(('the of and is to that who by which from with one all not for are be as it its his he this when what where i my you your on in at was '
            'there their these into him her she they them or nor but so if then an we us our has have had no every each whoever whatever how why').split())
DIA = re.compile('[āīūṛṝḷṅñṭḍṇśṣṃḥ]')
def sanskrit(s):
    if '|' in s or '‖' in s: return True
    ws = [w.strip('.,;:!?“”‘’\'"()—–-').lower() for w in s.split()]
    stops = sum(w in STOP for w in ws); dia = sum(bool(DIA.search(w)) for w in ws)
    return (dia >= 1 and stops == 0) or (dia >= 3 and dia >= 3 * stops)
def english(s): return not sanskrit(s)

book = {'work': 'The Sādhaka’s Sourcebook', 'subtitle': 'A Living Repository of Study & Contemplation for Sādhana School',
        'author': 'Jacob Kyle', 'publisher': 'Embodied Philosophy Press', 'edition': '2nd edition', 'isbn': '978-0-557-77785-3', 'url': '',
        'note': 'Text as printed in the 2nd edition (Sourcebook_INTERIOR_ISBN-9780557777853). Root verses carry the book’s IAST; the book prints no '
                'Devanāgarī for them, so devanagari is converted from the IAST letter by letter and must be checked in Ops before it can post. '
                'Glossary Devanāgarī is converted the same way (the PDF’s own Devanāgarī did not survive text extraction). Page numbers are the printed pages.',
        'parts': [], 'sections': [], 'passages': [], 'maps': [], 'philosophers': [], 'texts': [], 'glossary': []}

def slug(s): return re.sub(r'[^a-z0-9]+', '-', unicodedata.normalize('NFD', s.lower().replace('–', '-')).encode('ascii', 'ignore').decode()).strip('-')
def add_section(sid, part, title, kind, page, intro=''):
    book['sections'].append({'id': sid, 'part': part, 'title': title, 'kind': kind, 'page': page, **({'intro': intro} if intro else {})})

PARTS = [(1, 'Orientation to the Path of Sādhana'), (2, 'Elements of Sādhana'), (3, 'Maps of Sādhana'),
         (4, 'Selected Translations of Primary Sanskrit Texts'), ('A', 'Key Philosophers of the Śākta-Śaiva Tradition'),
         ('B', 'Key Texts of the Śākta-Śaiva Tradition'), ('C', 'A Glossary of Sādhana')]
book['parts'] = [{'id': str(p), 'title': t} for p, t in PARTS]

# ---------- letter + Part 1: essays ----------
CH = [('letter', 'Letter from Jacob', 'Letter from Jacob', 'Contents'),
      ('what-is-the-sourcebook', 'I. What is the Sādhaka’s Sourcebook?', 'I What is the Sādhaka’s', 'II Defining Sādhana'),
      ('defining-sadhana', 'II. Defining Sādhana & Sādhaka', 'II Defining Sādhana', 'III The Three Pillars'),
      ('three-pillars', 'III. The Three Pillars of Kriyā-Yoga', 'III The Three Pillars', 'IV Philosophical Grounding'),
      ('philosophical-grounding', 'IV. Philosophical Grounding & View', 'IV Philosophical Grounding', 'V A New Renaissance'),
      ('new-renaissance', 'V. A New Renaissance of the Humanities', 'V A New Renaissance', 'VI The Purpose of Sādhana'),
      ('purpose-of-sadhana', 'VI. The Purpose of Sādhana', 'VI The Purpose of Sādhana', 'VII Embodied & Practical'),
      ('embodied-integration', 'VII. Embodied & Practical Integration', 'VII Embodied & Practical', 'VIII Ethical & Relational'),
      ('ethical-relational', 'VIII. Ethical & Relational Dimensions', 'VIII Ethical & Relational', 'IX The Guru Principle'),
      ('guru-principle', 'IX. The Guru Principle', 'IX The Guru Principle', 'X Thresholds of Recognition'),
      ('thresholds', 'X. Thresholds of Recognition', 'X Thresholds of Recognition', 'P A R T T W O')]
SUBHEADS = set("""Purpose of the Sourcebook|How to Use the Sourcebook|What is Sādhana?|What is a Sādhaka?|The Difference between a Seeker and a Sādhaka|The Obstacle of Individualism|The Contemplative Hypothesis|Approaching Sādhana Like a Scientist|The Principles of Kriyā Yoga and Their Contemporary|TAPAS: The Discipline of Depth|SVĀDHYĀYA: Studying the Self Beyond the self|Pathi – Recitation as Vibration|Cintā – The Study of Meaning|ĪŚVARA-PRAṆIDHĀNA: Redirecting Desire Toward the Source|Desire as Spiritual Engine|Why Deities?|The Kriyā Yoga Triad as Contemplative Methodology|The View (Darśana) that Grounds Our Sādhana|1. Consciousness as Creative, Not Passive|2. The Body as a Locus of Revelation|3. Language as Vibratory and Causal|4. Form and Formlessness Are Not Opposed|Holding the View as a Living Orientation|Knowledge as Transformation: Embodied Epistemologies|The Role of Imagination and Aesthetic Insight|Working with Primary Texts|A Historical Parallel: The Renaissance Humanism of Europe|Toward a New Renaissance of Contemplative Culture|Texts as Seeds for a Visionary Future|The Aim of Sādhana|Sādhana as Pedagogy|The Role of the Texts in Sādhana|Practice Rhythms and Thresholds|Intensification|Integration|Unfolding|Obstacles and Spiritual Friction|Sacrifice and Renunciation in a Modern Context|The Ethic of Practice: Relating to Others as Sādhaka|Humility and the Invisible Currents of Ego|Spiritual Friendship|Boundaries and Accountability|Compassion Without Performance|Learning Without Dogma|Resonance, Not Authority|The Inner Guru and the Field of Subtle Learning|Moments When the World Turns Inside Out""".split('|'))
TITLE_TAIL = {'Sourcebook?', 'Sādhaka', 'View', 'Humanities', 'Integration', 'Dimensions'}
for sid, title, a, b in CH:
    s0 = find(a) + 1
    while text[s0] in TITLE_TAIL or text[s0].startswith('M A P P I N G'): s0 += 1
    e0 = find(b, s0)
    block = text[s0:e0]
    if sid == 'letter': block = block[2:]  # "Dear sādhaka," "Welcome"
    add_section(sid, '1' if sid != 'letter' else '0', title, 'essay', pg[s0])
    heading, n = '', 0
    buf, start = [], s0
    def flush():
        global n
        for p in paragraphs(buf):
            if (len(p) < 25 and not ENDP.search(p)) or 'P RINCIPLE' in p or 'T HEMATIC' in p: continue
            n += 1
            book['passages'].append({'id': f'sb-{sid}-{n}', 'section': sid, 'kind': 'prose', 'heading': heading, 'text': p, 'page': pg[start]})
    skip = False
    for k, s in enumerate(block):
        if s.startswith(('P RINCIPLE', 'T HEMATIC')) or s in ('The Three Pillars of Kriyā-Yoga (Patañjali II.1)', 'Core Concepts of Non-Dual Śākta-Śaiva Darśana'): skip = True; continue
        if s == 'Application' and heading.endswith('Contemporary'): heading += ' Application'; continue
        if s in SUBHEADS or s.startswith('M A P P I N G'):
            skip = False
            flush(); buf = []; start = s0 + k
            heading = 'Mapping the Terrain: Inner Markers of Transformation' if s.startswith('M A P P I N G') else s
            continue
        if not skip: buf.append(s)
    flush()

# ---------- Part 2: elements ----------
EL = ['Mantra', 'Mudrā', 'Nyāsa', 'Prāṇāyāma', 'Dhyāna', 'Pūjā & Yajña', 'Bhāvanā', 'Japa', 'Pratyāhāra', 'Darśana', 'Mauna', 'Dīkṣā',
      'Guru-Tattva', 'Śravaṇa – Manana – Nididhyāsana', 'Rasa-Sādhana', 'Kula-Yoga', 'Saṃkalpa', 'Uccāra', 'Bhūta-Śuddhi', 'Śānta-Rasa', 'Sahṛdaya']
p2 = find('P A R T T W O'); p3 = find('P A R T T H R E E')
idx = []
for name in EL:
    k = next(k for k in range(p2, p3) if text[k] == name)
    idx.append(k)
idx.append(p3)
for j, name in enumerate(EL):
    sid = 'el-' + slug(name)
    add_section(sid, '2', name, 'element', pg[idx[j]])
    for n, p in enumerate(paragraphs(text[idx[j] + 1:idx[j + 1]]), 1):
        book['passages'].append({'id': f'sb-{sid}-{n}', 'section': sid, 'kind': 'prose', 'heading': name, 'text': p, 'page': pg[idx[j]]})

# ---------- Part 3: maps ----------
p4 = find('P A R T F O U R')
mtext = text[p3 + 2:p4]
add_section('maps', '3', 'Maps of Sādhana', 'maps', pg[p3])
cur = None; group = ''
GROUPS = ('Subtle Energetics', 'Psycho-Spiritual Layers', 'Afflictions & Obstacles', 'Energetic Forces', 'Doctrinal Frameworks & Maps Of Consciousness')
for s in mtext:
    if not s: continue
    if s in GROUPS: group = s; continue
    if re.fullmatch(r'[A-ZĀĪŪṚṆṢŚḌṬÑṄ0-9()\- ,.’\'–]+', s) and len(s) > 6 and ' ' in s:
        cur = {'id': 'map-' + slug(despace(s))[:60], 'group': group, 'title': despace(s).title().replace("'S", "'s"), 'items': [], 'note': ''}
        book['maps'].append(cur); continue
    m = re.match(r'^(\d) (\S+(?: \([^)]*\))?|\S+-\S+) (.+)$', s)
    if cur is not None and m:
        cur['items'].append({'n': int(m.group(1)), 'term': m.group(2), 'gloss': m.group(3)}); continue
    if s.startswith(('Thirty-Six Tattvas', 'Seven Bhūmis')):
        cur = {'id': 'map-' + slug(s)[:60], 'group': group, 'title': s, 'items': [], 'note': ''}
        book['maps'].append(cur); continue
    if cur is not None:
        if cur['items'] and not ENDP.search(cur['items'][-1]['gloss']) and s[:1].islower():
            cur['items'][-1]['gloss'] += ' ' + s
        elif cur['title'].startswith('Seven Bhūmis') and s.endswith(').'):
            cur['items'].append({'n': len(cur['items']) + 1, 'term': s.rstrip('.'), 'gloss': ''})
        else:
            cur['note'] = (cur['note'] + ' ' + s).strip()
MAP_TITLES = ['Five Prāṇa-Vāyus (Vital Currents)', 'Six (or Seven) Cakras', 'Five Tattvas of the Mahābhūtas (Elements)', 'Kuṇḍalinī-Śakti’s Pathways',
 'Five Kośas (Sheaths of Being)', 'Three Bodies (Śarīras)', 'Four States of Consciousness', 'Five Kleśas (Afflictions) – Yoga-Sūtra II.3',
 'Six Enemies of the Mind (Ṣaḍ-ripu)', 'Three Guṇas (Qualities of Nature)', 'Three Śaktis of Śiva', 'Five Acts of Śiva (Pañca-kṛtya)',
 'Thirty-Six Tattvas (Levels of Reality in Śaiva Tantra)', 'Four Stages of Speech (Vāk-paryāya)', 'Four Methods (Upāyas) of Śaiva Yoga',
 'Three Stages of Tantrik Purification', 'Seven Bhūmis (Stages of Awakening)', 'Nine Rasas (Emotional Essences)']
assert len(MAP_TITLES) == len(book['maps']), len(book['maps'])
for mp, t in zip(book['maps'], MAP_TITLES):
    mp['title'] = t; mp['id'] = 'map-' + slug(t)[:50]; mp['group'] = mp['group'].replace(' Of ', ' of ')
    mp['note'] = re.sub(r'^\(?Condensed overview\)\s*|^overview\)\s*', '', mp['note'])
    if t.startswith('Seven Bhūmis'): mp['note'] = 'Variously enumerated in Kaula and Yoga texts.'
    if t.startswith('Thirty-Six'): mp['note'] = '(Condensed overview) ' + mp['note']

# ---------- Part 4: translations ----------
TEXTS = [('shiva-sutras', 'Śiva Sūtras', 'with Kṣemarāja’s Vimarśinī', 'Śiva Sūtras with Kṣemarāja’s'),
         ('spanda-nirnaya', 'Spanda-nirṇaya', 'of Kṣemarāja (on the Spandakārikā)', 'Spanda-nirṇaya of Kṣemarāja'),
         ('shivastotravali', 'Śivastotrāvalī', 'of Utpaladeva', 'Śivastotrāvalī of Utpaladeva'),
         ('vijnana-bhairava', 'Vijñāna Bhairava Tantra', '', 'Vijñāna Bhairava Tantra'),
         ('pratyabhijna-hrdaya', 'Pratyabhijñā-hṛdaya', 'of Kṣemarāja, with his auto-commentary', 'Pratyabhijñā-hṛdaya of'),
         ('paramarthasara', 'Paramārthasāra', 'of Abhinavagupta, with Yogarāja’s Vivṛti', 'Paramārthasāra of'),
         ('maharthamanjari', 'Mahārthamañjarī', 'of Maheśvarānanda, with the Parimala', 'Mahārthamañjarī of')]
ENTRY = re.compile(r'^(Śiva Sūtra .* W I T H|Spandakārikā .*(W I T H|with)|Spanda-?nirṇaya (O N|C LO S I N G)|S TOT R A \d|V E R S E( S)? \d|'
                   r'S Ū T R A \d|K Ṣ E M A R Ā J A’ S C LO S I N G|YO G A R Ā J A’ S|Paramārthasāra [\d ]+.*W I T H|Mahārthamañjarī (G ĀT H Ā|C LO S I N G))')
starts = [find('T R A N S L AT I O N', find(t[3].split()[0], p4) - 3) for t in TEXTS]
starts = []
k = p4
for t in TEXTS:
    k = find(t[3], k); starts.append(k)
end4 = find('A P P E N D I X A', p4)
starts.append(end4)
note_start = find('A Note on Reading, Study')
book['sections'].append({'id': 'reading-note', 'part': '4', 'title': 'A Note on Reading, Study, and Bhāvanā', 'kind': 'essay', 'page': pg[note_start]})
for n, p in enumerate(paragraphs(text[note_start + 1:starts[0] - 1]), 1):
    book['passages'].append({'id': f'sb-reading-note-{n}', 'section': 'reading-note', 'kind': 'prose', 'heading': 'A Note on Reading, Study, and Bhāvanā', 'text': p, 'page': pg[note_start]})

LABELS = {
 ('shivastotravali', '1.1'): 'Bhakti as the path beyond paths', ('shivastotravali', '1.10'): 'Every experience is the path',
 ('shivastotravali', '1.11'): 'Bhakti beyond liberation', ('shivastotravali', '1.21'): 'The ocean of bhakti-nectar',
 ('shivastotravali', '1.22'): 'Jīvanmukti as the next mouthful', ('shivastotravali', '1.24'): 'The mind, by nature the seed of suffering, transformed',
 ('shivastotravali', '2.8'): 'The paradoxical Śiva', ('shivastotravali', '16.7'): 'The ecstatic devotee', ('shivastotravali', '16.8'): 'Every state turned to bhakti',
 ('vijnana-bhairava', '15'): 'The state of Bhairava', ('vijnana-bhairava', '20'): 'Śakti as the door', ('vijnana-bhairava', '24'): 'Breath at the threshold',
 ('vijnana-bhairava', '49'): 'The heart-space, the dissolved senses', ('vijnana-bhairava', '60'): 'Sight in an empty place', ('vijnana-bhairava', '70'): 'Remembered bliss',
 ('vijnana-bhairava', '71'): 'Meeting a beloved after long absence', ('vijnana-bhairava', '73'): 'Carried by song', ('vijnana-bhairava', '74'): 'Wherever the mind comes to rest',
 ('vijnana-bhairava', '96'): 'Watching a desire arise', ('vijnana-bhairava', '97'): 'Before the wave', ('vijnana-bhairava', '116'): 'Wherever the mind goes',
 ('vijnana-bhairava', '118'): 'In the marked moments', ('vijnana-bhairava', '139'): 'When the four-fold has dwindled'}

def ref_of(h, tid):
    c = h.replace(' ', '')
    m = re.search(r'(\d+(?:[.,]\d+)*(?:[–-]\d+)?)', c)
    num = (m.group(1) if m else '').replace('-', '–')
    if 'CLOSING' in c and tid == 'maharthamanjari': return 'Closing gāthā ' + num, ''
    if 'CLOSING' in c: return ('Closing verses ' + num if num and tid == 'spanda-nirnaya' else 'Closing verse' + (' ' + num if num and tid != 'pratyabhijna-hrdaya' else '')), ''
    if tid == 'shivastotravali':
        m = re.match(r'STOTRA(\d+),VERSE(\d+)', c)
        k = f'{m.group(1)}.{m.group(2)}'
        return f'Stotra {m.group(1)}, verse {m.group(2)}', LABELS.get((tid, k), '')
    if tid == 'vijnana-bhairava':
        m = re.match(r'VERSES?(\d+)(AND(\d+)AB)?', c)
        ref = f'Verses {m.group(1)} and {m.group(3)}ab' if m.group(2) else f'Verse {m.group(1)}'
        return ref, LABELS.get((tid, m.group(1)), '')
    if 'Maṅgal' in h: return 'Maṅgalācaraṇa', 'Yogarāja’s opening verse'
    if c.startswith(('SpandanirṇayaON', 'Spanda-nirṇayaON')): return 'Nirṇaya on ' + num, 'From Kṣemarāja’s commentary'
    return {'maharthamanjari': 'Gāthā ', 'pratyabhijna-hrdaya': 'Sūtra ', 'paramarthasara': 'Verse ', 'spanda-nirnaya': 'Kārikā ', 'shiva-sutras': 'Sūtra '}.get(tid, '') + num, ''

for j, (tid, name, sub, _) in enumerate(TEXTS):
    blk = list(range(starts[j] + 1, starts[j + 1]))
    heads = [k for k in blk if ENTRY.match(text[k])]
    if not heads: raise SystemExit(f"no entries in {tid}: {text[starts[j]]!r} next {text[starts[j]+1:starts[j]+8]}")
    # the title may wrap ("Pratyabhijñā-hṛdaya of" / "Kṣemarāja"); the intro runs to the first entry
    intro_from = starts[j] + 1
    while text[intro_from] in ('Kṣemarāja', 'Abhinavagupta', 'Maheśvarānanda', 'Vimarśinī'): intro_from += 1
    intro = ' '.join(paragraphs(text[intro_from:heads[0]]))
    add_section(tid, '4', name, 'translation', pg[starts[j]], intro)
    book['sections'][-1]['subtitle'] = sub
    for h, k in enumerate(heads):
        stop = heads[h + 1] if h + 1 < len(heads) else starts[j + 1]
        head = text[k]
        body = text[k + 1:stop]
        while body and body[0] and not english(body[0]) and len(body[0]) < 30 and body[0][:1].isupper() and '|' not in body[0] and tid == 'shivastotravali':
            head += ' ' + body.pop(0)   # wrapped title ("T R A N S F O R M E D")
        while body and re.fullmatch(r'(?:[A-Z] )+[A-Z]', body[0]): head += ' ' + body.pop(0)
        ref, label = ref_of(head, tid)
        # Sanskrit lines up to the verse end (‖ / ||), then any further Sanskrit (a quoted gloss), then the English
        skt, gloss = [], []
        q = 0
        while q < len(body) and body[q] and not english(body[q]):
            skt.append(body[q]); q += 1
        if any('||' in s for s in skt):
            last = max(i for i, s in enumerate(skt) if '||' in s)
            skt, gloss = skt[:last + 1], skt[last + 1:]
        rest = paragraphs(body[q:])
        translation = rest[0] if rest else ''
        commentary = rest[1:]
        # inside the commentary, quoted verses keep their own paragraph
        iast = '\n'.join(skt).replace('||', '‖').replace(' ‖', ' ‖')
        iast = re.sub(r'\s*‖\s*\n', ' ‖\n', iast)
        iast = re.sub(r'‖\n([\d.–]+ ‖)$', r'‖ \1', iast)
        is_comm = ref.startswith('Nirṇaya on') or ('||' not in '\n'.join(skt) and not re.search(r'[|‖]', iast) and tid == 'spanda-nirnaya' and 'Nirṇaya' in ref)
        e = {'id': f'sb-{tid}-{slug(ref) or h + 1}', 'section': tid, 'kind': 'commentary' if is_comm else 'verse', 'ref': ref,
             **({'label': label} if label else {}), 'iast': iast, 'devanagari': to_deva(iast) if iast and not is_comm else '',
             'translation': translation, 'commentary': commentary, 'page': pg[k]}
        if gloss: e['commentary_sanskrit'] = ' '.join(gloss)
        book['passages'].append(e)

SPLIT = {'sb-spanda-nirnaya-karika-1-3': 'The experiencing-self is self-evident', 'sb-spanda-nirnaya-karika-1-4': 'The very ‘I’ who is happy',
 'sb-spanda-nirnaya-karika-1-8': 'By the slightest contact', 'sb-spanda-nirnaya-karika-2-5': 'This kind of awareness is rare',
 'sb-spanda-nirnaya-karika-2-6-7': 'When the seeker’s resolution', 'sb-shivastotravali-stotra-1-verse-10': 'For those rich in the bhakti just described',
 'sb-vijnana-bhairava-verse-24': 'Between the in-breath and the out-breath', 'sb-vijnana-bhairava-verse-70': 'The bliss has never been',
 'sb-pratyabhijna-hrdaya-sutra-4': 'Supreme Śiva, intending', 'sb-pratyabhijna-hrdaya-sutra-8': 'The settled positions of every',
 'sb-pratyabhijna-hrdaya-sutra-11': 'Seen from the heart of the great teaching', 'sb-pratyabhijna-hrdaya-sutra-13': 'When his own fivefold acting is recognized',
 'sb-pratyabhijna-hrdaya-sutra-15': 'Consciousness herself, when she lets', 'sb-pratyabhijna-hrdaya-sutra-16': 'Once the bliss of consciousness',
 'sb-pratyabhijna-hrdaya-sutra-17': 'Awareness herself is the centre', 'sb-paramarthasara-verse-1': 'I take refuge in you:',
 'sb-paramarthasara-verse-6': 'This very capacity', 'sb-paramarthasara-verse-60': 'Take this image.', 'sb-paramarthasara-verse-74-75': 'For the knower of the Self,',
 'sb-paramarthasara-verse-76': 'For such a worshiper', 'sb-paramarthasara-verse-78': 'His own power of the breath', 'sb-paramarthasara-verse-82': 'In knowing the Self there is no restriction',
 'sb-maharthamanjari-gatha-53': 'The Lord, deva, is so called', 'sb-maharthamanjari-gatha-67': 'This reality, taken up here'}
for e in book['passages']:
    w = SPLIT.pop(e['id'], None)
    if w:
        k = e['translation'].index(w)
        e['commentary'] = [e['translation'][k:].strip()] + e['commentary']
        e['translation'] = e['translation'][:k].strip()
if SPLIT: raise SystemExit('split not applied: ' + ', '.join(SPLIT))

# ---------- Appendix A: philosophers ----------
a0 = end4; b0 = find('A P P E N D I X B', a0)
add_section('philosophers', 'A', 'Key Philosophers of the Śākta-Śaiva Tradition', 'appendix', pg[a0])
cur = None
for s in text[a0 + 3:b0]:
    m = re.match(r'^([A-ZĀĪŪŚṢṚ][\wāīūṛṣśṇṭḍṅñḥṃ]+) \((c\. [^)]+)\) — (.*)$', s)
    if m:
        cur = {'id': 'ph-' + slug(m.group(1)), 'name': m.group(1), 'dates': m.group(2), 'text': m.group(3), 'page': pg[a0]}
        book['philosophers'].append(cur)
    elif cur is not None and s:
        cur['text'] += (' ' if not cur['text'].endswith('-') else '') + s
intro = paragraphs(text[a0 + 3:a0 + 3 + next(i for i, s in enumerate(text[a0 + 3:b0]) if ' — ' in s and '(c.' in s)])
book['sections'][-1]['intro'] = ' '.join(intro)
for ph in book['philosophers']: ph['text'] = re.sub(r'\s+', ' ', ph['text']).strip()

# ---------- Appendix B: texts ----------
c0 = find('A P P E N D I X C', b0)
add_section('texts', 'B', 'Key Texts of the Śākta-Śaiva Tradition', 'appendix', pg[b0])
SUBS = iter(['Trika and Bhairava Tantras', 'Kaula / Krama / Kubjikā', 'Śrīvidyā', 'Foundational Sūtra Texts', 'Works of Utpaladeva',
             'Works of Abhinavagupta', 'Works of Kṣemarāja', 'Krama Tradition', 'Spanda Tradition (Other)', 'Tantrāloka and Śrīvidyā Sub-commentaries'])
grp, sub_ = '', ''
items = []
for s in text[b0 + 3:c0]:
    if not s: continue
    if re.match(r'^I{1,3}\. ', s): grp = s.split('. ', 1)[1]; continue
    if (re.fullmatch(r'[A-ZĀĪŪṚṆṢŚḌṬ/()\- ]+', s) and ' ' in s) or s.startswith('Tantrāloka and Śrīvidyā'): sub_ = next(SUBS); continue
    if items and items[-1]['gloss'] and not items[-1]['gloss'].endswith(('”', ')')) and ' — ' not in s and not re.search(r', [A-ZŚṚĀ][a-zāīūṛṣśṇ]+$', s):
        items[-1]['gloss'] += ' ' + s; continue
    m = re.match(r'^(.+?) \(([^)]+)\), (.+?) — (.*)$', s) or re.match(r'^(.+?), ([^,—]+?) — (.*)$', s)
    if m and m.re.groups == 4:
        items.append({'title': m.group(1), 'abbr': m.group(2), 'author': m.group(3), 'gloss': m.group(4), 'group': grp, 'subgroup': sub_}); continue
    if m and m.re.groups == 3:
        items.append({'title': m.group(1), 'abbr': '', 'author': m.group(2), 'gloss': m.group(3), 'group': grp, 'subgroup': sub_}); continue
    m = re.match(r'^(.+?) (?:\(([^)]+)\) )?[—–-] (.*)$', s)
    if m: items.append({'title': m.group(1).strip(), 'abbr': m.group(2) or '', 'gloss': m.group(3).strip(), 'group': grp, 'subgroup': sub_}); continue
    m = re.match(r'^(.+?), (.+)$', s)
    items.append({'title': m.group(1) if m else s, 'abbr': '', **({'author': m.group(2)} if m else {}), 'gloss': '', 'group': grp, 'subgroup': sub_})
book['texts'] = [dict(it, gloss=re.sub(r'\s+', ' ', it['gloss']).strip()) for it in items]

# ---------- Appendix C: glossary ----------
add_section('glossary', 'C', 'A Glossary of Sādhana', 'appendix', pg[c0])
grp, cur = '', None
for s in text[c0 + 2:]:
    if not s: continue
    if s.startswith(('How to Use This Glossary', 'This glossary is', 'Entries are grouped')): cur = None; continue
    m = re.match(r'^(I{1,3}|IV|V|VI{0,3})\. (.+)$', s)
    if m: grp = m.group(2); cur = None; continue
    m = re.match(r'^([^().]{1,60}?) (?:\(([^)]*)\) )?\(([^()]*[\u0900-\u097FȫȰȬȭȮȯȹȶȱȴƼ][^()]*)\)\. (.*)$', s)
    if m and grp and m.group(1)[:1].isupper():
        term = m.group(1).strip() + (f' ({m.group(2)})' if m.group(2) else '')
        cur = {'id': 'g-' + slug(m.group(1)), 'term': term, 'devanagari': to_deva(m.group(1).split(' (')[0]), 'definition': m.group(4), 'group': grp, 'page': None}
        book['glossary'].append(cur); continue
    if cur is not None:
        cur['definition'] += ('' if cur['definition'].endswith('-') else ' ') + s
for g in book['glossary']: g['definition'] = re.sub(r'\s+', ' ', g['definition']).strip(); g.pop('page')

# tidy
for p in book['passages']:
    for k in ('text', 'translation'):
        if k in p: p[k] = re.sub(r'\s+', ' ', p[k]).replace(' ,', ',').strip()
book = json.loads(json.dumps(book, ensure_ascii=False).replace('\\u00ad', '').replace('\u00ad', ''))
json.dump(book, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(len(book['sections']), 'sections', len(book['passages']), 'passages', len(book['maps']), 'maps', len(book['philosophers']), 'philosophers', len(book['texts']), 'texts', len(book['glossary']), 'glossary')
