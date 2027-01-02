// ─────────────────────────────────────────────
//  𝐔𝐀𝟎𝟕 · lib/command-catalog.js
//  The bot's own command catalogue: every command it really answers to, with what it does
//  and how to call it. Built once from the menu registry (modules/help.js REGISTRY) and the
//  .details catalogue (modules/details.js), so a command name can only ever come from
//  something this bot actually has.
//
//  Every command carries keywords in Arabic and in English, so a plain English sentence
//  ("I want a command that sends me the profile picture of anyone") reaches the same command
//  as its Arabic twin. The .details descriptions alone are not enough for that: "profile
//  picture" is in the text of five different commands and they tie.
//
//  Two lookups sit on top of it:
//    find(query)    — a deterministic keyword pass over the catalogue; needs no AI at all
//    promptBlock()  — the whole catalogue, compact, for the AI pass in modules/x-aicommands.js
// ─────────────────────────────────────────────

// ── normalisation ─────────────────────────────────────────────
// Arabic is written several ways (أ/ا، ى/ي، ة/ه) and he types it fast, so everything is
// folded to one shape before comparing. Filler words are dropped: they carry no command.
const AR_STOP = `عايز عاوز عايزة عاوزة محتاج محتاجة ممكن أقدر اقدر ينفع ينفعلي في فى من على علي عن إلى الي اللي ده دي دا هو هي انا أنا انت أنت ازاي إزاي أزاي طريقة طريقه أمر امر اوامر أوامر كوماند command commands cmd بوت bot حد حاجة حاجه شئ شيء يعمل تعمل اعمل أعمل يعملي بيعمل بتعمل بي ب ل و يا مع او أو كل بعد قبل جديد جديدة إضافة اضافه ضيف يقدر تقدر عشان علشان عاوزين احتاج أكتب اكتب اكتبلي قولي قوللي هات هاتلي جيب جيبلي فيه فيها ايه إيه ازاى أي اي برضه كمان تاني كده فقط بس`;
const EN_STOP = `a an the and or of to for in on with that this it is are be do does did i me my you your we our can could would should want need please make made give get show tell something some any how what which who when where why work works command commands cmd bot use using add new like one`;
const STOP = new Set(`${AR_STOP} ${EN_STOP}`.split(/\s+/).filter(Boolean));
// keywords are written by hand, so only real glue is dropped from them (حد/نص/صوت stay)
const KEY_FILLER = new Set(`في فى من على علي عن الى إلى اللي التي هو هي او أو و مع ب ل ك`.split(/\s+/).filter(Boolean));

export function norm(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')          // Arabic diacritics + tatweel
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[ؤئ]/g, 'ء')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** the words that carry meaning in a request, stop words dropped */
export function words(text) {
  return norm(text).split(' ').filter((w) => w.length > 1 && !STOP.has(w));
}

/** a query word against one keyword: same word, or the same word with an inflection on it
 *  (صور/صورة، picture/pictures). Latin words only accept a real ending, so "what" never
 *  matches "whatsapp"; Arabic keeps the looser rule because its endings are open-ended. */
const EN_ENDING = /^(s|es|ed|d|ing|er|ers|ly|al|ic|ive|ion|ions|ness|ment|y|ies|st|nd|rd|th)$/;
const LATIN = /^[a-z0-9]+$/;
function hasWord(set, key) {
  if (set.has(key)) return true;
  const keyLatin = LATIN.test(key);
  for (const w of set) {
    if (w.length < 4 || key.length < 4) continue;
    if (keyLatin) {
      if (!LATIN.test(w)) continue;
      const [short, long] = w.length > key.length ? [key, w] : [w, key];
      if (long.startsWith(short) && EN_ENDING.test(long.slice(short.length))) return true;
      continue;
    }
    if (w.startsWith(key) || key.startsWith(w)) return true;
  }
  return false;
}

// Arabic glues its little words onto the next one: لملصق، بصورة، الجروب، للجروب.
// Each query word is tried with those prefixes off as well.
const PREFIXES = ['لل', 'ال', 'و', 'ف', 'ب', 'ل', 'ك'];
function expand(qt) {
  const out = new Set();
  for (const t of qt) {
    out.add(t);
    let s = t;
    for (let pass = 0; pass < 2; pass += 1) {
      for (const pre of PREFIXES) {
        if (!s.startsWith(pre) || s.length - pre.length < 2) continue;
        s = s.slice(pre.length);
        out.add(s);
        break;
      }
    }
  }
  return out;
}

