// ─────────────────────────────────────────────
//  𝐔𝐀𝟎𝟕 · modules/x-cmdrename.js
//  .rename / .changecommands — give a built-in command another name.
//
//  .rename                      the current state + every changed name
//  .rename list                 the same list
//  .rename <old> <new>          call .<old> .<new> from now on
//  .rename reset <old>          that one goes back to its own name
//  .rename reset                all of them go back
//  .rename off                  every command answers to its original name again
//                                (the changes are kept, just switched off)
//  .rename on                   the new names come back
//
//  Only the name changes: the command itself, its arguments and its behaviour are
//  untouched, and .rename off always brings the original back. .ai never touches
//  these — AI Commands only add their own commands.
// ─────────────────────────────────────────────
import fs from 'node:fs';
import { inState } from '../core/paths.js';
import { getSetting, setSetting, getPrefix } from '../core/settings.js';

const MAX_LEN = 24;
const VERB_RE = /^[\p{L}\p{N}_]+$/u;

// never renamable: the command that undoes renames, and the way the bot updates itself
const PROTECTED = new Set(['rename', 'changecommands', 'cmdrename', 'تسميه', 'تسمية', 'update']);
// words the rename command itself uses
const CONTROL = new Set(['on', 'off', 'list', 'reset', 'all', 'تشغيل', 'ايقاف', 'إيقاف', 'قائمه', 'قائمة', 'مسح', 'الغاء', 'إلغاء']);

const store = () => {
  const v = getSetting('cmdRenames');
  return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
};
const switchOn = () => getSetting('cmdRenameOn') !== false;   // on unless the owner turned it off

/** true while the new names are the ones the bot answers to */
export function renameEnabled() { return switchOn(); }

/** { original: newName } for the names in force right now (empty while switched off) */
export function activeRenames() { return switchOn() ? store() : {}; }

/** the original verb behind a new name, or null */
export function renamedVerb(verb) {
  if (!switchOn()) return null;
  const v = String(verb || '').toLowerCase();
  if (!v) return null;
  for (const [original, renamed] of Object.entries(store())) {
    if (String(renamed).toLowerCase() === v) return original;
  }
  return null;
}

/** the new name a command was moved to, while the new names are in force */
export function renamedAwayTo(verb) {
  if (!switchOn()) return null;
  return store()[String(verb || '').toLowerCase()] || null;
}

/** every new name a rename holds, switched on or not — a reserved name either way */
export function renamedNames() {
  return Object.values(store()).map((n) => String(n).toLowerCase());
}

/** true when the name belongs to a rename, switched on or not */
export function isRenamedName(name) {
  return renamedNames().includes(String(name || '').toLowerCase());
}

