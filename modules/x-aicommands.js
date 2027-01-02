// ─────────────────────────────────────────────
//  𝐔𝐀𝟎𝟕 · modules/x-aicommands.js
//  .ai — tell it what you want, it tells you the command that already does it.
//
//  .ai <الوصف>   the real command: its name, what it does, how to call it
//  .ai           how it works
//
//  It never writes code and never invents a command. Every name it answers with comes from
//  the bot's own catalogue (lib/command-catalog.js — the menu registry plus .details).
//  The description can be Arabic or English: every command has keywords in both.
//  The keyword pass runs first and answers on its own; the AI is asked only when that pass
//  finds nothing clear, and its pick is checked against the same catalogue before it is sent.
//  When nothing fits, it says so. A weak keyword hit is only ever shown as a suggestion,
//  clearly labelled, never as the answer.
//
//  The reply speaks the language of the request: he writes in Arabic and in English, and an
//  English sentence gets an English answer, an Arabic one an Arabic answer. That is read from
//  the request itself (Arabic script or Latin script), never from the bot's .lang setting.
//  Command names are not translated: .getpp stays .getpp in both.
// ─────────────────────────────────────────────
import { isOwner } from '../core/identity.js';
import { getPrefix } from '../core/settings.js';
import { aiChat } from '../lib/ai.js';
import { getCatalog, find, words, promptBlock, usageLine } from '../lib/command-catalog.js';

const STRONG = 6;      // a keyword score that answers without the AI
const WEAK = 3;        // a real keyword hit worth showing as the closest one
const SHORT = 3;       // a request this short, built on a word only one command owns, is clear
const MARGIN = 2;      // how far the winner has to be ahead of the runner-up

const send = (sock, chat, msg, text) => sock.sendMessage(chat, { text }, { quoted: msg });

// ── the language of the reply ─────────────────────────────────
// Arabic script covers the main block plus the extended and presentation blocks he might paste.
const AR_SCRIPT = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/gu;
const LATIN_SCRIPT = /[A-Za-z]/g;

/** 'en' when the request is written in Latin script, 'ar' when it is written in Arabic script.
 *  A request with no letters at all falls back to the bot's own language, Arabic. */
export function detectLang(text) {
  const s = String(text || '');
  const ar = (s.match(AR_SCRIPT) || []).length;
  const en = (s.match(LATIN_SCRIPT) || []).length;
  if (!ar && !en) return 'ar';
  return en > ar ? 'en' : 'ar';
}

// every line .ai says, in both languages. The emoji and the structure stay identical so the
// reply is recognisably the same answer either way; only the words change.
const T = {
  ar: {
    sure: '✅',
    near: '🔸 أقرب أمر موجود:',
    usage: (u) => `📌 الاستخدام: \`${u}\``,
    nearNote: '_ده أقرب أمر في الفهرس، مش متأكد إنه اللي انت عايزه — لو مش هو اكتب تفاصيل أكتر._',
    fallback: 'أمر موجود في البوت',
    noTitle: '❓ *مفيش أمر في البوت بيعمل كده.*',
    noBody: (p) => `اكتب *${p}details all* تشوف كل الأوامر، أو *${p}help* للقائمة.`,
    aiDownNote: '_مقدرتش أسأل الـ AI دلوقتي — ده بحث في فهرس الأوامر بس._',
    srcKeyword: '🔎 من فهرس أوامر البوت',
    srcAi: '🤖 من مطابقة الـ AI على فهرس الأوامر',
    srcAiDown: '🔎 من فهرس أوامر البوت (الـ AI مش متاح دلوقتي)',
    srcAiMiss: '🔎 من فهرس أوامر البوت (الـ AI مالقاش أمر مطابق)',
    ownerOnly: '⛔ الأمر ده للمالك بس.',
  },
  en: {
    sure: '✅',
    near: '🔸 Closest command I have:',
    usage: (u) => `📌 Usage: \`${u}\``,
    nearNote: '_That is the closest command in the catalogue, not a sure match. If it is not the one you want, add more detail._',
    fallback: 'a command the bot has',
    noTitle: '❓ *No command in the bot does that.*',
    noBody: (p) => `Type *${p}details all* to see every command, or *${p}help* for the menu.`,
    aiDownNote: '_I could not reach the AI right now, so this is a search of the command catalogue only._',
    srcKeyword: "🔎 from the bot's command catalogue",
    srcAi: '🤖 from the AI matching the command catalogue',
    srcAiDown: "🔎 from the bot's command catalogue (the AI is not available right now)",
    srcAiMiss: "🔎 from the bot's command catalogue (the AI found no matching command)",
    ownerOnly: '⛔ This command is for the owner only.',
  },
};