// ── what each command is, in his Arabic, and the words that point at it ──
// [الوصف بالعربي, الكلمات اللي لو الوصف فيها يبقى هو ده الأمر]
// The Arabic line is what `.ai` answers with when the keyword pass wins, so it has to be
// true to the command and short. Keywords are matched loosely (see hit()).
const AR = {
  // ── core ──
  alive: ['بيقولك البوت شغال و لا لأ', 'البوت شغال|شغال ولا لا|هل البوت شغال'],
  ping: ['بيقيس سرعة استجابة البوت', 'بينج|سرعة البوت|سرعة الاستجابه|البوت بطيء'],
  uptime: ['بيقوله البوت فاتح من امتى', 'مدة التشغيل|فاتح من امتى|شغال من امتى|من غير ما يقفل'],
  restart: ['بيعيد تشغيل البوت', 'اعادة تشغيل|ريستارت|رستارت|اقفل و شغل|ارجع شغل البوت'],
  update: ['بينزّل تحديثات الكود من الريبو', 'تحديث البوت|ابديت|تحديث الكود|نزل التحديث'],
  autorestart: ['بيرجّع البوت لوحده بعد الريستارت', 'رجوع تلقائي|يرجع لوحده|ريستارت تلقائي'],
  shutdown: ['بيقفل البوت خالص', 'اقفل البوت|اوقف البوت|اطفي البوت'],
  help: ['بيجيب قايمة كل الأوامر', 'قايمة الاوامر|قائمة الاوامر|كل الاوامر|القائمه|مينيو|منيو|help'],
  usermanual: ['بيبعت دليل المستخدم PDF', 'دليل المستخدم|كتالوج الاوامر|ملف الدليل'],
  details: ['بيشرح أي أمر و طريقة استخدامه', 'شرح امر|تفاصيل امر|ازاي استخدم|طريقة الاستخدام|اشرحلي امر'],
  settings: ['بيوريك إعدادات البوت كلها', 'اعدادات البوت|الاعدادات|ضبط البوت'],
  prefix: ['بيغيّر علامة الأوامر', 'علامة الامر|البريفكس|اغير النقطه|رمز الامر'],
  mode: ['بيخلي البوت عام أو للمالك بس', 'وضع البوت|بابليك|البوت خاص|عام للكل'],
  imenu: ['بيغيّر شكل قايمة الأوامر', 'شكل المينيو|صورة المينيو|شكل القائمه'],
  owner: ['بيجيب كارت صاحب البوت', 'رقم المالك|صاحب البوت|كارت المالك'],
  script: ['بيجيب بيانات السورس و الريبو', 'السورس|الريبو|كود البوت|سورس البوت'],
  cpu: ['بيوريك المعالج', 'المعالج|cpu'],
  gpu: ['بيوريك كارت الشاشة', 'كارت الشاشة|gpu'],
  ram: ['بيوريك الرامات المستخدمة', 'الرام|الذاكرة|ram'],
  rom: ['بيوريك المساحة و التخزين', 'المساحه|التخزين|الستوريج|rom'],
  cpulimit: ['بيحدد أقصى استخدام للمعالج', 'حد المعالج|استخدام المعالج|تحديد cpu'],
  ramlimit: ['بيحدد أقصى استخدام للرام', 'حد الرام|حد الذاكرة'],
  replymode: ['بيغيّر شكل الردود (نص/تصويت/قائمة)', 'شكل الرد|طريقة الرد|الردود بالتصويت'],
  commandcount: ['بيقول عدد الأوامر اللي في البوت', 'عدد الاوامر|كام امر'],

  // ── profile pictures & photos ──
  getpp: ['بيجيب صورة بروفايل أي حد', 'صورة حد|صورة شخص|صورة شخصيه|صورة الحساب|صورة الواتس|بروفايل|بروفايله'],
  dp: ['بيغيّر صورة البروفايل من صورة بتبعتها', 'اغير صورة البروفايل|تغيير صورة البروفايل|احط صورة بروفايل|صورة بروفايلي'],
  setpp: ['بيغيّر صورة بروفايل البوت', 'صورة بروفايل البوت|صورة البوت'],
  setgpp: ['بيغيّر صورة الجروب', 'صورة الجروب|بروفايل الجروب'],
  couplepp: ['بيجيب صور بروفايل ليها علاقة ببعض', 'صور كابل|بروفايل كابل|صور بروفايل ليكوبل'],
  photo: ['بيولّد صورة بالذكاء الاصطناعي من وصف', 'توليد صورة|صورة بالذكاء|اعمل صورة|ارسم|رسم بالذكاء|صورة من كلام'],
  img: ['بيدور على صور و يبعتها', 'بحث صور|صور عن|هات صور|دور على صور'],
  remini: ['بيحسّن الصورة و يوضحها', 'تحسين صورة|توضيح صورة|تكبير صورة'],
  blur: ['بيعمل بلور للصورة', 'بلور|تغبيش الصورة'],
  greyscale: ['بيحوّل الصورة أبيض و أسود', 'ابيض و اسود|بلاك اند وايت'],
  pixelate: ['بيعمل الصورة بكسل', 'بكسل|بيكسل'],

  // ── stickers & media edits ──
  sticker: ['بيحوّل صورة أو فيديو لملصق', 'ملصق|ستيكر|استيكر|ملصقات|اعمل ملصق|ملصق من صورة|ملصق من فيديو'],
  toimg: ['بيحوّل الملصق لصورة أو فيديو', 'ملصق لصورة|ستيكر لصورة|تحويل الملصق|الملصق صورة'],
  stickercrop: ['بيعمل ملصق مربع من صورة أو فيديو', 'ملصق مربع|ستيكر مربع'],
  circle: ['بيعمل ملصق دايرة', 'ملصق دايرة|ستيكر دايره'],
  take: ['بيغيّر اسم باك الملصقات', 'اسم الملصقات|اسم الباك|حقوق الملصق'],
  attp: ['بيعمل ملصق نص متحرك', 'ملصق نص|ستيكر كلام'],
  textmaker: ['بيعمل نص بشكل فني', 'نص مزخرف|تأثير نص|كلام بشكل فني|لوجو نص'],
  fancy: ['بيزيّن النص بخطوط', 'خطوط|زخرفة النص|شكل الكلام'],
  meme: ['بيعمل ميم من صورة', 'ميم|meme'],
  wp: ['بيحط خلفية للشات', 'خلفية الشات|والبر|خلفيه'],

  // ── downloaders ──
  dl: ['بينزّل ميديا من لينك', 'تحميل من لينك|نزل من لينك|تنزيل لينك|حمل لينك'],
  mp3: ['بينزّل الصوت من لينك MP3', 'تحميل mp3|نزل mp3|صوت mp3|ملف صوتي'],
  play: ['بيجيب أغنية من يوتيوب كـ MP3', 'نزل اغنية|شغل اغنية|اغنية من يوتيوب|اغنيه'],
  song: ['بيدور على أغنية و يبعتها بكوفر', 'اغنية بكوفر|بحث اغنية|سبوتيفاي'],
  spotify: ['بيجيب أغنية من سبوتيفاي', 'سبوتيفاي|spotify'],
  alexa: ['بيشغّل أغنية من يوتيوب', 'شغل اغنية من يوتيوب'],
  ytv: ['بينزّل فيديو يوتيوب', 'تحميل فيديو|نزل فيديو|فيديو يوتيوب|فيديو من يوتيوب'],
  ytdl: ['بينزّل فيديو يوتيوب بـ yt-dlp', 'تحميل يوتيوب|نزل يوتيوب|يوتيوب dl'],
  youtube: ['بينزّل فيديو أو صوت من يوتيوب', 'يوتيوب|تحميل من يوتيوب|رابط يوتيوب'],
  ig: ['بينزّل من انستجرام أو يجيب بروفايل', 'انستجرام|انستا|انستقرام|instagram'],
  tiktok: ['بينزّل تيك توك أو يجيب بروفايل', 'تيك توك|تيكتوك|tiktok'],
  fb: ['بينزّل فيديو من فيسبوك', 'فيسبوك|فيس بوك|facebook'],
  twitter: ['بينزّل فيديو من تويتر', 'تويتر|twitter|x'],
  pinterest: ['بينزّل صور و فيديوهات من بنترست', 'بنترست|بينترست|pinterest'],
  threads: ['بينزّل من ثريدز', 'ثريدز|threads'],
  reddit: ['بينزّل من ريديت', 'ريديت|reddit'],
  pdl: ['بينزّل بوست فيه كذا صورة أو فيديو', 'بوست انستجرام|بوست كذا صورة|كاروسيل|بوست فيه صور'],
  pdlzip: ['بينزّل البوست كله في ملف ZIP', 'بوست مضغوط|بوست zip'],
  gd: ['بينزّل من جوجل درايف', 'جوجل درايف|درايف|drive'],
  gitdl: ['بينزّل ريبو جيت هاب كـ ZIP', 'ريبو جيت هاب|github zip|تنزيل ريبو'],
  mfdl: ['بينزّل ملف من ميديا فاير', 'ميديا فاير|mediafire'],
  tdl: ['بينزّل من تليجرام', 'تليجرام|telegram'],
  upload: ['بيرفع ملف و يديك لينك', 'رفع ملف|لينك للملف|ارفع الملف'],
  url: ['بيرفع ميديا و يديك لينك مباشر', 'لينك مباشر|لينك للصورة|رابط مباشر'],
  gdshare: ['بينزّل من جوجل درايف', 'درايف لينك'],

  // ── AI ──
  jin: ['بيسأل ذكاء اصطناعي و يرد عليك', 'ذكاء اصطناعي|اسأل ai|اسأل الذكاء|شات جيبيتي|جبت'],
  gemini: ['بيسأل جيميني و يرد عليك', 'جيميني|gemini'],
  bot: ['شات بوت بيرد على الأسئلة و يعرف الأوامر', 'شات بوت|اسأل البوت|بوت يرد على الناس'],
  assistant: ['مساعد بيرد على الناس في الخاص', 'مساعد شخصي|مساعد بيرد|رد تلقائي في الخاص'],
  ai: ['بيدوّر على أمر موجود في البوت بالوصف', 'هل في أمر|أمر موجود|امر موجود|دور على أمر'],
  scholar: ['بيشرح موضوع زي أستاذ جامعي', 'اشرحلي موضوع|شرح مفصل|يفسرلي'],
  ppt: ['بيعمل عرض بوربوينت', 'بوربوينت|عرض تقديمي|ppt|سلايدات'],

  // ── text, speech, documents ──
  tts: ['بيحوّل نص لرسالة صوتية', 'نص لصوت|رسالة صوتية|تحويل نص لصوت|كلام بصوت'],
  vn: ['بيحوّل أي صوت لرسالة صوتية واتساب', 'رسالة صوتية من ملف|تحويل لرسالة صوتية|فويس|بعت فويس'],
  trb: ['بيكتب الكلام اللي في الصوت', 'تفريغ صوتي|الصوت لنص|تحويل الصوت لنص|كلام في الصوت|صوت مكتوب|يكتب الكلام|transcribe'],
  subtitle: ['بيحط ترجمة على الفيديو', 'ترجمة فيديو|سبتايتل|subtitles|ترجم الفيديو'],
  ocr: ['بيقرا النص اللي في صورة', 'نص من صورة|استخراج نص|استخراج الكلام|يقرا|قراءة|نص|ocr'],
  pdf: ['بيعمل ملف PDF من نص أو صور', 'ملف pdf|تحويل pdf|اعمل pdf'],
  qr: ['بيعمل أو بيقرا كود QR', 'qr|كود qr|باركود qr'],
  barcode: ['بيعمل باركود', 'باركود|barcode'],
  vcard: ['بيعمل كارت تواصل', 'كارت تواصل|vcard'],
  book: ['بيدوّر و ينزّل كتب', 'كتاب|كتب|تحميل كتاب|روايه'],
  translate: ['بيترجم نص', 'ترجمة|ترجم|يترجم|ترجمة نص|translate'],
  define: ['بيجيب معنى كلمة', 'معنى كلمة|تعريف كلمة|قاموس'],
  wiki: ['بيجيب ملخص من ويكيبيديا', 'ويكيبيديا|ملخص موضوع|wikipedia'],
  news: ['بيجيب أخبار', 'اخبار|أخبار|news'],
  hackernews: ['أخبار تقنية من HackerNews', 'اخبار تقنية|hackernews'],
  songinfo: ['بيجيب بيانات أغنية', 'بيانات اغنية|معلومات اغنية'],
  lyrics: ['بيجيب كلمات أغنية', 'كلمات اغنية|ليركس|lyrics'],
  movie: ['بيدوّر و ينزّل أفلام', 'فيلم|افلام|movie'],
  series: ['بيدوّر و ينزّل مسلسلات', 'مسلسل|مسلسلات|series'],
  movieinfo: ['بيجيب معلومات فيلم', 'معلومات فيلم|قصة فيلم'],
  anime: ['بيجيب معلومات أنمي', 'انمي|anime'],
  pokedex: ['بيجيب معلومات بوكيمون', 'بوكيمون|pokemon'],
  character: ['بيجيب معلومات شخصية أنمي', 'شخصية انمي'],

  // ── tools & web ──
  weather: ['بيجيب حالة الجو', 'حالة الجو|الجو|الطقس|درجة الحرارة|weather'],
  currency: ['بيحوّل عملات', 'تحويل عملة|دولار|يورو|عملات'],
  crypto: ['بيجيب سعر عملة رقمية', 'سعر بيتكوين|بيتكوين|عملة رقمية|كريبتو|سعر عملة|crypto'],
  calc: ['حاسبة بتحسب أي عملية', 'حاسبة|احسب|يحسب|احسبلي|عملية حسابية|حساب'],
  color: ['بيحوّل أكواد الألوان', 'لون|كود لون|hex'],
  base64: ['بيشفّر أو بيفك تشفير Base64', 'base64|تشفير نص'],
  hash: ['بيطلع هاش للنص', 'هاش|hash|md5'],
  morse: ['بيحوّل نص لمورس و العكس', 'مورس|morse'],
  password: ['بيولّد باسورد قوي', 'باسورد|كلمة سر|password'],
  uuid: ['بيولّد UUID', 'uuid'],
  age: ['بيحسب العمر', 'العمر|عمري|سن'],
  bmi: ['بيحسب كتلة الجسم', 'كتلة الجسم|bmi'],
  time: ['بيجيب الوقت في أي مدينة', 'الوقت في|توقيت مدينه|time'],
  budget: ['دفتر مصاريف و دخل', 'مصاريف|ميزانية|budget'],
  task: ['لستة مهام', 'لستة مهام|تاسكات|to do'],
  poll: ['بيعمل تصويت', 'تصويت|poll|استفتاء'],
  vote: ['تصويت سريع نعم/لا', 'فوت|vote'],
  schedule: ['بيجدول رسالة تتبعت بعدين', 'جدولة رسالة|رسالة بعدين|ميعاد رسالة|رسالة بعد|بعد ساعة|ابعت رسالة بعدين|schedule'],
  nschedule: ['بيجدول رسالة تتبعت بعدين', 'جدولة رسالة|رسالة بعدين'],
  afk: ['بيقول للناس انك مش موجود', 'مش موجود|afk|بعيد'],
  whois: ['بيجيب بيانات دومين أو IP', 'whois|بيانات دومين'],
  github: ['بيجيب كارت مستخدم أو ريبو جيت هاب', 'كارت جيت هاب|github user'],
  npm: ['بيجيب بيانات باكدج من npm', 'npm|باكدج'],
  speedtest: ['بيقيس سرعة النت', 'سرعة النت|سبيد تست|speedtest'],
  tempmail: ['بيعمل إيميل مؤقت و يقرا الوارد', 'ايميل مؤقت|بريد مؤقت|tempmail'],
  shorten: ['بيقصر اللينك', 'تقصير لينك|shorten|لينك قصير'],
  unroll: ['بيوريك اللينك بينتهي فين', 'فك اللينك|اللينك بيروح فين|unroll'],
  web2img: ['بياخد سكرين شوت من صفحة', 'سكرين شوت لموقع|صورة من موقع|screenshot'],
  whatanime: ['بيتعرف على أنمي من صورة', 'انمي من صورة|whatanime'],
  stalk: ['بيتابع حالة شخص أونلاين', 'متابعة اونلاين|يراقب حد|اخر ظهور'],
  statusalert: ['بينبهك لما حد ينزل حالة', 'تنبيه حالة|حالة حد|ستوري حد'],
  watch: ['بينبهك لما حد يغيّر بروفايله', 'مراقبة بروفايل|يغير بروفايل|يراقب|مراقبة|يغير صورة'],
  chatstats: ['إحصائيات الشات', 'احصائيات الشات|عدد الرسايل'],
  activity: ['إحصائيات النشاط', 'نشاط الشات|تفاعل الاعضاء'],
  presence: ['إعدادات الظهور و الأونلاين', 'اونلاين دايما|الظهور|presence'],
  privacy: ['إعدادات الخصوصية', 'الخصوصية|privacy'],
  rejectcalls: ['بيرفض المكالمات', 'رفض المكالمات|مكالمات'],
  pmblocker: ['بيمنع الناس الغريبة من الخاص', 'منع الخاص|الغرباء|pm'],
  disappearing: ['رسايل بتتمسح لوحدها بعد وقت', 'رسايل مؤقتة|رسايل تختفي|disappearing'],
  getjid: ['بيجيب الـ JID بتاع الشات أو الشخص', 'jid|ايدي الشات|lid'],
  getpn: ['بيجيب الرقم الحقيقي من الـ LID', 'الرقم الحقيقي|الرقم من lid|رقم شخص|جيب رقم'],
  ison: ['بيشوف الرقم على واتساب ولا لأ', 'الرقم على واتساب|رقم فيه واتساب'],
  forward: ['بيحوّل رسالة لرقم أو شات تاني', 'تحويل رسالة|فوروارد|ابعت لحد تاني'],
  save: ['بيحفظ الرسالة في شاتك', 'احفظ الرسالة|يحفظ الرسالة|خزن الرسالة|حفظ الرسالة'],
  del: ['بيمسح رسالة', 'امسح رسالة|يمسح رسالة|مسح رسالة|حذف رسالة|يمسح رسايل|مسح الرسايل|امسح|احذف'],

  // ── groups ──
  kick: ['بيشيل عضو من الجروب', 'يشيل عضو|اشيل عضو|شيل عضو|اطرد|طرد عضو|كيك'],
  add: ['بيضيف عضو للجروب', 'ضيف عضو|اضيف عضو|زوّد عضو|اضف عضو'],
  promote: ['بيخلي عضو أدمن', 'ادمن|ترقية عضو|بروموت'],
  demote: ['بيشيل الأدمن من عضو', 'شيل ادمن|تنزيل ادمن|ديموت'],
  tagall: ['بيعمل منشن للكل', 'منشن للكل|تاج الكل|منشن الجميع|تاج|لكل الناس|كل الاعضاء|للجميع'],
  hidetag: ['منشن للكل من غير ما يبان', 'منشن مخفي|منشن من غير ما يبان'],
  welcome: ['رسالة ترحيب للأعضاء الجداد', 'ترحيب|رسالة ترحيب|اهلا بالعضو'],
  goodbye: ['رسالة وداع للأعضاء اللي بيمشوا', 'وداع|رسالة وداع'],
  open: ['بيفتح الجروب للكل', 'فتح الجروب|يفتح الجروب'],
  close: ['بيقفل الجروب على الأدمنز', 'قفل الجروب|يقفل الجروب'],
  protection: ['حماية الجروب من اللينكات و السبام', 'منع لينكات|حماية الجروب|انتيلينك|سبام'],
  antiword: ['بيمنع كلمات معينة في الجروب', 'منع كلمات|كلمات ممنوعة'],
  antitag: ['بيمنع المنشن الجماعي', 'منع منشن جماعي|منشن كتير'],
  antiforward: ['بيمنع الرسايل المحوّلة', 'منع الفوروارد|الرسايل المحوله'],
  antifake: ['بيشيل الأرقام اللي من دول معينة', 'ارقام مزيفة|دول ممنوعة'],
  muteuser: ['بيعمل كتم لعضو', 'كتم عضو|ميوت عضو|اسكات عضو'],
  unmuteuser: ['بيلغي الكتم عن عضو', 'الغاء كتم|فك الميوت'],
  mutelist: ['بيجيب قايمة المكتومين', 'قايمة المكتومين|المكتومين'],
  mutesticker: ['بيمنع ملصق معين', 'منع ملصق|ملصق ممنوع'],
  areact: ['بيرد على الرسايل بإيموجي عشوائي', 'رد تلقائي باموجي|تفاعل تلقائي'],
  filter: ['رد تلقائي على كلمة معينة في الجروب', 'رد تلقائي على كلمة|فلتر جروب'],
  gfilter: ['رد تلقائي على كلمة في كل الشاتات', 'فلتر عام|رد تلقائي في كل الشات'],
  setgname: ['بيغيّر اسم الجروب', 'اسم الجروب|تغيير اسم الجروب'],
  setgdesc: ['بيغيّر وصف الجروب', 'وصف الجروب|تغيير وصف الجروب'],
  admins: ['بيجيب قايمة الأدمنز', 'الادمنز|قايمة الادمن|مين ادمن'],
  link: ['بيجيب لينك دعوة الجروب', 'لينك الجروب|دعوة جروب|لينك دعوه'],
  ginfo: ['بيجيب معلومات جروب من اللينك', 'معلومات جروب|جروب من لينك'],
  leave: ['البوت يخرج من الجروب', 'خروج من الجروب|البوت يسيب الجروب'],
  join: ['البوت يدخل جروب بلينك', 'دخول جروب|البوت يدخل جروب'],
  inactive: ['بيجيب الأعضاء اللي مش بيتكلموا', 'اعضاء مش بيتكلموا|اعضاء ساكتين'],
  left: ['بيجيب اللي خرجوا من الجروب', 'اللي خرجوا|اللي مشيوا'],
  msgs: ['بيعد رسايل الأعضاء', 'عدد رسايل الاعضاء|اكتر واحد بيتكلم'],
  common: ['الأعضاء المشتركين مع جروب تاني', 'اعضاء مشتركين|جروبات مشتركه'],
  kickall: ['بيشيل كل الأعضاء غير الأدمنز', 'شيل الكل|كيك الكل'],
  approveall: ['بيقبل كل طلبات الانضمام', 'قبول طلبات الانضمام|قبول الكل'],
  pdd: ['بينبهك لما حد يبقى أدمن أو يتشال', 'تنبيه ادمن|تغيير ادمن'],
  noaction: ['بيحمي أعضاء و يرجّعهم لو اتشالوا', 'حماية عضو|يرجع العضو'],

  // ── owner / sessions ──
  addowner: ['بيضيف مالك جديد للبوت', 'اضيف مالك|مالك جديد'],
  delowner: ['بيشيل مالك من البوت', 'شيل مالك'],
  ownerlist: ['بيجيب قايمة المالكين', 'قايمة المالكين|المالكين'],
  getpair: ['بيجيب كود ربط جهاز', 'كود ربط|pair code|ربط جهاز'],
  addsession: ['بيضيف رقم تاني للبوت', 'رقم تاني للبوت|سشن جديد|ضيف رقم'],
  delsession: ['بيشيل رقم من البوت', 'حذف سشن|شيل رقم'],
  setvar: ['بيحفظ متغيّر إعدادات', 'حفظ متغير|اعداد متغير|setvar'],
  getvar: ['بيجيب متغيّرات الإعدادات', 'المتغيرات|getvar'],
  install: ['بيثبّت ميزة اختيارية', 'تثبيت ميزه|install'],
  rename: ['بيغيّر اسم أمر', 'اغير اسم امر|تسمية امر|اسم جديد لامر'],
  setcmd: ['بيعمل اختصار لأمر', 'اختصار امر|alias'],
  cmds: ['بيجيب اختصاراتك', 'اختصاراتي|الالياس'],
  cleartmp: ['بيمسح الملفات المؤقتة', 'مسح الملفات المؤقتة|تنظيف'],
  fixkeys: ['بيصلح مشاكل الرسايل المشفرة', 'اصلاح الرسايل|رسالة مش بتفتح|waiting for this message'],
  block: ['بيحظر رقم', 'حظر رقم|بلوك'],
  unblock: ['بيلغي الحظر', 'فك الحظر|الغاء بلوك'],
  blocklist: ['بيجيب قايمة المحظورين', 'المحظورين|قايمة الحظر'],
  ban: ['بيمنع شخص من استخدام الأوامر', 'حظر من الاوامر|منع من الاوامر'],
  unban: ['بيرجّع شخص للأوامر', 'فك حظر الاوامر'],
  banlist: ['قايمة الممنوعين من الأوامر', 'الممنوعين من الاوامر'],
  mute: ['بيكتم إشعارات الشات', 'كتم الشات|اسكات الشات'],
  unmute: ['بيلغي كتم الشات', 'فك كتم الشات'],
  archive: ['بيأرشف الشات', 'ارشيف الشات|ارشفه'],
  clearchat: ['بيمسح الشات', 'مسح الشات|فضي الشات'],
  pinchat: ['بيثبّت الشات فوق', 'تثبيت الشات|بين الشات'],
  setabout: ['بيغيّر حالة البوت', 'حالة البوت|حالة الواتساب'],
  setstatus: ['بينزّل حالة واتساب', 'انزل حالة|ستاتس|status'],
  getstatus: ['بيجيب حالة شخص', 'حالة شخص|ستوري حد'],

  // ── sound & video effects ──
  trim: ['بيقص فيديو أو صوت', 'قص فيديو|قص صوت|تقصيص'],
  tomp3: ['بيحوّل فيديو لـ MP3', 'تحويل mp3|فيديو لصوت'],
  compress: ['بيصغّر حجم الفيديو أو الصورة', 'ضغط فيديو|تصغير حجم|حجم كبير'],
  speed: ['بيغيّر سرعة الميديا', 'سرعة الفيديو|تسريع|ابطاء'],
  pitch: ['بيغيّر طبقة الصوت', 'طبقة الصوت|pitch'],
  reverse: ['بيشغّل الصوت بالمقلوب', 'بالمقلوب|عكس الصوت'],
  avm: ['بيعمل فيديو من الموجة الصوتية', 'موجة صوتية|waveform'],
  echo: ['بيحط صدى في الصوت', 'صدى|echo'],
  reverb: ['بيحط ريفيرب', 'ريفيرب|reverb'],
  bassboost: ['بيقوّي البيز', 'بيز|bass'],
  treble: ['بيقوّي الأصوات العالية', 'تربل|اصوات عاليه'],
  nightcore: ['بيخلي الأغنية أسرع و أعلى', 'نايت كور|nightcore'],
  chipmunk: ['بيخلي الصوت سنجابي', 'صوت سنجاب|chipmunk'],
  robot: ['بيخلي الصوت روبوت', 'صوت روبوت|robot'],
  vocal: ['بيطلع الصوت من الموسيقى', 'فوكال|كاريوكي'],
  '8d': ['بيخلي الصوت 8D', '8d|صوت محيطي'],
  fx: ['بيجيب قايمة تأثيرات الصوت', 'تأثيرات الصوت|افكتات'],

  // ── games, fun, love ──
  joke: ['بيقول نكتة', 'نكتة|ضحك|joke'],
  fact: ['بيقول معلومة غريبة', 'معلومة|fact'],
  advice: ['بيقول نصيحة', 'نصيحة|advice'],
  quote: ['بيقول اقتباس', 'اقتباس|quote'],
  trivia: ['سؤال معلومات عامة', 'معلومات عامة|ترافيا|trivia'],
  dice: ['بيرمي زهر', 'زهر|dice'],
  coin: ['بيرمي عملة', 'عملة|coin'],
  '8ball': ['بيرد على سؤال حظ', 'كرة الحظ|8ball'],
  ship: ['بيحسب التوافق بين اتنين', 'توافق|نسبة الحب|ship'],
  rate: ['بيقيّم حد', 'تقييم|rate'],
  truth: ['سؤال truths', 'تروث|truth'],
  dare: ['تحدي دير', 'دير|dare'],
  rps: ['حجر ورقة مقص', 'حجر ورقة مقص|rps'],
  guess: ['لعبة تخمين رقم', 'خمن رقم|تخمين'],
  hangman: ['لعبة المشنقة', 'المشنقه|hangman'],
  tictactoe: ['لعبة إكس أو', 'اكس او|tictactoe'],
  hug: ['جيف حضن', 'حضن|hug'],
  kiss: ['جيف بوسة', 'بوسة|kiss'],
  pat: ['جيف بتّة على الكتف', 'بتة|pat'],
  flirt: ['كلام حب', 'كلام حب|فيرت|flirt'],
  compliment: ['كلام حلو', 'كلام حلو|مدح'],
  insult: ['شتيمة خفيفة', 'شتيمة|roast'],
  marry: ['طلب جواز', 'جواز|اتجوز|marry'],
  date: ['طلب خروج مع حد', 'خروج مع حد|date'],
  love: ['حالة العلاقة و النقط', 'علاقتي|حبيبي|love'],
  breakup: ['بيخلص العلاقة', 'انفصال|breakup'],
  marrytop: ['ترتيب أعلى الناس في الحب', 'ترتيب الحب|top love'],
  marrydaily: ['كابل اليوم', 'كابل اليوم|couple of the day'],
  adopt: ['تبني شخص', 'تبني|adopt'],
  lover: ['إضافة حبيب', 'حبيب|lover'],

  // ── christian ──
  verse: ['آية من الإنجيل', 'اية انجيل|اية من الانجيل|اية|ايه|verse'],
  psalm: ['مزمور', 'مزمور|psalm'],
  psalms: ['سفر المزامير كامل', 'المزامير كلها|كتاب المزامير'],
  saint: ['قديس اليوم من السنكسار', 'قديس اليوم|السنكسار|قديس'],
  prayer: ['صلاة اليوم من الأجبية', 'صلاة اليوم|الاجبيه|صلاة'],
  feasts: ['أعياد السنة القبطية', 'الاعياد|أعياد|اعياد'],
  feast: ['عيد قبطي معين', 'عيد|عيد قبطي'],
  coptic: ['التاريخ القبطي النهاردة', 'التاريخ القبطي|تاريخ قبطي'],
  bible: ['أي سفر من الكتاب المقدس', 'سفر|كتاب مقدس|انجيل كامل|bible'],
  gospel: ['الأناجيل الأربعة', 'الاناجيل|انجيل|gospel'],
  deutero: ['الأسفار القانونية الثانية', 'الاسفار القانونيه|قانونية|deutero'],

  // ── islamic ──
  quran: ['آية أو سورة من القرآن', 'قرآن|قران|سورة|اية قران|quran'],
  mushaf: ['المصحف كامل', 'المصحف كامل|مصحف'],
  sora: ['سورة PDF', 'سورة pdf|تحميل سورة'],
  para: ['جزء من القرآن PDF', 'جزء قران|para'],
  muslim: ['حديث من صحيح مسلم', 'صحيح مسلم|حديث مسلم'],
  bukhari: ['حديث من صحيح البخاري', 'البخاري|حديث بخاري'],
  prayertimes: ['مواعيد الصلاة', 'مواعيد الصلاة|وقت الصلاة|صلاه'],
  religion: ['بيحدد وضع الأوامر الدينية', 'وضع ديني|دين البوت'],
  quransearch: ['بحث في القرآن بالـ AI', 'بحث قران|اسأل عن ايه قرانيه'],
  islamsearch: ['بحث إسلامي في القرآن و الحديث', 'بحث اسلامي'],

  // ── telegram & extras ──
  tg: ['بينقل باك ملصقات من تليجرام', 'ملصقات تليجرام|باك تليجرام'],
  anim: ['أنيميشن في الشات', 'انيميشن|حركات'],
  unit: ['بيحوّل وحدات', 'تحويل وحدات|وحده قياس'],
  channelinfo: ['بيجيب معلومات قناة واتساب', 'معلومات قناة|channel'],
};

