// ─────────────────────────────────────────────
// 𝐔𝐀𝟎𝟕 · test/ai-finder.test.js
// .ai — an English description has to land on the right command, and a weak hit must never be
// dressed up as the answer. Runs offline: the AI providers are made to fail, so the keyword
// pass and the "closest one" path are what is being checked.
// Run:  node --test test/ai-finder.test.js
// ─────────────────────────────────────────────
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.WRAITH_DATA_DIR ||= fs.mkdtempSync(path.join(os.tmpdir(), 'aljin-ai-'));
// no network: every AI provider fails, which is the "AI not reachable" path
globalThis.fetch = async () => { throw new Error('offline test'); };

const { getCatalog, find } = await import('../lib/command-catalog.js');
const { aiCommand, answerText, pickFromAi, isConfident } = await import('../modules/x-aicommands.js');
const { dispatch } = await import('../router.js');

const OWNER = '201004655424@s.whatsapp.net';

/** run `.ai <text>` through the real dispatcher and return the text reply */
async function ask(text) {
  const sent = [];
  const sock = {
    sendMessage: async (jid, content) => { sent.push(content); return { key: { id: `s${sent.length}` } }; },
    readMessages: async () => {},
    sendPresenceUpdate: async () => {},
    updateMediaMessage: async () => {},
    user: { id: OWNER, name: '𝐔𝐀𝟎𝟕' },
    ev: { on: () => {}, off: () => {} },
    ws: { socket: { readyState: 1 } },
  };
  const msg = {
    key: { remoteJid: OWNER, fromMe: true, id: `AI${Date.now()}${sent.length}` },
    message: { conversation: `.ai ${text}` },
    messageTimestamp: Math.floor(Date.now() / 1000),
  };
  await dispatch(sock, { type: 'notify', messages: [msg] });
  return (sent.find((c) => c.text && !c.react) || {}).text || '';
}

const NO_COMMAND = 'مفيش أمر في البوت';

test('catalogue: every command with Arabic keywords has English ones too', async () => {
  const catalog = await getCatalog();
  assert.ok(catalog.entries.length > 400, `catalogue is ${catalog.entries.length} commands`);
  const missing = catalog.entries.filter((e) => e.keys.length && !e.enKeys.length).map((e) => e.verb);
  assert.deepEqual(missing, [], `no English keywords for: ${missing.join(', ')}`);
});

test('find: his exact English sentence lands on .getpp, not on .watch', async () => {
  const catalog = await getCatalog();
  const hits = find('I want a command that sends me the profile picture of anyone', catalog);
  assert.equal(hits[0].entry.verb, 'getpp');
  assert.ok(hits[0].keyHit, 'a real keyword matched, not just a word shared with a description');
  assert.ok(isConfident(hits[0], hits[1], 'I want a command that sends me the profile picture of anyone'));
  assert.ok(hits[0].score - (hits[1]?.score || 0) >= 2);
});

test('find: English descriptions reach the right command', async () => {
  const catalog = await getCatalog();
  const cases = [
    ['make a sticker from this image', 'sticker'],
    ['turn a photo into a sticker', 'toimg'],
    ['read the text in a photo', 'ocr'],
    ['find the text inside this screenshot', 'ocr'],
    ['weather in cairo', 'weather'],
    ['kick a member', 'kick'],
    ['add a member to the group', 'add'],
    ['transcribe this voice note', 'trb'],
    ['put this image as my profile picture', 'dp'],
    ['send me a joke', 'joke'],
  ];
  for (const [q, verb] of cases) {
    const hits = find(q, catalog);
    assert.equal(hits[0]?.entry.verb, verb, `${q} → ${hits.map((h) => h.entry.verb).join(', ')}`);
  }
});

test('find: nothing is invented for a request the bot cannot do', async () => {
  const catalog = await getCatalog();
  for (const q of ['أمر يطبخلي أكل', 'order me a pizza', 'make my phone fly to the moon']) {
    const hits = find(q, catalog);
    const best = hits[0] || null;
    assert.ok(!isConfident(best, hits[1], q), `${q} must not be answered as a sure match`);
    assert.ok(!best || best.score < 3 || !best.keyHit, `${q} must not even be suggested`);
  }
});

test('dispatcher: his exact sentence returns .getpp', async () => {
  const reply = await ask('I want a command that sends me the profile picture of anyone');
  assert.match(reply, /\.getpp/);
  assert.match(reply, /^✅/);
  assert.doesNotMatch(reply, /\.watch/);
});

test('dispatcher: a request with no command says so and suggests nothing', async () => {
  for (const q of ['أمر يطبخلي أكل', 'make my phone fly to the moon', 'order me a pizza']) {
    const reply = await ask(q);
    assert.match(reply, new RegExp(NO_COMMAND), q);
    assert.doesNotMatch(reply, /✅/, `${q} suggested an answer`);
    assert.doesNotMatch(reply, /أقرب أمر/, `${q} offered a closest command`);
  }
});

test('dispatcher: other English descriptions return the right verbs', async () => {
  const cases = [
    ['make a sticker from this image', '.sticker'],
    ['read the text in a photo', '.ocr'],
    ['weather in cairo', '.weather'],
    ['kick a member', '.kick'],
  ];
  for (const [q, verb] of cases) {
    const reply = await ask(q);
    assert.ok(reply.includes(`*${verb}*`), `${q} → ${reply.split('\n')[0]}`);
    assert.match(reply, /^✅/);
  }
});

test('a weak hit is shown as a suggestion, never as the answer', () => {
  const entry = { verb: 'ytv', ar: 'بينزّل فيديو يوتيوب', desc: '', title: '', usage: ['.ytv <url>'] };
  const sure = answerText(entry, '.', { source: '🔎 من فهرس أوامر البوت' });
  const near = answerText(entry, '.', { source: '🔎 من فهرس أوامر البوت', near: true });
  assert.match(sure, /^✅/);
  assert.doesNotMatch(sure, /أقرب أمر/);
  assert.match(near, /أقرب أمر موجود/);
  assert.doesNotMatch(near, /^✅/);
  assert.match(near, /مش متأكد/);
});

test('the AI pick is only accepted when it is a real verb', async () => {
  const catalog = await getCatalog();
  assert.equal(pickFromAi('{"found":true,"verb":"getpp","why":"x"}', catalog).entry.verb, 'getpp');
  assert.equal(pickFromAi('{"found":true,"verb":"cookdinner"}', catalog).found, false);
  assert.equal(pickFromAi('{"found":false}', catalog).found, false);
  assert.equal(pickFromAi('الرد: {"found":true,"verb":".watch"}', catalog).entry.verb, 'watch');
});

test('aiCommand: an AI pick answers, an invented name does not', async () => {
  const reply = async (raw) => {
    const sent = [];
    const sock = { sendMessage: async (jid, c) => { sent.push(c); return { key: { id: 'x' } }; } };
    const msg = { key: { remoteJid: OWNER, fromMe: true, id: 'A' } };
    await aiCommand(sock, OWNER, msg, ['something vague about pictures'], { ask: async () => raw });
    return (sent.find((c) => c.text) || {}).text || '';
  };
  const good = await reply('{"found":true,"verb":"getpp","why":"بيجيب صورة بروفايل أي حد"}');
  assert.match(good, /\.getpp/);
  assert.match(good, /من مطابقة الـ AI/);
  const invented = await reply('{"found":true,"verb":"photofetcher"}');
  assert.doesNotMatch(invented, /photofetcher/);
});