/** the lines for one language; anything unexpected falls back to Arabic */
export const texts = (lang) => T[lang] || T.ar;

const SYSTEM = (catalog, lang = 'ar') => `أنت بتدوّر على أمر موجود في بوت واتساب اسمه 𝐔𝐀𝟎𝟕.
تحت فهرس أوامر البوت الحقيقية: اسم الأمر — بيعمل إيه.

شغلك: تشوف وصف المستخدم و تقول هو في أمر في الفهرس بيعمل كده ولا لأ.
الوصف ممكن يكون عربي أو إنجليزي — افهمه زي ما هو مكتوب.

قواعد لازم تلتزم بها:
1. اختار أمر واحد بس، و اسمه يكون مكتوب في الفهرس حرفياً. ممنوع تخترع أمر أو تكتب اسم مش موجود في الفهرس.
2. لو مفيش أمر بيعمل اللي المستخدم عايزه، رجّع found=false. متقربش أي أمر تاني.
3. الرد JSON بس، من غير أي كلام حواليه:
{"found":true,"verb":"getpp","why":"بيجيب صورة بروفايل أي حد"}
{"found":false}
4. ${lang === 'en'
    ? 'المستخدم كتب بالإنجليزي، فـ "why" تكون جملة إنجليزية قصيرة (أقل من 12 كلمة) بتقول الأمر بيعمل إيه.'
    : '"why" جملة عربية قصيرة (أقل من 12 كلمة) بتقول الأمر بيعمل إيه.'}

الفهرس:
${promptBlock(catalog)}`;

function helpText(prefix) {
  const p = prefix || '.';
  return [
    '🤖 *AI — دور على أمر موجود*',
    '',
    'اكتب اللي انت عايزه (عربي أو إنجليزي) و أنا أدوّر في أوامر البوت و أقولك الأمر الجاهز:',
    `*${p}ai عايز أمر يجيب صورة أي حد*`,
    `*${p}ai I want a command that sends me the profile picture of anyone*`,
    '',
    'الرد بيبقى: الأمر + بيعمل إيه + طريقة استخدامه.',
    'لو مفيش أمر بيعمل كده، أقولك مفيش — مش بكتب كود و لا بختار أسماء من عندي.',
  ].join('\n');
}