// ── the same commands, in English ──
// verb: 'keyword phrase|keyword phrase'. He writes to .ai in English too ("I want a command
// that sends me the profile picture of anyone"), and the .details descriptions alone are not
// enough: "profile picture" appears in the text of five different commands, so the description
// words tie instead of pointing at .getpp. These are hand-written phrases per command, the
// English twin of AR above. Glue (a/an/the/of/to/in/my…) is dropped from a phrase before it is
// compared, so a phrase only needs the words that carry the meaning.
const EN = {
  // ── core ──
  alive: 'bot alive|is the bot working|bot running|are you there|bot up',
  ping: 'ping|latency|response time|how fast is the bot|bot slow|bot lagging',
  uptime: 'uptime|running since|bot started when|how long the bot has been running|bot online for',
  restart: 'restart the bot|restart bot|reboot the bot|restart the session',
  update: 'update the bot|update bot|pull the update|update the code|new version of the bot',
  autorestart: 'auto restart|restart automatically|come back by itself after restart|bot returns by itself',
  shutdown: 'shut down the bot|stop the bot|turn off the bot|kill the bot',
  help: 'help|command list|all commands|menu|list commands|show the commands|what can the bot do',
  usermanual: 'user manual|manual pdf|pdf guide|bot manual|user guide',
  details: 'explain a command|what does a command do|how to use a command|command details|command usage|usage of a command',
  settings: 'bot settings|show the settings|configuration|bot config|the bot configuration',
  prefix: 'change the prefix|command prefix|change the dot|prefix character|different prefix',
  mode: 'public mode|private mode|make the bot public|make the bot private|owner only mode',
  imenu: 'menu image|menu style|menu picture|image menu|menu design',
  owner: 'bot owner|owner card|who owns the bot|owner number|owner contact',
  script: 'source code|the repo|bot source|github repository|source of the bot',
  cpu: 'cpu|processor|cpu usage|processor usage',
  gpu: 'gpu|graphics card|video card',
  ram: 'ram|memory usage|how much memory|memory used',
  rom: 'storage|disk space|free space|how much storage|hard drive space',
  cpulimit: 'cpu limit|limit the cpu|max cpu usage|cap the cpu',
  ramlimit: 'ram limit|limit the memory|max ram|cap the memory',
  replymode: 'reply style|reply mode|how the replies look|replies as a poll|replies as buttons',
  commandcount: 'how many commands|number of commands|command count|count of commands',

  // ── profile pictures & photos ──
  getpp: 'profile picture|profile pic|pfp|avatar|profile photo|profile image|picture of someone|someone profile picture|profile picture of anyone|get the profile picture of anyone|get someone profile picture',
  dp: 'change profile picture|set profile picture|update profile picture|put profile picture|put image as profile picture|use image as profile picture|make this my profile picture|new profile picture from image',
  setpp: 'change the bot profile picture|bot profile picture|set the bot picture|bot avatar',
  setgpp: 'group profile picture|change the group picture|group icon|group photo|set the group image',
  couplepp: 'couple pictures|couple profile pictures|matching profile pictures|couple avatar|love profile pictures',
  photo: 'generate an image|create a picture|make an image from a description|draw a picture|ai image|generate a picture from text|text to image',
  img: 'search for images|find pictures|image search|get pictures of something|picture search',
  remini: 'enhance a photo|improve a photo|make a photo clearer|sharpen a picture|upscale an image|restore a photo',
  blur: 'blur an image|blur a picture|make the picture blurry',
  greyscale: 'black and white photo|greyscale image|grayscale picture|make it black and white',
  pixelate: 'pixelate an image|make the picture pixelated',

  // ── stickers & media edits ──
  sticker: 'sticker|make a sticker|sticker from image|image to sticker|turn a picture into a sticker|sticker from video|create a sticker',
  toimg: 'sticker to image|convert a sticker to a picture|sticker to video|sticker to photo',
  stickercrop: 'square sticker|crop a sticker|square crop sticker',
  circle: 'circle sticker|round sticker|circular sticker',
  take: 'sticker pack name|rename a sticker pack|sticker credits|pack author name',
  attp: 'animated text sticker|text sticker|sticker with words|glowing text sticker',
  textmaker: 'text effect|fancy text image|text to image style|make text art|stylised text picture',
  fancy: 'fancy text|stylish letters|fancy fonts|decorate text',
  meme: 'meme|make a meme|meme from an image|meme generator',
  wp: 'chat wallpaper|set a wallpaper|background for the chat|whatsapp background',

  // ── downloaders ──
  dl: 'download a link|download media from a link|save a video from a link|download from url|download link|download url|media link',
  mp3: 'download mp3|mp3 from a link|download audio|audio from a link',
  play: 'play a song|get a song|song from youtube|download a song',
  song: 'search for a song|find a song|song with cover|song search',
  spotify: 'spotify|song from spotify|download from spotify',
  alexa: 'play a song from youtube|play music',
  ytv: 'download a youtube video|youtube video|save a video from youtube|video from youtube',
  ytdl: 'youtube download|download youtube|youtube dl|download a youtube link',
  youtube: 'youtube|download from youtube|youtube link|youtube audio or video',
  ig: 'instagram|download from instagram|instagram profile|insta|reels',
  tiktok: 'tiktok|download tiktok|tiktok profile|tik tok',
  fb: 'facebook|download a facebook video|fb video|facebook reels',
  twitter: 'twitter|download a twitter video|x video|tweet video',
  pinterest: 'pinterest|pinterest images|download from pinterest',
  threads: 'threads|download from threads|threads video',
  reddit: 'reddit|download from reddit|reddit video',
  pdl: 'instagram post|post with several photos|carousel post|post with many pictures|multiple images from a post',
  pdlzip: 'zipped post|post as zip|download the whole post|post archive',
  gd: 'google drive|drive link|download from drive|google drive file',
  gitdl: 'github repo|download a github repository|repo as zip|clone a repository',
  mfdl: 'mediafire|mediafire file|download from mediafire',
  tdl: 'telegram|download from telegram|telegram file',
  upload: 'upload a file|upload and get a link|file upload|share a file with a link',
  url: 'direct link|upload media and get a link|link to an image|host a file',
  gdshare: 'drive share link|google drive share',

  // ── AI ──
  jin: 'ask ai|ask an ai|chat with ai|ask chatgpt|ai answer',
  gemini: 'gemini|ask gemini',
  bot: 'chatbot|chat with the bot|ask the bot|bot answers questions|bot that replies to people',
  assistant: 'personal assistant|assistant that replies to people|auto reply in private|reply to people for me',
  ai: 'is there a command|find a command|which command|command that does|search for a command',
  scholar: 'explain a topic|detailed explanation|explain like a professor|teach me a topic',
  ppt: 'powerpoint|make a presentation|slides|presentation deck|ppt',

  // ── text, speech, documents ──
  tts: 'text to speech|convert text to voice|text to voice note|speak this text',
  vn: 'voice note|make a voice note|convert audio to voice note|voice message',
  trb: 'transcribe audio|speech to text|what is said in the audio|transcribe a voice note|audio to text|voice note to text|voice to text|note to text|turn voice into text',
  subtitle: 'subtitles|add subtitles to a video|caption a video|video subtitles',
  ocr: 'read text|text in photo|text from image|extract text|ocr|text from picture|scan text|text inside screenshot|text in screenshot|read a screenshot',
  pdf: 'make a pdf|create a pdf file|text to pdf|pdf from images',
  qr: 'qr code|make a qr|scan a qr|read a qr code',
  barcode: 'barcode|make a barcode|generate a barcode',
  vcard: 'contact card|vcard|make a contact card',
  book: 'book|find a book|download a book|novel|books search',
  translate: 'translate|translate text|translation|translate to arabic|translate this',
  define: 'define a word|meaning of a word|dictionary|what does a word mean',
  wiki: 'wikipedia|summary from wikipedia|wiki',
  news: 'news|latest news|headlines',
  hackernews: 'tech news|hacker news|technology headlines',
  songinfo: 'song info|information about a song|song details',
  lyrics: 'lyrics|song lyrics|words of a song',
  movie: 'movie|find a movie|download a film|movies',
  series: 'series|tv series|download a series|episodes',
  movieinfo: 'movie info|film details|plot of a movie',
  anime: 'anime|anime info|anime details',
  pokedex: 'pokemon|pokedex|pokemon info',
  character: 'anime character|character info|character details',

  // ── tools & web ──
  weather: 'weather|forecast|temperature|how is the weather|weather today|weather in a city|weather like|weather tomorrow|weather forecast',
  currency: 'currency|exchange rate|convert currency|dollar to pound|currency conversion',
  crypto: 'crypto|bitcoin price|cryptocurrency price|coin price|btc',
  calc: 'calculator|calculate|do a calculation|math|compute|solve this sum',
  color: 'color|color code|hex color|colour conversion',
  base64: 'base64|encode base64|decode base64|base64 encode',
  hash: 'hash|md5|hash a text|generate a hash',
  morse: 'morse|morse code|text to morse',
  password: 'password|generate a password|strong password|random password',
  uuid: 'uuid|generate a uuid|random id',
  age: 'age|how old|calculate age|my age',
  bmi: 'bmi|body mass index|calculate bmi',
  time: 'time in a city|current time|what time is it|timezone',
  budget: 'budget|expenses|track spending|money tracker|income and expenses',
  task: 'to do list|tasks|task list|todo|my tasks',
  poll: 'poll|make a poll|create a poll|vote poll',
  vote: 'quick vote|yes no vote|vote',
  schedule: 'schedule a message|send a message later|message in an hour|delayed message|schedule',
  nschedule: 'schedule a message|send later|delayed message',
  afk: 'afk|away from keyboard|i am away|not available',
  whois: 'whois|domain info|ip info|domain owner',
  github: 'github user|github profile card|github repo card|github info',
  npm: 'npm|npm package|package info',
  speedtest: 'speed test|internet speed|test my connection|network speed',
  tempmail: 'temporary email|temp mail|disposable email|fake email inbox',
  shorten: 'shorten a link|short url|shorten url|link shortener',
  unroll: 'unroll a link|where does a link go|expand a link|resolve a link',
  web2img: 'screenshot a website|screenshot of a page|website screenshot|capture a page',
  whatanime: 'anime from a picture|identify an anime|which anime is this',
  stalk: 'stalk someone|track someone online|see when someone is online|online status of someone',
  statusalert: 'alert when someone posts a status|status notification|someone posted a story',
  watch: 'watch a profile|notify when someone changes their profile|profile change alert|tell me when someone changes their profile picture',
  chatstats: 'chat statistics|chat stats|number of messages in the chat',
  activity: 'activity stats|chat activity|member activity',
  presence: 'presence|always online|online status settings|auto typing|read receipts',
  privacy: 'privacy|privacy settings|who can see',
  rejectcalls: 'reject calls|decline calls|block calls',
  pmblocker: 'block strangers in private|block private messages|strangers private|pm blocker',
  disappearing: 'disappearing messages|messages that vanish|temporary messages|self destruct messages',
  getjid: 'jid|chat id|user id|get the jid|lid',
  getpn: 'real number|phone number from lid|get the number|number of a person',
  ison: 'is on whatsapp|check if a number has whatsapp|number on whatsapp',
  forward: 'forward a message|send a message to another chat|forward to a number',
  save: 'save a message|keep this message|save the message',
  del: 'delete a message|remove a message|delete messages|erase a message',

  // ── groups ──
  kick: 'kick a member|remove a member|kick someone from the group|remove someone',
  add: 'add a member|add someone to the group|add a person|invite a member',
  promote: 'promote a member|make someone admin|make a member admin|give admin',
  demote: 'demote a member|remove admin|take admin away|unadmin',
  tagall: 'mention everyone|tag all|mention all members|tag everyone|mention all',
  hidetag: 'hidden mention|mention everyone silently|tag all without showing|silent tag',
  welcome: 'welcome message|greet new members|welcome new members',
  goodbye: 'goodbye message|farewell message|message when someone leaves',
  open: 'open the group|unlock the group|let everyone send',
  close: 'close the group|lock the group|admins only group',
  protection: 'group protection|anti link|block links|anti spam|spam protection',
  antiword: 'banned words|block certain words|bad words filter|word filter',
  antitag: 'anti mention|block mass mentions|stop everyone tags',
  antiforward: 'anti forward|block forwarded messages|stop forwards',
  antifake: 'fake numbers|block certain country codes|fake country numbers',
  muteuser: 'mute a member|silence a member|mute someone',
  unmuteuser: 'unmute a member|unmute someone|remove mute',
  mutelist: 'muted members|list of muted|who is muted',
  mutesticker: 'ban a sticker|block a sticker|banned sticker',
  areact: 'auto react|random reaction to messages|react to messages automatically',
  filter: 'auto reply to a word|group filter|reply when someone says a word|keyword reply',
  gfilter: 'global filter|auto reply everywhere|reply in every chat',
  setgname: 'change the group name|rename the group|group name',
  setgdesc: 'change the group description|group description|group about',
  admins: 'admins list|who are the admins|list admins|group admins',
  link: 'group link|invite link|group invite',
  ginfo: 'group info|group info from a link|info about a group',
  leave: 'leave the group|bot leaves the group|make the bot leave',
  join: 'join a group|join with a link|bot joins a group',
  inactive: 'inactive members|silent members|members who never talk',
  left: 'who left the group|members who left|people who left',
  msgs: 'message count per member|who talks the most|member message counts',
  common: 'common members|shared members|members in two groups',
  kickall: 'kick everyone|remove all members|kick all non admins',
  approveall: 'approve all join requests|accept all requests|approve pending members',
  pdd: 'admin change alert|notify when someone becomes admin|admin promotion alert',
  noaction: 'protect a member|restore a kicked member|bring back a removed member',

  // ── owner / sessions ──
  addowner: 'add an owner|add a new owner|new owner',
  delowner: 'remove an owner|delete an owner',
  ownerlist: 'owners list|list of owners|who are the owners',
  getpair: 'pair code|pairing code|link a device|connect a device',
  addsession: 'add a number|add another number|new session|second number',
  delsession: 'remove a session|delete a number|remove a number',
  setvar: 'set a variable|save a setting|setvar|change a config value',
  getvar: 'get the variables|show the variables|config values|getvar',
  install: 'install a feature|install an optional feature|enable a feature',
  rename: 'rename a command|change a command name|new name for a command',
  setcmd: 'alias a command|make a shortcut|command alias|shortcut for a command',
  cmds: 'my aliases|list aliases|my shortcuts|aliases',
  cleartmp: 'clear temp files|clean temporary files|cleanup|free up space',
  fixkeys: 'fix encrypted messages|messages not opening|waiting for this message|fix decryption',
  block: 'block a number|block someone|block a contact',
  unblock: 'unblock|unblock a number|remove a block',
  blocklist: 'blocked list|who is blocked|blocked contacts',
  ban: 'ban someone from commands|block someone from using commands|ban from the bot',
  unban: 'unban|allow someone to use commands again',
  banlist: 'banned from commands|list of banned users',
  mute: 'mute the chat|mute notifications|silence the chat',
  unmute: 'unmute the chat|unmute notifications',
  archive: 'archive the chat|archive chat|archived',
  clearchat: 'clear the chat|delete the chat|wipe the chat|empty the chat',
  pinchat: 'pin the chat|pin chat to the top|unpin the chat',
  setabout: 'change the bot about|bot about|set the about text',
  setstatus: 'post a status|upload a status|whatsapp status|post a story',
  getstatus: 'get someone status|someone story|see a person status',

  // ── sound & video effects ──
  trim: 'trim a video|cut a video|trim audio|cut audio',
  tomp3: 'video to mp3|convert a video to audio|extract audio from a video',
  compress: 'compress a video|make a file smaller|reduce file size|compress an image',
  speed: 'change the speed|speed up a video|slow down the video|playback speed',
  pitch: 'change the pitch|pitch shift|higher pitch|lower pitch',
  reverse: 'reverse the audio|play it backwards|reverse audio',
  avm: 'waveform video|audio wave video|visualizer video|waveform',
  echo: 'echo effect|add echo|echo on the audio',
  reverb: 'reverb|add reverb|reverb effect',
  bassboost: 'bass boost|more bass|boost the bass',
  treble: 'treble|boost the highs|treble boost',
  nightcore: 'nightcore|nightcore the song|speed up a song',
  chipmunk: 'chipmunk voice|squeaky voice|high pitched voice',
  robot: 'robot voice|make the voice robotic|robotic voice',
  vocal: 'extract vocals|remove music from a song|karaoke|isolate the voice',
  '8d': '8d audio|surround sound audio|8d sound',
  fx: 'audio effects|list of effects|sound effects list',

  // ── games, fun, love ──
  joke: 'joke|tell a joke|send a joke|funny',
  fact: 'fact|random fact|interesting fact',
  advice: 'advice|give me advice|tip',
  quote: 'quote|motivational quote|saying',
  trivia: 'trivia|trivia question|quiz question',
  dice: 'roll a dice|dice|roll the die',
  coin: 'flip a coin|coin toss|heads or tails',
  '8ball': '8ball|magic 8 ball|fortune|ask the ball',
  ship: 'ship two people|love compatibility|compatibility percentage|how compatible',
  rate: 'rate someone|give a rating|rate me',
  truth: 'truth|truth question|truth or dare truth',
  dare: 'dare|dare challenge|truth or dare dare',
  rps: 'rock paper scissors|rps',
  guess: 'guess the number|number guessing game|guessing game',
  hangman: 'hangman|word game',
  tictactoe: 'tic tac toe|x o game|tictactoe',
  hug: 'hug|send a hug|hug gif',
  kiss: 'kiss|send a kiss|kiss gif',
  pat: 'head pat|pat gif|pat someone',
  flirt: 'flirt|flirty line|pickup line',
  compliment: 'compliment|say something nice|praise',
  insult: 'insult|roast|burn',
  marry: 'marry|propose|marriage request|ask to marry',
  date: 'date request|ask someone out|go out with me',
  love: 'love status|our love|relationship points|my love',
  breakup: 'breakup|end the relationship|split up',
  marrytop: 'love leaderboard|top couples|love ranking',
  marrydaily: 'couple of the day|daily couple|today couple',
  adopt: 'adopt|adopt someone|adoption',
  lover: 'lover|add a lover|add a partner',

  // ── christian ──
  verse: 'bible verse|verse of the day|verse from the gospel|scripture',
  psalm: 'psalm|psalm verse|psalm reading',
  psalms: 'book of psalms|all psalms|the psalms',
  saint: 'saint of the day|synaxarium|saint',
  prayer: 'prayer of the day|daily prayer|agpeya prayer',
  feasts: 'feasts|church feasts|coptic feasts|feast days',
  feast: 'a coptic feast|specific feast|feast',
  coptic: 'coptic date|today coptic date|coptic calendar',
  bible: 'bible|holy book|a book of the bible|scripture book',
  gospel: 'gospels|the four gospels|gospel',
  deutero: 'deuterocanonical|second canon books|deuterocanon',

  // ── islamic ──
  quran: 'quran|quran verse|surah|a verse from the quran',
  mushaf: 'mushaf|the whole quran|complete quran',
  sora: 'surah pdf|download a surah|surah as pdf',
  para: 'juz|quran part|para pdf',
  muslim: 'sahih muslim|hadith from muslim|muslim hadith',
  bukhari: 'sahih bukhari|bukhari hadith|hadith',
  prayertimes: 'prayer times|salat times|prayer schedule|when is prayer',
  religion: 'religion mode|religious commands|religion setting',
  quransearch: 'search the quran|quran search|ask about the quran',
  islamsearch: 'islamic search|search quran and hadith|islamic research',

  // ── telegram & extras ──
  tg: 'telegram sticker pack|import a telegram pack|telegram stickers',
  anim: 'animation|chat animation|animated effect in the chat',
  unit: 'unit conversion|convert units|measurement conversion',
  channelinfo: 'channel info|whatsapp channel info|channel details',

  // ── extras the Arabic list did not cover ──
  logging: 'logging|turn logging on|log messages|logging switch',
  ghost: 'ghost mode|anti delete|antidelete|deleted messages|see deleted messages|anti edit',
  lurk: 'lurk mode|status watcher|auto view status|view statuses automatically',
  peek: 'peek mode|view once|reveal view once|open view once|view once revealer',
  pwned: 'password breach|was my password leaked|breach check|leaked password',
  reqlocation: 'request location|share location|ask for a location',
  sanitize: 'remove exif|strip metadata|clean photo metadata|exif remover',
  searchquran: 'search quran keywords|quran keyword search',
  hadeeessearch: 'hadith search|search hadiths|ai hadith search',
  unpinchat: 'unpin the chat|remove chat pin',
  kickcc: 'kick a country code|kick numbers from a country|remove a country code',
  declineall: 'decline all join requests|reject all requests|decline pending',
  setsession: 'set the primary session|main number of the bot|primary session',
  uninstall: 'uninstall a feature|remove a feature|disable a feature',
  delvar: 'delete a variable|remove a setting|delete a config',
  unblockall: 'unblock all|unblock everyone|remove all blocks',
  unarchive: 'unarchive the chat|unarchive chat',
  antigm: 'anti group mention|stop group mentions in status|block group mention spam',
  unmutesticker: 'allow a sticker|unban a sticker|unblock a sticker',
  dnd: 'do not disturb|dnd|stop tagging the bot',
  stop: 'remove a filter|delete a filter|stop a filter',
  gstop: 'remove a global filter|delete a global filter',
  delcmd: 'delete an alias|remove an alias|delete a shortcut',
  clearsession: 'clear session files|clean signal files|stale session files',
  username: 'username|whatsapp username|manage my username|look up a username',
  accept: 'accept a request|accept the date request|accept the marriage request',
  refuse: 'refuse a request|reject a request|decline the request',
  cancel: 'cancel a request|withdraw a request|cancel the request',
  continue: 'load more results|more results|continue searching',
  mvp: 'pick a movie|choose a title|select a movie',
  mvm: 'more movie results|next page of results',
  mvq: 'pick a quality|choose the quality|choose an episode',
  slowed: 'slowed audio|slowed and reverb|slow the song',
  deep: 'deep voice|low voice|deeper voice',
  drunk: 'drunk voice|slurred voice|drunk effect',
  fast: 'faster playback|speed up audio|1.5x speed',
  tremolo: 'tremolo|pulsing volume|wobble effect',
  distort: 'distort audio|distorted voice|bit crush',
  reactall: 'auto react everywhere|react in every chat|auto reaction',
  lang: 'language|change the language|bot language',
  gpt: 'gpt|chatgpt|ask gpt|openai',
  claude: 'claude|ask claude|anthropic',
  grok: 'grok|ask grok',
  deepseek: 'deepseek|ask deepseek',
  kimi: 'kimi|ask kimi',
  apk: 'apk|download an apk|android app|play store app',
  mobileinfo: 'phone specs|mobile info|smartphone specifications',
  laptopinfo: 'laptop specs|laptop info|notebook specifications',
  igprofile: 'instagram profile|insta profile|instagram user info',
  igstory: 'instagram story|download an instagram story|insta story',
  igsearch: 'search instagram|instagram search|find an instagram account',
  igzip: 'instagram post zip|download a whole instagram post',
  readqr: 'read a qr code|scan a qr from an image|decode a qr',
  githubdiff: 'github diff|compare two commits|repo changes',
  urban: 'urban dictionary|slang meaning|street slang',
  slang: 'slang|slang meaning|street word',
  search: 'search the web|web search|google something|look something up',
  hd: 'hd image|upscale to hd|make the picture hd',
  yta: 'youtube audio|download youtube audio|youtube mp3',
  download: 'download a file|download something|download from a link',
  disk: 'disk usage|storage usage|how much disk',
  wall: 'wallpaper|make a wallpaper|phone wallpaper',
  gclone: 'clone a group|copy a group|duplicate a group',
  gshield: 'group shield|protect the group|group shield',
  fakereply: 'fake reply|fake a quoted message|pretend reply',
  antipromote: 'anti promote|stop members being promoted|block promotion',
  antidemote: 'anti demote|stop members being demoted',
  antibot: 'anti bot|block other bots|remove bots from the group',
  purge: 'purge messages|delete many messages|clear messages in bulk',
  revoke: 'revoke|take back a message|delete for everyone',
  warn: 'warn a member|give a warning|warning',
  catalog: 'catalog|command catalog|list all commands with details',
  collections: 'collections|my collections|saved collections',
  community: 'community|whatsapp community|community info',
  button: 'buttons|reply buttons|make buttons',
};

