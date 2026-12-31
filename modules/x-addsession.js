// ─────────────────────────────────────────────
//  𝐔𝐀𝟎𝟕 · modules/x-addsession.js
//  .addsession — add another WhatsApp number to this bot. The owner's own option:
//  nobody else sees it in the menus and nobody else can run it.
//
//  .addsession                the numbers this bot runs, and how to add one
//  .addsession list           the same list
//  .addsession <number>       start a new session for that number; the pairing
//                             code is sent to your own chat, never to the chat
//                             you typed the command in
//  .addsession del <session>  remove a session (same as .delsession)
//
//  Everything is gated on the owner. A non-owner gets no answer at all — not
//  even "owner only" — so the command never shows up as something to try.
// ─────────────────────────────────────────────
import { isOwner } from '../core/identity.js';
import { currentSession, bindToSession } from '../core/context.js';
import { sendInteractive, createCtaCopy } from '../lib/buttons.js';

const host = () => globalThis.__aljinHost || null;
const digits = (s) => String(s || '').replace(/\D/g, '');

/** the bot's own number as a chat we can send to — the owner's "you" chat */
function selfChat(sock) {
  const raw = sock?.user?.id;
  if (!raw) return null;
  return String(raw).replace(/:\d+/, '');
}

/** the sessions this bot runs, with their numbers when known */
function sessionList() {
  const live = host()?.listSessions?.() || [];
  return live.map((s) => ({
    id: s.id,
    number: s.number || null,
    online: !!s.online,
  }));
}

function pretty(list) {
  if (!list.length) return '_مفيش أرقام مسجلة لسه._';
  return list.map((s) => {
    const num = s.number ? `+${s.number}` : 'رقم مش معروف';
    return `• \`${s.id}\` — ${num}${s.online ? ' ✅' : ' ⏳'}`;
  }).join('\n');
}

/**
 * A session id (sess2) or the phone number it runs (2010…), both accepted:
 * the number is matched against what listSessions() reports.
 */
function resolveSession(list, raw) {
  const wanted = String(raw || '').trim().replace(/^[.@+]/, '');
  if (!wanted) return null;
  const byId = list.find((s) => s.id.toLowerCase() === wanted.toLowerCase());
  if (byId) return byId.id;

  const num = digits(wanted);
  if (num.length < 7) return null;
  const byNumber = list.find((s) => {
    if (!s.number) return false;
    const have = String(s.number);
    return have === num || (num.length >= 9 && have.endsWith(num)) || (have.length >= 9 && num.endsWith(have));
  });
  return byNumber ? byNumber.id : null;
}

/** the next free session id (sess2, sess3 …) */
function nextSessionId() {
  const used = new Set((host()?.listSessions?.() || []).map((s) => s.id));
  let n = 1;
  for (const id of used) {
    const m = /^sess(\d+)$/.exec(id);
    if (m) n = Math.max(n, parseInt(m[1], 10));
  }
  do { n += 1; } while (used.has(`sess${n}`));
  return `sess${n}`;
}

export async function addsessionCommand(sock, chat, msg, args = []) {
  const from = msg.key?.participant || msg.key?.remoteJid;
  // not the owner: no answer, no hint that this command exists
  if (!msg.key?.fromMe && !isOwner(from)) return;

  const p = '.';
  const words = (args || []).map((x) => String(x));
  const first = (words[0] || '').toLowerCase().replace(/^[./]/, '');
  const say = (text) => sock.sendMessage(chat, { text }, { quoted: msg }).catch(() => {});

  const usage = [
    `📱 *إضافة رقم للبوت*`,
    '',
    `*.addsession <الرقم>* — يضيف رقم جديد بكود ربط`,
    `*.addsession list* — الأرقام اللي البوت شغال بيها`,
    `*.addsession del <الاسم أو الرقم>* — يشيل رقم`,
    '',
    'الأمر ده ليك انت بس — مش بيظهر لحد تاني و لا بيشتغل معاه.',
  ].join('\n');

  // list
  if (!first || first === 'list' || first === 'قائمة' || first === 'قائمه') {
    return say([
      `📱 *أرقام البوت*`,
      '',
      pretty(sessionList()),
      '',
      `ضيف رقم: *${p}addsession 2010xxxxxxxx*`,
    ].join('\n'));
  }

  // delete → the existing session command already does the safe teardown
  if (first === 'del' || first === 'delete' || first === 'مسح' || first === 'حذف') {
    const raw = (words[1] || '').trim();
    if (!raw) return say(`اكتب اسم الجلسة أو الرقم.\n\n${pretty(sessionList())}`);
    const list = sessionList();
    const id = resolveSession(list, raw);
    if (!id) {
      return say(`❓ مفيش جلسة بالاسم أو الرقم *${raw}*.\n\n${pretty(list)}`);
    }
    const { delsessionCommand } = await import('./owner.js');
    return delsessionCommand(sock, chat, msg, [id]);
  }

  // a Session ID (not a phone number) is imported by the older .addsession path
  if (!/^\d+$/.test(first)) {
    const { addsessionCommand } = await import('./owner.js');
    return addsessionCommand(sock, chat, msg, words);
  }

  // add
  const number = digits(first);
  if (number.length < 10 || number.length > 15) {
    return say(`❌ رقم غير صحيح.\n\n${usage}`);
  }
  if (!host()) {
    return say('⚠️ مفيش runtime بيستضيف الجلسات في النسخة دي — استخدم `.addsession` من الجلسة الرئيسية.');
  }

  const existing = sessionList().find((s) => s.number === number);
  if (existing) {
    return say(`ℹ️ الرقم ده مضاف بالفعل في \`${existing.id}\`.`);
  }

  const id = nextSessionId();
  const dm = selfChat(sock);
  const target = dm || chat;

  const deliver = async (code) => {
    const body = `🔑 *كود ربط +${number}* (جلسة \`${id}\`)\n\n\`\`\`${code}\`\`\`\n\nمن واتساب: Linked devices → Link with phone number.`;
    try {
      await sendInteractive(sock, target, {
        body,
        footer: 'Provided by 𝐔𝐀𝟎𝟕',
        buttons: [createCtaCopy('📋 Copy Code', code)],
      }, { quoted: target === chat ? msg : undefined, forceButtons: true });
    } catch {
      await sock.sendMessage(target, { text: `🔑 كود ربط +${number} (${id}): ${code}` }).catch(() => {});
    }
  };

  try {
    const sendCode = bindToSession(currentSession(), async (code) => { await deliver(code); });
    await host().startSession(id, number, {
      onPairCode: (code) => sendCode(code).catch((e) => {
        console.error('[addsession] sending the code failed:', e?.message);
      }),
      onPairFail: (err) => {
        say(`❌ مقدرتش أجيب كود ربط لـ +${number}: ${err?.message || err}\n\nجرّب تاني، و لو فضلت: \`.addsession del ${id}\` و بعدها ضيفه من جديد.`);
      },
    });
    await say([
      `✅ *اتضاف رقم جديد* — جلسة \`${id}\``,
      '',
      dm ? 'كود الربط اتبعتلك في الشات الخاص بيك، مش هنا.' : 'كود الربط جاي في الرسالة الجاية.',
      'من واتساب: Linked devices → Link with phone number.',
    ].join('\n'));
  } catch (e) {
    await say(`⚠️ مقدرتش أبدأ الجلسة: ${e?.message || e}`);
  }
}
