// ─────────────────────────────────────────────
//  𝐔𝐀𝟎𝟕 · modules/x-quran.js
//  The Quran side of the document commands, next to the verse lookup that
//  modules/islamic.js already had (which stays untouched):
//
//  .quran                     list of the 114 surahs
//  .quran <1-114 | name>      that surah as a text document   (.quran 36 · .quran يس)
//  .quran <name|number> <ayah> · .quran 2:255                 verse lookup (islamic.js)
//  .quran all · .mushaf       the whole Quran as a text document
//
//  Text: assets/quran/quran.json — Uthmani text (Tanzil), 114 surahs, no network.
//  Built by scripts/build-christian-data.mjs.
// ─────────────────────────────────────────────
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { quranCommand } from './islamic.js';

const DATA = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'quran', 'quran.json');

let cached = null;
function mushaf() {
  if (!cached) cached = JSON.parse(fs.readFileSync(DATA, 'utf8'));
  return cached;
}

const send = (sock, chat, msg, text) => sock.sendMessage(chat, { text }, { quoted: msg });

const asciiDigits = (v) => String(v)
  .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
  .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0));

const normalizeAr = (v) => String(v)
  .replace(/[\u064B-\u0652\u0670\u0640\u06D6-\u06ED]/g, '')
  .replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627')
  .replace(/\u0649/g, '\u064A')
  .replace(/\u0629/g, '\u0647')
  .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
  .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0))
  .replace(/[^\p{L}\p{N}]/gu, '')
  .toLowerCase();

// names people type that are not the surah's own title
const SURAH_ALIASES = {
  الاسراء: 17, بنياسرائيل: 17, سبحان: 17,
  الشرح: 94, الانشراح: 94, اللهب: 111, براءه: 9, المؤمن: 40,
  الدهر: 76, الانسان: 76, التوبه: 9, النبأ: 78,
};

let indexCache = null;
function surahIndex() {
  if (indexCache) return indexCache;
  const map = new Map();
  const put = (key, nr) => {
    const k = normalizeAr(key);
    if (!k) return;
    if (!map.has(k)) map.set(k, nr);
    const bare = k.replace(/^سوره/, '').replace(/^ال/, '');
    if (bare && !map.has(bare)) map.set(bare, nr);
  };
  for (const surah of mushaf().surahs) {
    put(String(surah.number), surah.number);
    put(surah.name, surah.number);
    put(surah.englishName, surah.number);
  }
  for (const [alias, nr] of Object.entries(SURAH_ALIASES)) put(alias, nr);
  indexCache = map;
  return map;
}

function surahByName(name) {
  const key = normalizeAr(name);
  if (!key) return null;
  return surahIndex().get(key) || surahIndex().get(key.replace(/^سوره/, '').replace(/^ال/, '')) || null;
}

const surahByNumber = (n) => mushaf().surahs.find((s) => s.number === n) || null;

function surahListText(prefix = '.', notice = '') {
  const all = mushaf().surahs;
  return [
    '📖 *سور القرآن الكريم* — 114 سورة',
    '_الرسم العثماني_',
    '',
    notice ? `${notice}\n` : '',
    all.map((s) => `${s.number}. ${s.name}`).join('\n'),
    '',
    `للتحميل: *${prefix}quran 36* أو *${prefix}quran يس*`,
    `المصحف كاملًا: *${prefix}mushaf*`,
  ].filter((l) => l !== '').join('\n');
}

/** 'سُورَةُ يسٓ' → 'يس' for the file name. */
const cleanName = (name) => String(name)
  .replace(/^سُورَةُ\s*/, '')
  .replace(/[\u064B-\u0652\u0670\u06D6-\u06ED]/g, '')
  .replace(/\u0671/g, 'ا')
  .trim();

function surahDocument(surah) {
  const lines = [surah.name, 'القرآن الكريم — الرسم العثماني', ''];
  surah.ayahs.forEach((ayah, i) => lines.push(`${i + 1}. ${ayah}`));
  return Buffer.from(`\uFEFF${lines.join('\r\n')}`, 'utf8');
}

