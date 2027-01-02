// ─────────────────────────────────────────────
//  𝐔𝐀𝟎𝟕 · lib/command-catalog.js
//  The bot's own command catalogue: every command it really answers to, with what it does
//  and how to call it. Built once from the menu registry (modules/help.js REGISTRY) and the
//  .details catalogue (modules/details.js), so a command name can only ever come from
//  something this bot actually has.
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

/** a query word against one keyword: same word, or one is the start of the other (صور/صورة) */
function hasWord(set, key) {
  if (set.has(key)) return true;
  for (const w of set) {
    if (w.length >= 4 && key.length >= 4 && (w.startsWith(key) || key.startsWith(w))) return true;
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
  setabout: ['بيغيّر حالة البوت', 'حالة البوت|about'],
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

// ── catalogue ────────────────────────────────────────────────
const clean = (s) => String(s || '')
  .replace(/[\u{1D400}-\u{1D7FF}]/gu, '')     // the bold 𝐔𝐀𝟎𝟕-style letters
  .replace(/[*`]/g, '')
  .replace(/\s+/g, ' ')
  .trim();

function makeEntry({ verb, names, title, desc, notes, usage, category }) {
  const ar = AR[verb] || null;
  const cleanUsage = (usage || []).map(clean).filter(Boolean);
  const text = [verb, ...names, title, desc, notes, ...cleanUsage, category].join(' ');
  return {
    verb,
    names,
    title: clean(title),
    desc: clean(desc),
    notes: clean(notes),
    usage: cleanUsage,
    category: clean(category),
    ar: ar ? ar[0] : '',
    keys: ar ? ar[1].split('|')
      .map((k) => norm(k).split(' ').filter((w) => w.length > 1 && !KEY_FILLER.has(w)))
      .filter((k) => k.length) : [],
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
  const owner = new Map();
  for (const e of entries) {
    for (const key of e.keys) {
      if (key.length !== 1) continue;
      owner.set(key[0], (owner.get(key[0]) || 0) + 1);
    }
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

    // 1. he typed a command name
    for (const name of e.names) {
      if (name.length >= 3 && qv.has(name)) { score += 8; break; }
    }

    // 2. the Arabic words that belong to this command — all words of a keyword, any order
    for (const key of e.keys) {
      if (!key.every((w) => hasWord(qv, w))) continue;
      if (key.length === 1) score += catalog.unique.has(key[0]) ? 3 : 2;
      else score += 4 + key.length;
    }

    // 3. words from the command's own English description (helps English requests)
    let en = 0;
    for (const t of qt) if (t.length >= 3 && e.tokens.has(t)) en += 1.5;
    score += Math.min(en, 6);

    if (score > 0) scored.push({ entry: e, score });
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
    lines.push(`${e.verb} — ${desc}`);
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
