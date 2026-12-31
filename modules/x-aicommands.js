// ─────────────────────────────────────────────
//  𝐔𝐀𝟎𝟕 · modules/x-aicommands.js
//  .ai — describe the command you want, get the code for it.
//
//  .ai <الوصف>   a complete module file for that command, written to this repo's
//                conventions, plus the exact one-line router hookup
//  .ai           how it works
//
//  Nothing here registers, stores or runs anything: the answer is code you copy
//  into the repo yourself (or drop in from the .js file it sends when the code is
//  too long for a message). The bot keeps behaving exactly as before until you
//  add the file and the hookup line.
// ─────────────────────────────────────────────
import { isOwner } from '../core/identity.js';
import { getPrefix } from '../core/settings.js';
import { aiChat } from '../lib/ai.js';

const MAX_MESSAGE_CHARS = 3200;      // above this the code goes out as a .js file

const send = (sock, chat, msg, text) => sock.sendMessage(chat, { text }, { quoted: msg });

// verbs the bot already answers to, so the generated command never collides
const TAKEN = [
  'ai', 'aicommands', 'rename', 'changecommands', 'help', 'menu', 'ping', 'alive', 'uptime', 'restart',
  'settings', 'details', 'prefix', 'mode', 'replymode', 'lang', 'usermanual', 'update', 'owner',
  'script', 'repo', 'dl', 'download', 'mp3', 'play', 'ytv', 'video', 'ytdl', 'yt', 'yta', 'youtube',
  'twitter', 'tw', 'pinterest', 'pin', 'threads', 'reddit', 'instagram', 'ig', 'tiktok', 'fb',
  'sticker', 's', 'toimg', 'tovid', 'tomp3', 'vv', 'viewonce', 'peek', 'lurk', 'ghost', 'antilink',
  'antispam', 'kick', 'add', 'promote', 'demote', 'tagall', 'hidetag', 'purge', 'warn', 'warns',
  'welcome', 'goodbye', 'schedule', 'nschedule', 'block', 'unblock', 'gemini', 'bot', 'assistant',
  'ocr', 'readtext', 'tts', 'vn', 'weather', 'define', 'wiki', 'wikipedia', 'quran', 'sora', 'para',
  'muslim', 'bukhari', 'prayertimes', 'pts', 'search', 'quransearch', 'islamsearch', 'religion',
  'verse', 'psalm', 'saint', 'prayer', 'coptic', 'psalms', 'gospel', 'bible', 'feasts', 'deutero',
  'addsession', 'session', 'setsession', 'delsession', 'getpair', 'autorestart', 'book', 'books',
];

const SYSTEM = `أنت تكتب أوامر لبوت واتساب اسمه 𝐔𝐀𝟎𝟕 (Node.js، ESM، مكتبة Baileys v7).
المطلوب: ملف موديول واحد كامل للأمر اللي المستخدم وصفه، + سطر الربط في الراوتر.

قواعد لازم تلتزم بها حرفياً:
1. الملف كامل و صالح للتشغيل كما هو: يبدأ بتعليق قصير، ثم import، ثم التصدير.
2. التصدير الوحيد المطلوب: export async function <name>Command(sock, chat, msg, args = []) { ... }
3. الإرسال: sock.sendMessage(chat, { text }, { quoted: msg }) — و لو الرسالة طويلة استخدم document.
4. ممنوع أي مكتبة جديدة. مسموح فقط: node:fs, node:path, node:child_process, node:util, node:crypto, node:buffer, node:url, fetch (المدمج).
5. مسموح تستورد من الريبو نفسه: ../core/settings.js (getPrefix, getSetting, setSetting), ../core/identity.js (isOwner), ../core/paths.js (inState), ../lib/buttons.js (sendWithCta), ../lib/ai.js (aiChat).
6. كل النصوص اللي المستخدم بيشوفها بالعربي المصري البسيط.
7. لو الأمر محتاج إعدادات، خزّنها بـ getSetting/setSetting — مش ملفات جديدة.
8. كود قصير و مباشر: أقل من 120 سطر، من غير تعقيد و من غير try/catch زيادة.
9. لو الأمر خطر أو مش واضح، اختار أبسط تفسير معقول.
10. اسم الأمر (verb) كلمة واحدة صغيرة، مش من الأسماء المحجوزة دي: ${TAKEN.join(', ')}.

رجّع JSON فقط، من غير أي كلام حواليه، بالشكل ده:
{"verb":"اسم الأمر","title":"عنوان قصير","code":"محتوى الملف كامل كسلسلة واحدة مع \\n","import_line":"const nameCommand = lazy('./modules/x-name.js', 'nameCommand');","router":"case 'verb': await nameCommand(csock, chat, msg, rest); break;","notes":"سطر أو اتنين للمستخدم عن أي حاجة محتاج يعرفها"}`;

export function stripFences(text) {
  let t = String(text || '').trim();
  const fence = t.match(/```(?:json|js|javascript)?\s*([\s\S]*?)```/i);
  if (fence) t = fence[1].trim();
  if (!t.startsWith('{')) {
    // the model wrapped the JSON in a sentence — keep what is between the outermost braces
    const a = t.indexOf('{');
    const b = t.lastIndexOf('}');
    if (a !== -1 && b > a) t = t.slice(a, b + 1);
  }
  return t;
}