// English glue is dropped from an English keyword before it is compared, so "text in a photo"
// and "text in photo" are one phrase. Meaning-carrying words (from, without, every, only) stay.
const EN_FILLER = new Set('a an the of to in on at with my me your and or as into'.split(' ').filter(Boolean));

const keyWords = (phrase) => norm(phrase).split(' ')
  .filter((w) => w.length > 1 && !KEY_FILLER.has(w) && !EN_FILLER.has(w));

// ── catalogue ────────────────────────────────────────────────
const clean = (s) => String(s || '')
  .replace(/[\u{1D400}-\u{1D7FF}]/gu, '')     // the bold 𝐔𝐀𝟎𝟕-style letters
  .replace(/[*`]/g, '')
  .replace(/\s+/g, ' ')
  .trim();

function makeEntry({ verb, names, title, desc, notes, usage, category }) {
  const ar = AR[verb] || null;
  const en = EN[verb] || null;
  const cleanUsage = (usage || []).map(clean).filter(Boolean);
  const text = [verb, ...names, title, desc, notes, ...cleanUsage, category].join(' ');
  const keys = ar ? ar[1].split('|').map(keyWords).filter((k) => k.length) : [];
  const seen = new Set(keys.map((k) => k.join(' ')));
  // a phrase written in both lists is one phrase, not two hits
  const enKeys = (en ? en.split('|').map(keyWords) : [])
    .filter((k) => k.length && !seen.has(k.join(' ')));
  return {
    verb,
    names,
    title: clean(title),
    desc: clean(desc),
    notes: clean(notes),
    usage: cleanUsage,
    category: clean(category),
    ar: ar ? ar[0] : '',
    keys,
    enKeys,
    tokens: new Set(words(text)),
  };
}

function build(details, registry) {
  // what the menu knows: a category and the usage lines, per verb
  const menu = new Map();
  for (const cat of registry || []) {
    for (const item of cat.commands || []) {
      const verb = String(item?.cmd || '').replace(/^[./]/, '').split(/\s+/)[0].toLowerCase();
      if (!verb) continue;
      const cur = menu.get(verb) || { category: cat.title || cat.id || '', usage: [] };
      if (item.cmd && !cur.usage.includes(String(item.cmd))) cur.usage.push(String(item.cmd));
      menu.set(verb, cur);
    }
  }

  // .details: one entry per command, with its aliases
  const byObject = new Map();
  for (const [name, d] of Object.entries(details || {})) {
    if (!d || typeof d !== 'object') continue;
    if (!byObject.has(d)) byObject.set(d, []);
    byObject.get(d).push(String(name).toLowerCase());
  }

  const entries = [];
  const byVerb = new Map();
  for (const [d, names] of byObject) {
    const verb = names[0];
    const m = menu.get(verb) || null;
    const entry = makeEntry({
      verb,
      names,
      title: d.title,
      desc: d.description,
      notes: d.notes,
      usage: [...(Array.isArray(d.usage) ? d.usage : []), ...(m ? m.usage : [])],
      category: m?.category || '',
    });
    entries.push(entry);
    for (const n of names) byVerb.set(n, entry);
  }
  // verbs only the menu knows about (no .details row)
  for (const [verb, m] of menu) {
    if (byVerb.has(verb)) continue;
    const entry = makeEntry({ verb, names: [verb], usage: m.usage, category: m.category });
    entries.push(entry);
    byVerb.set(verb, entry);
  }

  // a keyword only one command owns is a strong signal; one shared by many is noise
  // (Arabic and English single-word keywords are counted together: "sticker" and "ملصق"
  //  are both owned by .sticker, "profile" and "بروفايل" by several commands)
  const owner = new Map();
  for (const e of entries) {
    const singles = new Set([...e.keys, ...e.enKeys].filter((k) => k.length === 1).map((k) => k[0]));
    for (const w of singles) owner.set(w, (owner.get(w) || 0) + 1);
  }
  const unique = new Set([...owner].filter(([, n]) => n === 1).map(([k]) => k));

  return { entries, byVerb, unique };
}

let cache = null;

/** The catalogue, built once per process. */
export async function getCatalog() {
  if (cache) return cache;
  let details = {};
  let registry = [];
  try { details = (await import('../modules/details.js')).getCommandDetails(); } catch (e) { console.error('[catalog] details:', e?.message); }
  try { registry = (await import('../modules/help.js')).REGISTRY || []; } catch (e) { console.error('[catalog] registry:', e?.message); }
  cache = build(details, registry);
  return cache;
}

export const _resetCatalog = () => { cache = null; };

/**
 * Deterministic keyword pass over the catalogue.
 * Returns [{ entry, score }], best first. No AI, no network — so an obvious request is
 * answered even when every AI provider is busy.
 */
export function find(query, catalog, { limit = 4 } = {}) {
  const qt = words(query);
  const all = norm(query).split(' ').filter((w) => w.length > 1);
  if (!all.length || !catalog) return [];
  const qv = expand(all);
  const scored = [];

  for (const e of catalog.entries) {
    let score = 0;
    let keyHit = false;   // a real keyword phrase matched, not just a word shared with a description

    // 1. he typed a command name — as the first word, or as the whole request. A name that is
    // also an ordinary English word (photo, moon, date) only counts when it is used that way.
    const first = all[0];
    for (const name of e.names) {
      if (name.length < 3 || !qv.has(name)) continue;
      if (first !== name && qt.length > 1) continue;
      score += 6; keyHit = true; break;
    }

    // 2. the Arabic words that belong to this command — all words of a keyword, any order
    // 3. the English words that belong to this command, same rules (he writes in English too)
    //    a one-word keyword that no other command owns is worth more than a shared one, and it
    //    is remembered separately: a short request built on it is a clear hit
    let ownWord = false;
    for (const key of [...e.keys, ...e.enKeys]) {
      if (!key.every((w) => hasWord(qv, w))) continue;
      keyHit = true;
      if (key.length === 1) {
        if (catalog.unique.has(key[0])) { score += 3; ownWord = true; } else { score += 2; }
      } else score += 4 + key.length;
    }

    // 4. words from the command's own English description — the weakest signal of the four
    let en = 0;
    for (const t of qt) if (t.length >= 3 && e.tokens.has(t)) en += 1.5;
    score += Math.min(en, 6);

    if (score > 0) scored.push({ entry: e, score, keyHit, ownWord });
  }

  scored.sort((a, b) => b.score - a.score || (a.entry.verb < b.entry.verb ? -1 : 1));
  return scored.slice(0, limit);
}

/** The whole catalogue, compact, as context for the AI pass. */
export function promptBlock(catalog, { maxDesc = 90 } = {}) {
  if (!catalog) return '';
  const lines = [];
  for (const e of catalog.entries) {
    let desc = e.desc || e.title || '';
    if (desc.length > maxDesc) desc = `${desc.slice(0, maxDesc - 1).trimEnd()}…`;
    // a command the .details list does not describe still needs a line the AI can read
    const hint = desc ? '' : ` (${[...e.enKeys.slice(0, 3), ...e.keys.slice(0, 2)].map((k) => k.join(' ')).join(' / ')})`;
    lines.push(`${e.verb} — ${desc || e.verb}${hint}`);
  }
  return lines.join('\n');
}

/** The one usage line to show him, with the bot's current prefix. */
export function usageLine(entry, prefix = '.') {
  const p = prefix || '.';
  const list = entry.usage || [];
  // prefer the terse `.cmd <args>` form over a sentence like "Reply to an image with .ocr"
  const line = list.find((u) => /^[./]/.test(u)) || list[0] || `${p}${entry.verb}`;
  return p === '.' ? line : line.replace(/^[./]/, p);
}
