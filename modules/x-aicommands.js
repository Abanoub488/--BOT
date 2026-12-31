// ─────────────────────────────────────────────
//  𝐔𝐀𝟎𝟕 · modules/x-aicommands.js
//  AI Commands — you write what you want in plain Arabic, the AI turns it into a
//  real bot command, and you can switch it on and off.
//
//  .ai <اللي انت عايزه>          build a command from a plain request
//  .ai                           the list + how it works
//  .ai list                      the commands of this session
//  .ai on <name> / .ai off <name>   switch one command on or off
//  .ai on / .ai off              switch the whole feature on or off
//  .ai show <name>               what a command does and how it is built
//  .ai del <name>                delete it
//
//  Safety: nothing the AI writes is ever executed as code. A generated command is
//  one of three fixed shapes, and the module only ever reads those fields:
//    prompt — a saved instruction; at run time the bot asks the AI with it plus
//             whatever the user typed after the command (explanations, writing,
//             translation, analysis…)
//    text   — a fixed reply, with {args} / {name} placeholders (greetings, lists,
//             instructions — no AI call at run time)
//    list   — a fixed set of short items, one picked at random each time
// ─────────────────────────────────────────────
import fs from 'node:fs';
import path from 'node:path';
import { inState } from '../core/paths.js';
import { isOwner } from '../core/identity.js';
import { getPrefix } from '../core/settings.js';
import { aiChat } from '../lib/ai.js';
import { renamedNames } from './x-cmdrename.js';

const FILE = () => inState('ai-commands.json');
const MAX_COMMANDS = 40;
const KINDS = ['prompt', 'text', 'list'];

// names the bot already answers to; a generated command may never take one
const RESERVED = new Set([
  'ai', 'aicommands', 'rename', 'changecommands', 'cmdrename', 'help', 'menu', 'ping', 'alive', 'uptime', 'restart', 'settings', 'details',
  'prefix', 'mode', 'replymode', 'lang', 'usermanual', 'update', 'owner', 'script', 'repo',
  'dl', 'download', 'mp3', 'play', 'ytv', 'video', 'ytdl', 'yt', 'yta', 'youtube', 'pdl', 'pdlzip',
  'twitter', 'tw', 'pinterest', 'pin', 'threads', 'reddit', 'instagram', 'ig', 'tiktok', 'fb',
  'sticker', 's', 'toimg', 'tovid', 'tomp3', 'vv', 'viewonce', 'peek', 'lurk', 'ghost', 'antilink',
  'antispam', 'antisticker', 'kick', 'add', 'promote', 'demote', 'tagall', 'hidetag', 'purge',
  'warn', 'warns', 'resetwarns', 'welcome', 'goodbye', 'schedule', 'nschedule', 'block', 'unblock',
  'gemini', 'scholar', 'scholor', 'photo', 'imagine', 'imagen', 'jin', 'gpt', 'claude', 'grok',
  'deepseek', 'kimi', 'bot', 'ocr', 'readtext', 'tts', 'vn', 'weather', 'define', 'wiki', 'wikipedia',
  'quran', 'sora', 'para', 'muslim', 'bukhari', 'prayertimes', 'pts', 'search', 'quransearch',
  'hadeessearch', 'islamsearch', 'qs', 'hs', 'is', 'religion', 'verse', 'psalm', 'saint', 'prayer',
  'coptic', 'psalms', 'gospel', 'book', 'books', 'bible', 'deutero', 'feasts', 'feast', 'quran2',
  'mushaf', 'send', 'test', 'list', 'on', 'off', 'show', 'del', 'delete', 'reset',
  'دين', 'اية', 'مزمور', 'قديس', 'صلاة', 'قبطي', 'مزامير', 'انجيل', 'سفر', 'اعياد', 'أعياد', 'عيد',
  'قانونيه', 'قانونية', 'قرآن', 'مصحف', 'مساعدة', 'القائمة', 'لغة', 'ملصق', 'فيديو', 'تشغيل',
]);