/** the name a command currently answers to */
export function displayVerb(verb) {
  if (!switchOn()) return verb;
  return store()[verb] || verb;
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** rewrite `.old` → `.new` in a text meant for the user (details, help menus) */
export function applyRenames(text) {
  if (!text || !switchOn()) return text;
  let out = String(text);
  for (const [original, renamed] of Object.entries(store())) {
    if (!original || !renamed) continue;
    const re = new RegExp(`\\.${esc(original)}(?![\\p{L}\\p{N}_])`, 'gu');
    out = out.replace(re, `.${renamed}`);
  }
  return out;
}

/** every verb the bot knows about: the details registry, the help menu, the religious set */
async function knownVerbs() {
  const known = new Set();
  try {
    const { getCommandDetails } = await import('./details.js');
    for (const k of Object.keys(getCommandDetails())) known.add(String(k).toLowerCase());
  } catch {}
  try {
    const { REGISTRY } = await import('./help.js');
    for (const group of REGISTRY || []) {
      for (const entry of group.commands || []) {
        const m = String(entry).trim().match(/^[./]?([\p{L}\p{N}_]+)/u);
        if (m) known.add(m[1].toLowerCase());
      }
    }
  } catch {}
  try {
    const { RELIGION_COMMANDS } = await import('./x-christian.js');
    for (const cmd of Object.values(RELIGION_COMMANDS || {})) {
      for (const v of cmd.verbs || []) known.add(String(v).toLowerCase());
    }
  } catch {}
  return known;
}

/** names an AI command already answers to (read from its own store, no import cycle) */
function aiCommandNames() {
  const names = new Set();
  try {
    const raw = fs.readFileSync(inState('ai-commands.json'), 'utf8');
    const db = JSON.parse(raw);
    const specs = Array.isArray(db.commands) ? db.commands : Object.values(db.commands || {});
    for (const spec of specs) {
      if (!spec || typeof spec !== 'object') continue;
      if (spec.verb) names.add(String(spec.verb).toLowerCase());
      for (const a of spec.aliases || []) names.add(String(a).toLowerCase());
    }
  } catch {}
  return names;
}

export async function renameCommand(sock, chat, msg, args = []) {
  const p = getPrefix();
  const words = (args || []).map((x) => String(x));
  const first = (words[0] || '').toLowerCase().replace(/^[./]/, '');
  const second = (words[1] || '').toLowerCase().replace(/^[./]/, '');
  const send = (text) => sock.sendMessage(chat, { text }, { quoted: msg });

  const listText = () => {
    const map = store();
    const entries = Object.entries(map);
    if (!entries.length) return 'مفيش أي أمر متغير اسمه.';
    return entries.map(([o, n]) => `${switchOn() ? '✅' : '⛔'} ${p}${n} — بدل ${p}${o}`).join('\n');
  };

  const status = () => [
    `🔤 *تغيير أسماء الأوامر*`,
    '',
    `الحالة: ${switchOn() ? '✅ شغال — الأوامر بأسمائها الجديدة' : '⛔ متوقف — كل الأوامر بأسمائها الأصلية'}`,
    '',
    listText(),
    '',
    `تغيير اسم: *${p}rename <الأمر القديم> <الاسم الجديد>*`,
    `مثال: *${p}rename quran قرآن*`,
    `إرجاع أمر واحد: *${p}rename reset <الأمر>*`,
    `إرجاع الكل: *${p}rename reset*`,
    `${switchOn() ? 'إيقاف الأسماء الجديدة' : 'تشغيل الأسماء الجديدة'}: *${p}rename ${switchOn() ? 'off' : 'on'}*`,
  ].join('\n');

  // no argument, or "list"
  if (!first || first === 'list' || first === 'قائمة' || first === 'قائمه') return send(status());

  // the master switch
  if (first === 'on' || first === 'تشغيل') {
    if (!Object.keys(store()).length) return send(`مفيش أسماء متغيرة تشغلها.\n\nغيّر اسم الأول: *${p}rename <الأمر> <الاسم الجديد>*`);
    setSetting('cmdRenameOn', true);
    return send(`✅ *الأسماء الجديدة اتفعلت*\n\n${listText()}\n\nللإرجاع: *${p}rename off*`);
  }
  if (first === 'off' || first === 'ايقاف' || first === 'إيقاف') {
    if (!Object.keys(store()).length) return send('مفيش أسماء متغيرة أصلاً.');
    setSetting('cmdRenameOn', false);
    return send(`⛔ *الأسماء رجعت زي الأصل* — كل أمر بيشتغل باسمه القديم.\n\nالأسماء محفوظة، ولما تشغلهم تاني بترجع: *${p}rename on*`);
  }

  // undo
  if (first === 'reset' || first === 'مسح' || first === 'الغاء' || first === 'إلغاء') {
    const map = store();
    if (!second) {
      if (!Object.keys(map).length) return send('مفيش أسماء متغيرة أصلاً.');
      setSetting('cmdRenames', {});
      return send(`✅ *كل الأسماء رجعت زي الأصل.*`);
    }
    if (!map[second]) {
      return send(`مفيش تغيير للاسم *${second}*.\n\n${listText()}`);
    }
    delete map[second];
    setSetting('cmdRenames', map);
    return send(`✅ *${p}${second}* رجع باسمه الأصلي.`);
  }

  // .rename <old> <new>
  const oldVerb = first;
  const newVerb = second;

  if (!newVerb) {
    return send([
      `اكتب الاسم الجديد كمان.`,
      '',
      `مثال: *${p}rename quran قرآن*`,
      `الحالة الحالية: *${p}rename*`,
    ].join('\n'));
  }

  if (CONTROL.has(newVerb)) return send(`❌ *${newVerb}* كلمة محجوزة، اختار اسم تاني.`);
  if (!VERB_RE.test(newVerb)) return send(`❌ الاسم الجديد لازم يكون كلمة واحدة من غير مسافات أو رموز.`);
  if (newVerb.length > MAX_LEN) return send(`❌ الاسم الجديد طويل — خليه ${MAX_LEN} حرف على الأكثر.`);
  if (PROTECTED.has(oldVerb)) return send(`❌ مش ممكن تغيّر اسم *${oldVerb}* — ده اللي بترجع بيه كل الأسماء.`);
  if (newVerb === oldVerb) return send(`الاسم هو هو.`);

  const known = await knownVerbs();
  const map = store();
  const oldIsRenameTarget = Object.values(map).some((n) => String(n).toLowerCase() === oldVerb);
  if (!known.has(oldVerb) && !oldIsRenameTarget && !map[oldVerb]) {
    return send([
      `❓ مش لاقي أمر اسمه *${oldVerb}*.`,
      '',
      `اكتب اسم الأمر زي ما بتكتبه بالظبط بعد النقطة، من غير النقطة.`,
      `لو مش متأكد: *${p}details all* أو *${p}help*`,
    ].join('\n'));
  }

  if (known.has(newVerb)) return send(`❌ *${p}${newVerb}* أمر موجود بالفعل — اختار اسم تاني.`);
  if (Object.values(map).some((n) => String(n).toLowerCase() === newVerb)) return send(`❌ *${p}${newVerb}* مستخدم كاسم لأمر تاني.`);
  if (aiCommandNames().has(newVerb)) return send(`❌ *${p}${newVerb}* اسم أمر من أوامر AI — اختار اسم تاني.`);

  map[oldVerb] = newVerb;
  setSetting('cmdRenames', map);
  if (!switchOn()) setSetting('cmdRenameOn', true);

  return send([
    `✅ *${p}${oldVerb}* بقى *${p}${newVerb}*`,
    '',
    `من دلوقتي اكتب *${p}${newVerb}* وهو هيشتغل زي الأول بالظبط.`,
    `للإرجاع: *${p}rename reset ${oldVerb}*`,
    `أو اقفل كل الأسماء الجديدة: *${p}rename off*`,
  ].join('\n'));
}