async function sendSurah(sock, chat, msg, surah) {
  return sock.sendMessage(chat, {
    document: surahDocument(surah),
    mimetype: 'text/plain',
    fileName: `${cleanName(surah.name)} - الرسم العثماني.txt`,
    caption: `📖 *${surah.name}*\n_القرآن الكريم — الرسم العثماني_`,
  }, { quoted: msg });
}

/** The whole mushaf as one document. */
export async function mushafCommand(sock, chat, msg) {
  const { surahs } = mushaf();
  const lines = ['القرآن الكريم', 'الرسم العثماني — نص تنزيل', ''];
  for (const surah of surahs) {
    lines.push(surah.name, '');
    surah.ayahs.forEach((ayah, i) => lines.push(`${i + 1}. ${ayah}`));
    lines.push('');
  }
  const buffer = Buffer.from(`\uFEFF${lines.join('\r\n')}`, 'utf8');
  return sock.sendMessage(chat, {
    document: buffer,
    mimetype: 'text/plain',
    fileName: 'القرآن الكريم - الرسم العثماني.txt',
    caption: '📖 *القرآن الكريم* — 114 سورة\n_الرسم العثماني — نص تنزيل_\n\nلسورة واحدة: *.quran يس*',
  }, { quoted: msg });
}

/** .quran <number|name> → that surah as a document; anything else → the list. */
export async function surahCommand(sock, chat, msg, args = []) {
  const joined = (args || []).join(' ').trim();
  if (!joined) return send(sock, chat, msg, surahListText('.'));

  const digits = asciiDigits(joined);
  let surah = null;
  if (/^\d+$/.test(digits)) {
    const n = Number(digits);
    surah = n >= 1 && n <= 114 ? surahByNumber(n) : null;
    if (!surah) return send(sock, chat, msg, surahListText('.', `⚠️ لا توجد سورة برقم *${n}*.`));
  } else {
    const n = surahByName(joined);
    if (!n) return send(sock, chat, msg, surahListText('.', `⚠️ اسم السورة غير معروف: *${joined}*`));
    surah = surahByNumber(n);
  }
  return sendSurah(sock, chat, msg, surah);
}

/**
 * What `.quran` does with what it was given:
 *   nothing → the list · "all" → the mushaf · a reference → the verse lookup in islamic.js
 *   one surah → that surah's document · an unknown name → the list
 */
export async function quranCommandSmart(sock, chat, msg, args = []) {
  const joined = (args || []).join(' ').trim();
  if (!joined) return send(sock, chat, msg, surahListText('.'));
  if (/^(all|full|كامل|كاملة|المصحف|مصحف)$/i.test(joined)) return mushafCommand(sock, chat, msg);

  // 2:255 · البقرة:255
  const colon = joined.match(/^(.+?)\s*[:：]\s*(\d+)$/);
  if (colon) {
    const nr = /^\d+$/.test(asciiDigits(colon[1])) ? Number(asciiDigits(colon[1])) : surahByName(colon[1]);
    if (nr) return quranCommand(sock, chat, msg, [`${nr}:${colon[2]}`]);
    return send(sock, chat, msg, surahListText('.', `⚠️ اسم السورة غير معروف: *${colon[1]}*`));
  }

  const tokens = joined.split(/\s+/);
  if (tokens.length > 1) {
    // البقرة 255 · 2 255 · Yasin 1 → the verse lookup
    const last = tokens[tokens.length - 1];
    const ayah = Number(asciiDigits(last));
    const namePart = tokens.slice(0, -1).join(' ');
    const nr = /^\d+$/.test(asciiDigits(namePart)) ? Number(asciiDigits(namePart)) : surahByName(namePart);
    if (Number.isInteger(ayah) && ayah > 0 && nr) {
      return quranCommand(sock, chat, msg, [String(nr), String(ayah)]);
    }
    return quranCommand(sock, chat, msg, args);
  }

  return surahCommand(sock, chat, msg, [joined]);
}
