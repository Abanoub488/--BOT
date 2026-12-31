// ─────────────────────────────────────────────
//  𝐔𝐀𝟎𝟕 · scripts/build-christian-data.mjs
//  Builds the offline data files used by modules/x-christian.js.
//  Nothing here is invented: every string is copied out of the public source
//  listed in assets/christian/SOURCES.md. Re-run only when the sources change.
//
//    node scripts/build-christian-data.mjs            (downloads, then writes)
//    node scripts/build-christian-data.mjs --offline   (uses /tmp caches)
//
//  Sources
//   · Bible (Arabic Smith & Van Dyck, 1865): https://api.getbible.net/v2/arabicsv.json
//   · Coptic Synaxarium (Arabic): copticchurch.net/synaxarium/ar/<month>_<day>,
//     mirrored as JSON by https://github.com/abanobmikaeel/coptic.io
//     (packages/data/src/ar/synaxarium/canonical.json)
//   · Coptic Agpeya prayers (Arabic): https://st-takla.org/Agpeya/Agbeya_01_Prime_.html
//     (windows-1256 encoded)
//   · Quran (Uthmani text, Tanzil): https://api.alquran.cloud/v1/quran/quran-uthmani
//   · Deuterocanonical books (الأسفار القانونية الثانية), Arabic: St-Takla.org,
//     one page per book, starting at the index
//     https://st-takla.org/pub_Deuterocanon/Deuterocanon-Apocrypha_El-Asfar_El-Kanoneya_El-Tanya__0-index_.html
// ─────────────────────────────────────────────
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'assets', 'christian');
const CACHE = '/tmp';
const offline = process.argv.includes('--offline');

const BIBLE_URL = 'https://api.getbible.net/v2/arabicsv.json';
const SYNAX_URL = 'https://raw.githubusercontent.com/abanobmikaeel/coptic.io/HEAD/packages/data/src/ar/synaxarium/canonical.json';
const AGPEYA_URL = 'https://st-takla.org/Agpeya/Agbeya_01_Prime_.html';
const QURAN_URL = 'https://api.alquran.cloud/v1/quran/quran-uthmani';
const DEUTERO_BASE = 'https://st-takla.org/pub_Deuterocanon/';
const DEUTERO_INDEX = `${DEUTERO_BASE}Deuterocanon-Apocrypha_El-Asfar_El-Kanoneya_El-Tanya__0-index_.html`;

const MONTHS_EN = ['Tout', 'Baba', 'Hator', 'Kiahk', 'Toba', 'Amshir', 'Baramhat', 'Baramouda', 'Bashans', 'Paona', 'Epep', 'Mesra', 'Nasie'];