export function parseSpec(raw) {
  let data;
  try { data = JSON.parse(stripFences(raw)); } catch { return null; }
  if (!data || typeof data !== 'object') return null;
  const code = String(data.code || '').trim();
  if (!code || !/export\s+(async\s+)?function|export\s+const/.test(code)) return null;
  const verb = String(data.verb || '').trim().toLowerCase().replace(/[^\p{L}\p{N}_]/gu, '').slice(0, 24);
  const file = String(data.file || (verb ? `modules/x-${verb}.js` : 'modules/x-new.js')).trim();
  return {
    verb: verb || 'newcmd',
    title: String(data.title || verb || 'New command').trim(),
    code,
    importLine: String(data.import_line || '').trim(),
    router: String(data.router || '').trim(),
    notes: String(data.notes || '').trim(),
    file: file.startsWith('modules/') ? file : `modules/x-${file.replace(/^.*\//, '')}`,
  };
}

function helpText(prefix) {
  const p = prefix || '.';
  return [
    '🤖 *AI — كود الأمر*',
    '',
    `اكتب اللي انت عايزه و أنا أكتبلك كود الأمر كامل، انت تضيفه بنفسك:`,
    `*${p}ai أمر يقول نكتة مصرية كل مرة*`,
    '',
    'الرد بيبقى فيه:',
    '• ملف الموديول كامل جاهز للنسخ',
    '• سطر الربط في الراوتر',
    '• سطر الديتيلس لو الأمر محتاج',
    '',
    'لو الكود طويل، بيتبعتلك كملف `.js` تنزّله و تحطه في فولدر `modules/`.',
    '',
    '_مفيش حاجة بتشتغل لوحدها — البوت مش بيسجل الأمر و لا بيحفظه._',
  ].join('\n');
}

/** the copy-paste answer for a spec: one message when it fits, otherwise a .js file */
export function renderReply(spec) {
  const hookup = [
    spec.importLine ? `// 1) في أول router.js مع باقي الـ lazy loaders:\n${spec.importLine}` : '',
    spec.router ? `// 2) جوه switch (verb) في router.js:\n${spec.router}` : '',
  ].filter(Boolean).join('\n\n');

  const text = [
    `🤖 *${spec.title}*`,
    '',
    `ملف *${spec.file}* — انسخه كملف جديد في فولدر \`modules/\`${hookup ? '، و بعدين ضيف سطر الربط' : ''}.`,
    '',
    '```js',
    spec.code,
    '```',
    hookup ? `\n${hookup}` : '',
    spec.notes ? `\n📌 ${spec.notes}` : '',
    `\n_مفيش حاجة اتسجلت — الأمر هيشتغل بعد ما تضيف الملف و سطر الربط و تعمل .restart_`,
  ].filter(Boolean).join('\n');

  return {
    asFile: text.length > MAX_MESSAGE_CHARS,
    text,
    code: spec.code,
    fileName: spec.file.split('/').pop() || 'x-command.js',
    hookup,
  };
}

export async function aiCommand(sock, chat, msg, args = []) {
  const from = msg.key.participant || msg.key.remoteJid;
  if (!msg.key.fromMe && !isOwner(from)) {
    return send(sock, chat, msg, '⛔ الأمر ده للمالك بس.');
  }

  const prefix = getPrefix();
  const request = (args || []).filter((w) => w !== '').join(' ').trim();

  if (!request || /^(help|مساعدة|شرح)$/i.test(request)) {
    return send(sock, chat, msg, helpText(prefix));
  }

  await send(sock, chat, msg, '🤖 بكتبلك الكود… (ثواني)');

  let raw = '';
  try {
    const res = await aiChat([
      { role: 'system', content: SYSTEM },
      { role: 'user', content: `الطلب: ${request}` },
    ], { maxTokens: 2200 });
    raw = typeof res === 'string' ? res : (res?.text || '');
  } catch (e) {
    return send(sock, chat, msg, `⚠️ مقدرتش أوصل للـ AI دلوقتي: ${String(e?.message || e).slice(0, 160)}\n\nجرّب تاني بعد شوية.`);
  }

  const spec = parseSpec(raw);
  if (!spec) {
    return send(sock, chat, msg, [
      '⚠️ الرد اللي رجع مش كود كامل.',
      '',
      'جرّب توصف الأمر أبسط، مثلاً:',
      `*${prefix}ai أمر يرد بآية عشوائية من المزامير*`,
    ].join('\n'));
  }

  const reply = renderReply(spec);
  if (!reply.asFile) return send(sock, chat, msg, reply.text);

  await sock.sendMessage(chat, {
    document: Buffer.from(reply.code, 'utf8'),
    fileName: reply.fileName,
    mimetype: 'application/javascript',
    caption: [
      `🤖 *${spec.title}* — الملف كامل في المرفق (${reply.fileName})`,
      reply.hookup ? `\n${reply.hookup}` : '',
      spec.notes ? `\n📌 ${spec.notes}` : '',
      `\n_حطه في \`${spec.file}\` و بعدين .restart_`,
    ].filter(Boolean).join('\n'),
  }, { quoted: msg }).catch(async (e) => {
    await send(sock, chat, msg, `⚠️ الكود طويل و مش قادر أبعته كملف: ${String(e?.message || e).slice(0, 120)}`);
  });
}