const send = (sock, chat, msg, text) => sock.sendMessage(chat, { text }, { quoted: msg });

// ── storage (one file per session) ─────────────────────────────────────────
function load() {
  try {
    const raw = JSON.parse(fs.readFileSync(FILE(), 'utf8'));
    return { on: raw.on !== false, commands: raw.commands && typeof raw.commands === 'object' ? raw.commands : {} };
  } catch {
    return { on: true, commands: {} };
  }
}

function save(db) {
  try {
    fs.mkdirSync(path.dirname(FILE()), { recursive: true });
    fs.writeFileSync(FILE(), JSON.stringify(db, null, 1));
    return true;
  } catch (e) {
    console.error('[ai-commands] save failed:', e.message);
    return false;
  }
}

// ── names ──────────────────────────────────────────────────────────────────
const normalizeVerb = (v) => String(v || '').trim().replace(/^[.!/]/, '').replace(/\s+/g, '').toLowerCase();
const VALID_VERB = /^[\p{L}\p{N}_]{2,24}$/u;

function findSpec(db, name) {
  const key = normalizeVerb(name);
  if (!key) return null;
  for (const spec of Object.values(db.commands)) {
    if (spec.verb === key) return spec;
    if ((spec.aliases || []).includes(key)) return spec;
  }
  return null;
}

function takenNames(db, skipVerb = null) {
  const taken = new Set(RESERVED);
  try { for (const n of renamedNames()) taken.add(n); } catch {}   // .rename holds these
  for (const spec of Object.values(db.commands)) {
    if (spec.verb === skipVerb) continue;
    taken.add(spec.verb);
    for (const a of spec.aliases || []) taken.add(a);
  }
  return taken;
}

// ── the spec the AI has to fill ────────────────────────────────────────────
const SYSTEM_PROMPT = `أنت تبني "أوامر AI" لبوت واتساب اسمه 𝐔𝐀𝟎𝟕. المستخدم يكتب طلبه بالعامية أو بالفصحى، وأنت تحوّله إلى أمر واحد صغير.

أرجع JSON فقط، بدون أي شرح وبدون علامات كود، بالشكل ده:
{"verb":"...","aliases":["..."],"title":"...","kind":"prompt|text|list","prompt":"...","text":"...","items":["..."],"description":"...","usage":"..."}

القواعد:
- "verb": اللي المستخدم يكتبه بعد النقطة. حروف/أرقام فقط، من 2 إلى 20 حرفًا، بدون مسافات وبدون نقطة. اختار كلمة عربية قصيرة، وحط اسم أو اتنين كمان في "aliases".
- kind = "prompt": البوت يبعت "prompt" للموديل ومعاها اللي المستخدم كتبه بعد الأمر. استخدمها لما الرد لازم يتولّد: شرح، كتابة، ترجمة، تلخيص، تحليل، حساب، رأي، أسئلة عن نص.
- kind = "text": رد ثابت ما بيتغيرش. استخدم {args} مكان كلام المستخدم و{name} مكان اسمه. استخدمها للترحيب، قائمة ثابتة، تعليمات، معلومات ثابتة.
- kind = "list": مجموعة عناصر ثابتة يتم اختيار واحد منها عشوائيًا كل مرة (نكت، نصائح، اقتباسات، أذكار). من 5 إلى 30 عنصرًا قصيرًا.
- كل اللي المستخدم هيقرأه يكون بنفس لغته: لو الطلب عربي، كل النصوص عربية.
- متخترعش أرقام تليفون ولا لينكات ولا أسعار ولا معلومات عن أشخاص. لو الطلب محتاج معلومة متغيرة، اختار "prompt" واكتب في الـ prompt إنه يجاوب بس لو متأكد ويقول إنه مش متأكد لو مش عارف.
- "title" قصير (أقل من 40 حرفًا)، و"description" سطر واحد، و"usage" مثال واحد زي ".نكته".
- لو الطلب مش واضح كفاية، اختار أقرب أمر مفيد بدل ما ترفض.`;