async function cached(name, url) {
  const file = path.join(CACHE, name);
  if (fs.existsSync(file) && fs.statSync(file).size > 1000) return fs.readFileSync(file);
  if (offline) throw new Error(`offline: ${file} missing`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(file, buf);
  return buf;
}

// the two big files get one line per book / surah, so they stay greppable and a
// diff shows the book that changed instead of the whole file on one line
const writeList = (name, obj, listKey, dir = OUT) => {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  const head = Object.entries(obj).filter(([k]) => k !== listKey)
    .map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',');
  const body = obj[listKey].map((item) => JSON.stringify(item)).join(',\n');
  fs.writeFileSync(file, `{${head},"${listKey}":[\n${body}\n]}\n`);
  console.log(`${name}: ${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
};

const write = (name, obj, dir = OUT) => {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  // the two big files stay compact; the small ones stay readable
  const indent = name === 'bible.json' || name === 'quran.json' ? 0 : 1;
  fs.writeFileSync(file, JSON.stringify(obj, null, indent) + '\n');
  console.log(`${name}: ${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
};

// ── 1. Bible: psalms + the curated verse list ────────────────────────────────
const bible = JSON.parse((await cached('arabicsv.json', BIBLE_URL)).toString('utf8'));
const books = new Map(bible.books.map((b) => [b.nr, b]));

const psalmBook = books.get(19);
if (!psalmBook) throw new Error('no Psalms book');
const psalms = {};
for (const ch of psalmBook.chapters) psalms[ch.chapter] = ch.verses.map((v) => v.text.trim());
if (Object.keys(psalms).length !== 150) throw new Error(`expected 150 psalms, got ${Object.keys(psalms).length}`);

// the whole canon this text ships: 66 books, Genesis → Revelation
const bibleBooks = bible.books.map((b) => ({
  number: b.nr,
  name: b.name,
  chapters: b.chapters.map((ch) => ({
    chapter: ch.chapter,
    verses: ch.verses.map((v) => v.text.trim()),
  })),
}));
if (bibleBooks.length !== 66) throw new Error(`expected 66 books, got ${bibleBooks.length}`);

// [book, chapter, first verse, last verse] — real references, text taken from the dataset
const REFS = [
  [1, 1, 1, 1], [1, 1, 27, 27], [1, 12, 2, 3], [1, 28, 15, 15], [2, 14, 14, 14], [2, 20, 12, 12],
  [5, 6, 5, 5], [5, 31, 6, 6], [6, 1, 9, 9], [9, 16, 7, 7], [18, 19, 25, 25], [18, 42, 5, 5],
  [19, 23, 1, 6], [19, 27, 1, 1], [19, 34, 18, 18], [19, 37, 4, 4], [19, 46, 1, 1], [19, 51, 10, 10],
  [19, 91, 1, 2], [19, 118, 24, 24], [19, 119, 105, 105], [19, 121, 1, 2], [19, 139, 14, 14],
  [19, 145, 18, 18], [19, 147, 3, 3], [20, 3, 5, 6], [20, 16, 3, 3], [20, 18, 10, 10],
  [21, 3, 1, 1], [23, 26, 3, 3], [23, 40, 31, 31], [23, 41, 10, 10], [23, 41, 13, 13],
  [23, 43, 2, 2], [23, 53, 5, 5], [23, 55, 8, 9], [24, 29, 11, 11], [24, 33, 3, 3],
  [25, 3, 22, 23], [26, 36, 26, 26], [33, 6, 8, 8], [36, 3, 17, 17], [39, 3, 6, 6],
  [40, 5, 14, 14], [40, 5, 16, 16], [40, 6, 9, 13], [40, 6, 33, 33], [40, 7, 7, 7],
  [40, 11, 28, 30], [40, 28, 19, 20], [41, 11, 24, 24], [41, 16, 15, 16], [42, 6, 31, 31],
  [42, 6, 37, 38], [43, 1, 1, 1], [43, 1, 12, 12], [43, 3, 16, 16], [43, 3, 17, 17],
  [43, 8, 12, 12], [43, 10, 10, 10], [43, 11, 25, 25], [43, 14, 1, 3], [43, 14, 6, 6],
  [43, 14, 27, 27], [43, 15, 5, 5], [43, 16, 33, 33], [44, 1, 8, 8], [44, 4, 12, 12],
  [45, 1, 16, 16], [45, 3, 23, 23], [45, 5, 8, 8], [45, 6, 23, 23], [45, 8, 1, 1],
  [45, 8, 28, 28], [45, 8, 31, 31], [45, 8, 38, 39], [45, 10, 9, 9], [45, 12, 1, 2],
  [45, 12, 12, 12], [46, 10, 13, 13], [46, 13, 4, 7], [46, 13, 13, 13], [46, 15, 57, 57],
  [47, 4, 16, 18], [47, 5, 17, 17], [47, 12, 9, 9], [48, 2, 20, 20], [48, 5, 22, 23],
  [49, 2, 8, 9], [49, 4, 32, 32], [49, 6, 10, 11], [50, 1, 6, 6], [50, 4, 6, 7],
  [50, 4, 13, 13], [50, 4, 19, 19], [51, 3, 12, 12], [51, 3, 23, 23], [52, 5, 16, 18],
  [55, 1, 7, 7], [55, 3, 16, 16], [58, 4, 12, 12], [58, 4, 16, 16], [58, 11, 1, 1],
  [58, 12, 2, 2], [58, 13, 5, 5], [58, 13, 8, 8], [59, 1, 5, 5], [59, 4, 8, 8],
  [60, 2, 24, 24], [60, 5, 7, 7], [61, 1, 4, 4], [62, 1, 9, 9], [62, 4, 7, 8],
  [62, 4, 18, 18], [62, 5, 14, 14], [65, 1, 24, 25], [66, 3, 20, 20], [66, 21, 4, 4],
];

const verses = REFS.map(([nr, ch, v1, v2]) => {
  const book = books.get(nr);
  if (!book) throw new Error(`no book ${nr}`);
  const chapter = book.chapters.find((c) => c.chapter === ch);
  if (!chapter) throw new Error(`no chapter ${book.name} ${ch}`);
  const picked = chapter.verses.filter((v) => v.verse >= v1 && v.verse <= v2);
  if (picked.length !== v2 - v1 + 1) throw new Error(`missing verses ${book.name} ${ch}:${v1}-${v2}`);
  return {
    ref: `${book.name} ${ch}:${v1 === v2 ? v1 : `${v1}-${v2}`}`,
    book: book.name,
    chapter: ch,
    verses: v1 === v2 ? String(v1) : `${v1}-${v2}`,
    text: picked.map((v) => v.text.trim()).join(' '),
  };
});

writeList('bible.json', {
  _meta: {
    source: 'الكتاب المقدس — ترجمة فان دايك (Smith & Van Dyck, 1865)',
    url: BIBLE_URL,
    books: bibleBooks.length,
    canon: 'الأسفار الستة والستون (العهد القديم 39 + العهد الجديد 27) — الأسفار القانونية الثانية غير موجودة في نص فان دايك',
    note: 'نص الكتاب المقدس كاملًا، منقول حرفيًا من المصدر',
  },
  books: bibleBooks,
}, 'books');

write('verses.json', {
  _meta: { source: 'الكتاب المقدس — ترجمة فان دايك (Smith & Van Dyck, 1865)', url: BIBLE_URL, count: verses.length, note: 'آيات مختارة، النص منقول حرفيًا من المصدر' },
  verses,
});

// ── 1c. The Quran (Uthmani text, Tanzil) ────────────────────────────────────
const quranRaw = JSON.parse((await cached('quran_uthmani.json', QURAN_URL)).toString('utf8'));
const surahs = (quranRaw.data?.surahs || []).map((s) => ({
  number: s.number,
  name: String(s.name || '').trim(),
  englishName: String(s.englishName || '').trim(),
  ayahs: (s.ayahs || []).map((a) => String(a.text || '').replace(/\uFEFF/g, '').trim()),
}));
if (surahs.length !== 114) throw new Error(`expected 114 surahs, got ${surahs.length}`);
writeList('quran.json', {
  _meta: {
    source: 'القرآن الكريم — الرسم العثماني (نص تنزيل / Tanzil Uthmani text)',
    url: QURAN_URL,
    surahs: surahs.length,
    ayahs: surahs.reduce((n, s) => n + s.ayahs.length, 0),
    note: 'المصحف كاملًا: 114 سورة، النص منقول حرفيًا من المصدر',
  },
  surahs,
}, 'surahs', path.join(ROOT, 'assets', 'quran'));

// ── 2. Coptic Synaxarium ────────────────────────────────────────────────────
const decodeEntities = (v) => String(v)
  .replace(/&quot;/g, '"').replace(/&apos;|&#0*39;/g, "'")
  .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&amp;/g, '&');

const syn = JSON.parse((await cached('syn_ar.json', SYNAX_URL)).toString('utf8'));
const days = {};
let entryCount = 0;
for (const month of MONTHS_EN) {
  const max = month === 'Nasie' ? 6 : 30;
  for (let d = 1; d <= max; d += 1) {
    const key = `${d} ${month}`;
    const rows = Array.isArray(syn[key]) ? syn[key] : [];
    const list = rows
      .filter((r) => r && r.name)
      .map((r) => {
        const raw = decodeEntities(r.text || '').replace(/\s+/g, ' ').trim();
        const cut = raw.length > 260 ? `${raw.slice(0, 260).replace(/\s+\S*$/, '')}…` : raw;
        return { name: decodeEntities(r.name).trim(), summary: cut, url: r.url || '' };
      });
    entryCount += list.length;
    days[key] = list;
  }
}
const emptyDays = Object.entries(days).filter(([, v]) => v.length === 0).map(([k]) => k);
write('saints.json', {
  _meta: {
    source: 'السنكسار القبطي (Coptic Synaxarium) — الكنيسة القبطية الأرثوذكسية',
    url: 'https://copticchurch.net/synaxarium/ar/',
    mirror: SYNAX_URL,
    days: Object.keys(days).length,
    entries: entryCount,
    emptyDays,
    note: 'تذكارات كل يوم قبطي (شهور توت…نسيء). الملخص مقتطف من نص السنكسار في المصدر.',
  },
  days,
});

// ── 3. Agpeya prayers (windows-1256 page → text) ────────────────────────────
const html = new TextDecoder('windows-1256').decode(await cached('prime.html', AGPEYA_URL));
const text = html
  .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
  .replace(/<br\s*\/?>/gi, '\n')
  .replace(/<\/(p|div|h\d|li|tr|td)>/gi, '\n')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ')
  .replace(/&quot;/g, '"')
  .replace(/&amp;/g, '&')
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>')
  .replace(/[ \t\u00a0]+/g, ' ');
const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);

const SECTIONS = [
  { id: 'opening', title: 'مقدمة كل ساعة', from: 'مقدمة كل ساعة', to: 'الصلاة الربانية' },
  { id: 'lords', title: 'الصلاة الربانية', from: 'اللهم اجعلنا مستحقين أن نقول بشكر:', to: 'صلاة الشكر' },
  { id: 'thanksgiving', title: 'صلاة الشكر', from: 'صلاة الشكر', to: 'المزمور الخمسون' },
  { id: 'trisagion', title: 'الثلاث تقديسات', from: 'الثلاث تقديسات', to: 'السلام لك' },
  { id: 'hailmary', title: 'السلام لك يا مريم', from: 'السلام لك', to: 'بدء قانون الإيمان', skipHeader: true },
  { id: 'absolution', title: 'التحليل', from: 'التحليل', to: 'تحليل آخر' },
  { id: 'litany', title: 'طلبة تصلى آخر كل ساعة', from: 'طلبة تصلى آخر كل ساعة', to: 'صلاة الساعه الثالثه' },
];

let cursor = lines.lastIndexOf('مقدمة كل ساعة');   // the nav also links it; the body is the last one
const prayers = [];
for (const s of SECTIONS) {
  const start = lines.findIndex((l, i) => i >= cursor && l === s.from);
  if (start < 0) throw new Error(`section not found: ${s.from}`);
  const end = lines.findIndex((l, i) => i > start && l === s.to);
  if (end < 0) throw new Error(`section end not found: ${s.to}`);
  const skip = s.skipHeader ?? (s.from === s.title);
  const body = lines.slice(start + (skip ? 1 : 0), end).join(' ').replace(/\s+/g, ' ').trim();
  if (body.length < 40) throw new Error(`section too short: ${s.title}`);
  prayers.push({ id: s.id, title: s.title, text: body, source: AGPEYA_URL });
  cursor = end;
}
write('prayers.json', {
  _meta: { source: 'الأجبية — صلاة باكر (الكنيسة القبطية الأرثوذكسية)', url: AGPEYA_URL, note: 'النصوص منقولة حرفيًا من صفحة صلاة باكر' },
  prayers,
});

console.log(`synaxarium: ${entryCount} entries over ${Object.keys(days).length} days, empty: ${emptyDays.length}`);

// ── 4. Deuterocanonical books (الأسفار القانونية الثانية) ───────────────────
// St-Takla publishes one page per book; each chapter is either an ordered list
// of verses or, for Tobit, one numbered verse anchor per verse.
const DEUTERO_PAGES = [
  { id: 'tobit', name: 'طوبيا', sub: 'سفر طوبيا (طوبيت)', file: 'Deuterocanon-Apocrypha_El-Asfar_El-Kanoneya_El-Tanya__1-Tobit_.html' },
  { id: 'judith', name: 'يهوديت', sub: 'سفر يهوديت', file: 'Deuterocanon-Apocrypha_El-Asfar_El-Kanoneya_El-Tanya__2-Judith_.html' },
  { id: 'esther', name: 'تتمة أستير', sub: 'تتمة سفر أستير (الإصحاحات 10-16)', file: 'Deuterocanon-Apocrypha_El-Asfar_El-Kanoneya_El-Tanya__3-Esther_.html' },
  { id: 'wisdom', name: 'الحكمة', sub: 'سفر الحكمة (حكمة سليمان)', file: 'Deuterocanon-Apocrypha_El-Asfar_El-Kanoneya_El-Tanya__4-Wisdon-of-Solomon_.html' },
  { id: 'sirach', name: 'يشوع بن سيراخ', sub: 'سفر يشوع بن سيراخ', file: 'Deuterocanon-Apocrypha_El-Asfar_El-Kanoneya_El-Tanya__5-Wisdon-of-Joshua-Son-of-Sirach_.html' },
  { id: 'baruch', name: 'باروخ', sub: 'سفر نبوة باروخ (ومعه رسالة إرميا)', file: 'Deuterocanon-Apocrypha_El-Asfar_El-Kanoneya_El-Tanya__6-Baruch_.html' },
  { id: 'daniel-song', name: 'تسبحة الثلاثة فتية', sub: 'تتمة دانيال — الإصحاح الثالث', file: 'Deuterocanon-Apocrypha_El-Asfar_El-Kanoneya_El-Tanya__7-Daniel_.html', pick: 0 },
  { id: 'daniel-susanna', name: 'قصة سوسنة', sub: 'تتمة دانيال — الإصحاح الثالث عشر', file: 'Deuterocanon-Apocrypha_El-Asfar_El-Kanoneya_El-Tanya__7-Daniel_.html', pick: 1 },
  { id: 'daniel-bel', name: 'بيل والتنين', sub: 'تتمة دانيال — الإصحاح الرابع عشر', file: 'Deuterocanon-Apocrypha_El-Asfar_El-Kanoneya_El-Tanya__7-Daniel_.html', pick: 2 },
  { id: 'macc1', name: 'المكابيين الأول', sub: 'سفر المكابيين الأول', file: 'Deuterocanon-Apocrypha_El-Asfar_El-Kanoneya_El-Tanya__8-First-of-Maccabees_.html' },
  { id: 'macc2', name: 'المكابيين الثاني', sub: 'سفر المكابيين الثاني', file: 'Deuterocanon-Apocrypha_El-Asfar_El-Kanoneya_El-Tanya__9-Second-of-Maccabees_.html' },
  { id: 'ps151', name: 'المزمور 151', sub: 'المزمور المائة والحادي والخمسون', file: 'Deuterocanon-Apocrypha_El-Asfar_El-Kanoneya_El-Tanya_10-Psalm151-El-Mazmoor-151_.html' },
];

const cleanHtml = (raw) => {
  let text = raw
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
  for (const cut of ['←', 'روابط تفسير', 'اضغط هنا']) {
    const at = text.indexOf(cut);
    if (at > 20) text = text.slice(0, at).trim();
  }
  return text.replace(/^\s*\d+\s*[-–.]\s*/, '').replace(/^[\s.|]+|[\s.|]+$/g, '');
};

const UNIT_ORD = { 'الحادي': 1, 'الأول': 1, 'الاول': 1, 'الثاني': 2, 'الثالث': 3, 'الرابع': 4, 'الخامس': 5, 'السادس': 6, 'السابع': 7, 'الثامن': 8, 'التاسع': 9 };
const TEN_ORD = { 'العاشر': 10, 'العشرون': 20, 'الثلاثون': 30, 'الأربعون': 40, 'الخمسون': 50 };

/** "الإصحاح الحادي والعشرون" → 21 */
function chapterNumber(heading) {
  const text = String(heading || '');
  for (const [unit, n] of Object.entries(UNIT_ORD)) {
    if (new RegExp(`${unit}\\s+عشر`).test(text)) return 10 + n;
  }
  for (const [ten, tn] of Object.entries(TEN_ORD)) {
    for (const [unit, n] of Object.entries(UNIT_ORD)) {
      if (new RegExp(`${unit}\\s+و\\s*${ten}`).test(text)) return tn + n;
    }
    if (text.includes(ten)) return tn;
  }
  for (const [unit, n] of Object.entries(UNIT_ORD)) if (text.includes(unit)) return n;
  return null;
}

/** All chapters of one St-Takla page: verse anchors, ordered lists, or numbered paragraphs. */
function parseDeuteroPage(html) {
  const headings = [];
  const headRe = /<a name="[^"]*">([^<]*)<\/a>/gi;
  let hm;
  while ((hm = headRe.exec(html))) {
    const title = hm[1].replace(/<[^>]+>/g, '').trim();
    if (title && (title.includes('صحاح') || (title.includes('مزمور') && title.includes('المائة')))) {
      headings.push({ title, at: hm.index });
    }
  }

  // Tobit: one verse anchor per verse, numbered by the page itself
  const anchors = [...html.matchAll(/<a[^>]+showVerses\.php\?book=\d+&(?:amp;)?chapter=(\d+)&(?:amp;)?vmin=\d+[^>]*>[^<]*<\/a>/gi)];
  if (anchors.length >= 3) {
    const chapters = new Map();
    anchors.forEach((m, i) => {
      const start = m.index + m[0].length;
      const end = i + 1 < anchors.length ? anchors[i + 1].index : html.length;
      const text = cleanHtml(html.slice(start, end));
      const nr = Number(m[1]);
      if (!chapters.has(nr)) chapters.set(nr, []);
      if (text) chapters.get(nr).push(text);
    });
    return [...chapters.entries()].sort((x, y) => x[0] - y[0])
      .map(([chapter, verses]) => ({ chapter, title: '', verses }));
  }

  // everything else: walk the chapter headings; inside each one the verses are
  // either ordered lists (one <ol> per chapter, two for Daniel 13) or numbered <p>
  const units = [];
  for (let i = 0; i < headings.length; i += 1) {
    const slice = html.slice(headings[i].at, i + 1 < headings.length ? headings[i + 1].at : html.length);
    const lists = [...slice.matchAll(/<ol[^>]*>([\s\S]*?)<\/ol>/gi)];
    if (lists.length) {
      for (const list of lists) {
        const verses = [...list[1].matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)]
          .map((m) => cleanHtml(m[1]))
          .filter((v) => v.length > 3);
        if (verses.length) units.push({ chapter: chapterNumber(headings[i].title), title: headings[i].title, verses });
      }
      continue;
    }
    const verses = [...slice.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)]
      .map((m) => {
        const plain = m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        return { numbered: /^\d+\s*[-–.]/.test(plain), text: cleanHtml(m[1]) };
      })
      .filter((v) => v.numbered && v.text.length > 3)
      .map((v) => v.text);
    if (verses.length) units.push({ chapter: chapterNumber(headings[i].title), title: headings[i].title, verses });
  }
  return units;
}