/** one short line, no code, no backticks */
function cleanLine(text, max = 160) {
  const t = String(text || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[`*_]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

/** the answer for one catalogue entry. `near` means: this is the closest one, not a sure match.
 *  `lang` is the language of the request, and the answer is written in it. */
export function answerText(entry, prefix = '.', { source = '', why = '', near = false, lang = 'ar' } = {}) {
  const p = prefix || '.';
  const t = texts(lang);
  // a "why" in the other language is not used: the catalogue line for this language is better
  const whyLine = cleanLine(why);
  const whyFits = whyLine && detectLang(whyLine) === lang ? whyLine : '';
  const what = whyFits
    || (lang === 'en'
      ? (cleanLine(entry.desc) || entry.title || t.fallback)
      : (entry.ar || cleanLine(entry.desc) || entry.title || t.fallback));
  const usage = usageLine(entry, p);
  const lines = [
    `${near ? t.near : t.sure} *${p}${entry.verb}* — ${what}`,
    t.usage(usage),
  ];
  // a suggestion is never dressed up as the answer
  if (near) lines.push(t.nearNote);
  if (source) lines.push(`_${source}_`);
  return lines.join('\n');
}

function notFoundText(prefix, { aiDown = false, lang = 'ar' } = {}) {
  const p = prefix || '.';
  const t = texts(lang);
  const lines = [t.noTitle, '', t.noBody(p)];
  if (aiDown) lines.push('', t.aiDownNote);
  return lines.join('\n');
}

/**
 * Is the keyword pass sure enough to answer on its own?
 * A real keyword has to match (not just a word shared with a description), the winner has to
 * be clearly ahead of the runner-up, and it has to be either a strong score or a short request
 * built on a word only this command owns ("avatar", "weather alexandria").
 */
export function isConfident(best, second, request) {
  if (!best || !best.keyHit) return false;
  if (best.score - (second?.score || 0) < MARGIN) return false;
  if (best.score >= STRONG) return true;
  return !!best.ownWord && words(request).length <= SHORT;
}

/** the entry an AI reply points at, or null. A name that is not in the catalogue is dropped. */
export function pickFromAi(raw, catalog) {
  const text = String(raw || '').trim();
  let data = null;
  const braces = text.match(/\{[\s\S]*\}/);
  if (braces) { try { data = JSON.parse(braces[0]); } catch { /* not JSON */ } }

  if (data && data.found === false) return { found: false };

  const asked = data ? String(data.verb || '').trim().toLowerCase().replace(/^[./]/, '') : '';
  if (asked) {
    const direct = catalog.byVerb.get(asked);
    if (direct) return { found: true, entry: direct, why: data.why };
    // a near-miss spelling of a real verb is still that verb
    const close = [...catalog.byVerb.keys()].filter((v) => v.length >= 4 && (v.startsWith(asked) || asked.startsWith(v)));
    if (close.length === 1) return { found: true, entry: catalog.byVerb.get(close[0]), why: data.why };
    return { found: false };       // a name that does not exist is never shown
  }

  if (data) return null;           // found:true with no usable verb → treat as no answer

  // no JSON at all: accept only a name the catalogue really has
  const known = (text.toLowerCase().match(/[a-z0-9_]{3,}/g) || []).find((w) => catalog.byVerb.has(w));
  if (known) return { found: true, entry: catalog.byVerb.get(known), why: '' };
  if (/found"?\s*:\s*false/i.test(text)) return { found: false };
  return null;
}

/** `ask` is the AI call; a test hands in its own so the second pass can be checked offline. */
export async function aiCommand(sock, chat, msg, args = [], { ask = aiChat } = {}) {
  const from = msg.key.participant || msg.key.remoteJid;
  const prefix = getPrefix();
  const request = (args || []).filter((w) => w !== '').join(' ').trim();
  // the reply speaks the language the request was written in
  const lang = detectLang(request);
  const t = texts(lang);

  if (!msg.key.fromMe && !isOwner(from)) {
    return send(sock, chat, msg, t.ownerOnly);
  }

  if (!request || /^(help|مساعدة|شرح)$/i.test(request)) {
    return send(sock, chat, msg, helpText(prefix));
  }

  const catalog = await getCatalog();
  const hits = find(request, catalog);
  const best = hits[0] || null;
  const second = hits[1] || null;

  // 1) the keyword pass is sure enough → answer from the catalogue, no AI needed
  if (isConfident(best, second, request)) {
    return send(sock, chat, msg, answerText(best.entry, prefix, { source: t.srcKeyword, lang }));
  }

  // 2) let the AI read the same catalogue and pick, if it can be reached
  let pick = null;
  let aiDown = false;
  try {
    const res = await ask([
      { role: 'system', content: SYSTEM(catalog, lang) },
      { role: 'user', content: `الوصف: ${request}` },
    ], { maxTokens: 200 });
    pick = pickFromAi(typeof res === 'string' ? res : (res?.text || ''), catalog);
  } catch (e) {
    aiDown = true;
  }

  if (pick?.found) {
    return send(sock, chat, msg, answerText(pick.entry, prefix, {
      source: t.srcAi,
      why: pick.why,
      lang,
    }));
  }
  if (pick && pick.found === false) {
    return send(sock, chat, msg, notFoundText(prefix, { lang }));
  }

  // 3) no answer from the AI: a real keyword hit is still worth naming — as a suggestion
  if (best && best.keyHit && best.score >= WEAK) {
    return send(sock, chat, msg, answerText(best.entry, prefix, {
      source: aiDown ? t.srcAiDown : t.srcAiMiss,
      near: true,
      lang,
    }));
  }

  return send(sock, chat, msg, notFoundText(prefix, { aiDown, lang }));
}