function extractJson(text) {
  const raw = String(text || '').replace(/```(?:json)?/gi, '').trim();
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try { return JSON.parse(raw.slice(start, end + 1)); } catch { return null; }
}

/** Validate what the AI returned. Only the fields below survive — nothing is executed. */
export function validateSpec(raw, db = { commands: {} }, skipVerb = null) {
  if (!raw || typeof raw !== 'object') return { ok: false, error: 'الرد مش JSON مفهوم' };

  const verb = normalizeVerb(raw.verb);
  if (!VALID_VERB.test(verb)) return { ok: false, error: 'اسم الأمر غير صالح' };
  const taken = takenNames(db, skipVerb);
  if (taken.has(verb)) return { ok: false, error: `الاسم *${verb}* مستخدم بالفعل` };

  const aliases = [];
  for (const a of Array.isArray(raw.aliases) ? raw.aliases : []) {
    const key = normalizeVerb(a);
    if (!VALID_VERB.test(key) || taken.has(key) || aliases.includes(key) || key === verb) continue;
    aliases.push(key);
    if (aliases.length >= 3) break;
  }

  const kind = KINDS.includes(raw.kind) ? raw.kind : null;
  if (!kind) return { ok: false, error: 'نوع الأمر غير معروف' };

  const clip = (v, n) => String(v ?? '').trim().slice(0, n);
  const spec = {
    verb,
    aliases,
    title: clip(raw.title, 60) || verb,
    kind,
    description: clip(raw.description, 200),
    usage: clip(raw.usage, 60),
    enabled: true,
    createdAt: new Date().toISOString(),
  };

  if (kind === 'prompt') {
    const prompt = clip(raw.prompt, 1200);
    if (prompt.length < 10) return { ok: false, error: 'التعليمات اللي هتتبعت للموديل قصيرة جدًا' };
    spec.prompt = prompt;
  } else if (kind === 'text') {
    const text = clip(raw.text, 1500);
    if (text.length < 2) return { ok: false, error: 'نص الرد فاضي' };
    spec.text = text;
  } else {
    const items = (Array.isArray(raw.items) ? raw.items : [])
      .map((x) => clip(x, 300))
      .filter((x) => x.length > 1)
      .slice(0, 40);
    if (items.length < 3) return { ok: false, error: 'محتاج 3 عناصر على الأقل' };
    spec.items = items;
  }
  return { ok: true, spec };
}

// ── running a generated command ────────────────────────────────────────────
const fill = (template, args, msg) => String(template)
  .replace(/\{args\}/g, args.join(' ').trim())
  .replace(/\{name\}/g, String(msg?.pushName || '').trim());

export async function runAiCommand(sock, chat, msg, verb, args = []) {
  const db = load();
  if (!db.on) return false;
  const spec = findSpec(db, verb);
  if (!spec || !spec.enabled) return false;

  const words = (args || []).filter((w) => w !== '');
  try {
    if (spec.kind === 'prompt') {
      const asked = words.join(' ').trim();
      const { text } = await aiChat([
        { role: 'system', content: spec.prompt },
        { role: 'user', content: asked || 'نفّذ الأمر.' },
      ], { maxTokens: 800 });
      await send(sock, chat, msg, `🤖 *${spec.title}*\n\n${String(text).trim()}`);
    } else if (spec.kind === 'text') {
      await send(sock, chat, msg, fill(spec.text, words, msg));
    } else {
      const item = spec.items[Math.floor(Math.random() * spec.items.length)];
      await send(sock, chat, msg, `🎲 *${spec.title}*\n\n${item}`);
    }
  } catch (e) {
    console.error('[ai-command]', spec.verb, e.message);
    await send(sock, chat, msg, `⚠️ *${spec.title}* — حصلت مشكلة: ${String(e.message || e).slice(0, 160)}`).catch(() => {});
  }
  return true;
}

// ── the .ai command ────────────────────────────────────────────────────────
function listText(db, prefix) {
  const all = Object.values(db.commands);
  if (!all.length) {
    return [
      '🤖 *أوامر AI*',
      '',
      'مفيش أوامر لسه. اكتب اللي انت عايزه وهيتبني لك:',
      `*${prefix}ai* أمر يجيبلي آية من الإنجيل عن الرجاء`,
      `*${prefix}ai* أمر يقولي نكتة جديدة كل مرة`,
    ].join('\n');
  }
  return [
    '🤖 *أوامر AI* — ' + (db.on ? 'مفعّلة ✅' : 'متوقفة ⛔'),
    '',
    all.map((s) => `${s.enabled ? '✅' : '⛔'} *${prefix}${s.verb}* — ${s.title}`).join('\n'),
    '',
    `للتشغيل/الإيقاف: *${prefix}ai off ${all[0].verb}* · *${prefix}ai on ${all[0].verb}*`,
    `للحذف: *${prefix}ai del ${all[0].verb}*`,
  ].join('\n');
}

function helpText(prefix, db) {
  return [
    '🤖 *أوامر AI*',
    '',
    `اكتب اللي انت عايزه بالعربي وهيتبني أمر جاهز:`,
    `*${prefix}ai* أمر يشرحلي أي آية قرآنية أبعتها`,
    `*${prefix}ai* أمر يترجم أي كلام إنجليزي لعربي`,
    '',
    '*الإدارة*',
    `${prefix}ai list — الأوامر الموجودة`,
    `${prefix}ai off <اسم> · ${prefix}ai on <اسم> — تشغيل/إيقاف أمر`,
    `${prefix}ai show <اسم> — تفاصيل أمر`,
    `${prefix}ai del <اسم> — حذف أمر`,
    `${prefix}ai off · ${prefix}ai on — إيقاف/تشغيل الميزة كلها`,
    '',
    `الحالة: *${db.on ? 'مفعّلة ✅' : 'متوقفة ⛔'}*`,
  ].join('\n');
}

export async function aiCommand(sock, chat, msg, args = []) {
  const from = msg.key.participant || msg.key.remoteJid;
  if (!msg.key.fromMe && !isOwner(from)) {
    return send(sock, chat, msg, '⛔ الأوامر دي للمالك بس.');
  }

  const prefix = getPrefix();
  const db = load();
  const words = (args || []).filter((w) => w !== '');
  const action = normalizeVerb(words[0] || '');
  const rest = words.slice(1);

  // no request at all → the list, or the help when there is nothing yet
  if (!words.length) {
    return send(sock, chat, msg, Object.keys(db.commands).length ? listText(db, prefix) : helpText(prefix, db));
  }

  if (action === 'help' || action === 'مساعدة') return send(sock, chat, msg, helpText(prefix, db));

  if (action === 'list') return send(sock, chat, msg, listText(db, prefix));

  if (action === 'on' || action === 'off') {
    const want = action === 'on';
    if (!rest.length) {
      db.on = want;
      if (!save(db)) return send(sock, chat, msg, '⚠️ مش قادر أحفظ الإعداد.');
      return send(sock, chat, msg, want
        ? '✅ *أوامر AI اتفعّلت* — كل الأوامر المحفوظة هتشتغل تاني.'
        : '⛔ *أوامر AI اتوقفت* — الأوامر المحفوظة مش هترد لحد ما تشغّلها.');
    }
    const spec = findSpec(db, rest[0]);
    if (!spec) return send(sock, chat, msg, `⚠️ مفيش أمر بالاسم *${rest[0]}*. *${prefix}ai list* يعرضهم.`);
    spec.enabled = want;
    if (!save(db)) return send(sock, chat, msg, '⚠️ مش قادر أحفظ التغيير.');
    return send(sock, chat, msg, want
      ? `✅ *${prefix}${spec.verb}* شغال تاني.`
      : `⛔ *${prefix}${spec.verb}* اتوقف. شغّله بـ *${prefix}ai on ${spec.verb}*.`);
  }

  if (action === 'show') {
    const spec = rest.length ? findSpec(db, rest[0]) : null;
    if (!spec) return send(sock, chat, msg, `⚠️ مفيش أمر بالاسم *${rest.join(' ') || '—'}*.`);
    const body = spec.kind === 'prompt' ? spec.prompt : spec.kind === 'text' ? spec.text : (spec.items || []).slice(0, 5).join(' · ') + ' …';
    return send(sock, chat, msg, [
      `🤖 *${prefix}${spec.verb}* — ${spec.title}`,
      spec.aliases.length ? `أسماء تانية: ${spec.aliases.map((a) => `${prefix}${a}`).join(' · ')}` : '',
      `النوع: ${spec.kind === 'prompt' ? 'رد بالذكاء الاصطناعي' : spec.kind === 'text' ? 'رد ثابت' : 'اختيار عشوائي'}`,
      `الحالة: ${spec.enabled ? 'شغال ✅' : 'متوقف ⛔'}`,
      spec.description ? `\n${spec.description}` : '',
      `\n${body}`,
    ].filter(Boolean).join('\n'));
  }

  if (action === 'del' || action === 'delete') {
    const spec = rest.length ? findSpec(db, rest[0]) : null;
    if (!spec) return send(sock, chat, msg, `⚠️ مفيش أمر بالاسم *${rest.join(' ') || '—'}*.`);
    delete db.commands[spec.verb];
    if (!save(db)) return send(sock, chat, msg, '⚠️ مش قادر أحفظ الحذف.');
    return send(sock, chat, msg, `🗑️ *${prefix}${spec.verb}* اتحذف.`);
  }

  // anything else is a request: build a command out of it
  const request = words.join(' ').trim();
  if (Object.keys(db.commands).length >= MAX_COMMANDS) {
    return send(sock, chat, msg, `⚠️ وصلت للحد الأقصى (${MAX_COMMANDS} أمر). احذف أمر قديم الأول.`);
  }
  if (request.length < 4) {
    return send(sock, chat, msg, `اكتب اللي انت عايزه بعد الأمر، مثل: *${prefix}ai أمر يقولي نصيحة كل يوم*`);
  }

  await send(sock, chat, msg, '🧠 بفهم طلبك وبهيّئ الأمر…');

  let spec = null;
  try {
    const { text } = await aiChat([
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: `الطلب: ${request}\n\nالأسماء المحجوزة اللي ممنوعة: ${[...RESERVED].slice(0, 80).join(', ')}` },
    ], { maxTokens: 700 });
    const parsed = extractJson(text);
    const result = validateSpec(parsed, db);
    if (!result.ok) {
      return send(sock, chat, msg, `⚠️ مش قدرت أبني الأمر: ${result.error}.\nجرّب تكتب الطلب بشكل أوضح.`);
    }
    spec = result.spec;
  } catch (e) {
    return send(sock, chat, msg, `⚠️ الذكاء الاصطناعي مش متاح دلوقتي (${String(e.message || e).slice(0, 120)}).\nجرّب تاني بعد شوية.`);
  }

  db.commands[spec.verb] = spec;
  if (!save(db)) return send(sock, chat, msg, '⚠️ مش قادر أحفظ الأمر.');
  if (!db.on) db.on = true;

  const how = spec.kind === 'prompt'
    ? `اكتب *${prefix}${spec.verb}* ومعاها سؤالك.`
    : `اكتب *${prefix}${spec.verb}*.`;
  return send(sock, chat, msg, [
    '✅ *الأمر جاهز*',
    '',
    `*${prefix}${spec.verb}* — ${spec.title}`,
    spec.aliases.length ? `أسماء تانية: ${spec.aliases.map((a) => `${prefix}${a}`).join(' · ')}` : '',
    spec.description ? `\n${spec.description}` : '',
    '',
    how,
    `للإيقاف: *${prefix}ai off ${spec.verb}* · للحذف: *${prefix}ai del ${spec.verb}*`,
  ].filter(Boolean).join('\n'));
}
