// ─────────────────────────────────────────────
//  𝐔𝐀𝟎𝟕 · modules/x-addnumber.js
//  .addnumber — add another WhatsApp number to this bot. The owner's own option:
//  nobody else sees it in the menus and nobody else can run it.
//
//  .addnumber                 the numbers this bot runs, and how to add one
//  .addnumber list            the same list
//  .addnumber <number>        start a new session for that number; the pairing
//                             code is sent to your own chat, never to the chat
//                             you typed the command in
//  .addnumber del <session>   remove a session (same as .delsession)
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

export async function addnumberCommand(sock, chat, msg, args = []) {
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
    `*.addnumber <الرقم>* (أو *.addsession*) — يضيف رقم جديد بكود ربط`,
    `*.addnumber list* — الأرقام اللي البوت شغال بيها`,
    `*.addnumber del <الاسم>* — يشيل رقم`,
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
      `ضيف رقم: *${p}addnumber 2010xxxxxxxx*`,
    ].join('\n'));
  }

  // delete → the existing session command already does the safe teardown
  if (first === 'del' || first === 'delete' || first === 'مسح' || first === 'حذف') {
    const id = (words[1] || '').trim();
    if (!id) return say(`اكتب اسم الجلسة.\n\n${pretty(sessionList())}`);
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
        console.error('[addnumber] sending the code failed:', e?.message);
      }),
      onPairFail: (err) => {
        say(`❌ مقدرتش أجيب كود ربط لـ +${number}: ${err?.message || err}\n\nجرّب تاني، و لو فضلت: \`.addnumber del ${id}\` و بعدها ضيفه من جديد.`);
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