const deuteroBooks = [];
const cacheDir = '/tmp/deut-cache';
fs.mkdirSync(cacheDir, { recursive: true });
const pages = new Map();

for (const page of DEUTERO_PAGES) {
  if (!pages.has(page.file)) {
    const file = path.join(cacheDir, page.file);
    if (!fs.existsSync(file) || fs.statSync(file).size < 10000) {
      if (offline) throw new Error(`offline: ${file} missing`);
      const res = await fetch(DEUTERO_BASE + page.file);
      if (!res.ok) throw new Error(`${page.file} → HTTP ${res.status}`);
      fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
    }
    pages.set(page.file, new TextDecoder('windows-1256').decode(fs.readFileSync(file)));
  }
  const sections = parseDeuteroPage(pages.get(page.file));
  const chosen = page.pick === undefined ? sections : [sections[page.pick]];
  if (!chosen.length || chosen.some((c) => !c || c.verses.length === 0)) {
    throw new Error(`deutero ${page.id}: no verses parsed`);
  }
  const chapters = chosen.map((c, i) => ({
    chapter: page.pick === undefined ? (c.chapter || i + 1) : 1,
    title: page.pick === undefined ? undefined : c.title,
    verses: c.verses,
  }));
  deuteroBooks.push({
    id: page.id,
    name: page.name,
    sub: page.sub,
    url: DEUTERO_BASE + page.file,
    chapters,
  });
}

write('deutero.json', {
  _meta: {
    source: 'الأسفار القانونية الثانية (Deuterocanonical books) — موقع الأنبا تكلا هيمانوت',
    url: DEUTERO_INDEX,
    books: deuteroBooks.length,
    note: 'نص الأسفار القانونية الثانية كما هو على صفحات الموقع، صفحة لكل سفر',
  },
  books: deuteroBooks,
});
console.log('deuterocanonical:', deuteroBooks.map((b) => `${b.name} (${b.chapters.reduce((n, c) => n + c.verses.length, 0)} آية)`).join(' · '));
