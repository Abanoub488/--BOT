// ─────────────────────────────────────────────
//  𝐔𝐀𝟎𝟕 · core/self-restart.js
//  Bring the bot back by itself after .update / .restart on a plain install
//  (Termux, a VPS, a plain terminal) where nothing else restarts the process.
//
//  How: the process spawns the bot's own entry script again — the same node
//  binary, the same script, the same arguments (--number …), the same folder and
//  environment, no shell, no helper file, no -e, no node flags. The replacement
//  waits (UA07_WAIT_FOR_PID, see start.js) until this process is really gone, so
//  two sessions never connect at the same time.
//
//  Nothing is exited until the replacement is actually running: if the spawn
//  fails or the new process dies immediately, the bot stays up and says so
//  instead of going down for good. `.restart` then falls back to restarting the
//  sessions inside the running process.
//
//  Where something else already supervises the process (pm2, Pterodactyl, docker,
//  systemd, kubernetes) nothing is spawned: a second instance would fight over
//  the same session. `.autorestart off` turns it off by hand as well.
// ─────────────────────────────────────────────
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { getSetting, setSetting } from './settings.js';

/** the thing that will restart us, if any */
export function supervisorName() {
  const env = process.env;
  if (env.pm_id !== undefined || env.PM2_HOME || env.pm_exec_path) return 'pm2';
  if (env.PTERODACTYL || env.SERVER_MEMORY || env.STARTUP || env.P_SERVER_UUID) return 'pterodactyl';
  if (env.INVOCATION_ID || env.SYSTEMD_EXEC_PID) return 'systemd';
  if (env.KUBERNETES_SERVICE_HOST) return 'kubernetes';
  try { if (fs.existsSync('/.dockerenv')) return 'docker'; } catch {}
  return null;
}

/** the owner's switch, on unless they turned it off */
export function selfRestartEnabled() {
  return getSetting('selfRestart') !== false;
}

/** what a restart will actually do, for the status line */
export function restartPlan() {
  const supervisor = supervisorName();
  if (supervisor) return { mode: 'supervisor', supervisor };
  if (!selfRestartEnabled()) return { mode: 'off' };
  if (process.platform === 'win32') return { mode: 'unsupported' };
  return { mode: 'self' };
}

/** is this an executable file? */
function isExecutable(p) {
  try {
    const st = fs.statSync(p);
    return st.isFile() && (st.mode & 0o111) !== 0;
  } catch { return false; }
}

/** does the name look like a JavaScript runtime, and not like a loader/linker? */
function looksLikeRuntime(p) {
  const base = path.basename(String(p || '')).toLowerCase();
  return /^(node|nodejs|bun)(\.exe)?$/.test(base);
}

/**
 * The real node binary.
 * On Android/Termux `process.execPath` can be the dynamic linker
 * (/apex/com.android.runtime/bin/linker64), not node — exec'ing that with our
 * arguments fails with "expected absolute path". So: UA07_NODE first, then PATH,
 * then $PREFIX/bin (Termux), and only then this process's own binary.
 */
export function resolveNodeBinary() {
  const override = process.env.UA07_NODE;
  if (override && isExecutable(override)) return override;

  const npmNode = process.env.npm_node_execpath;
  if (npmNode && isExecutable(npmNode) && looksLikeRuntime(npmNode)) return npmNode;

  const dirs = [];
  const add = (d) => { if (d && !dirs.includes(d)) dirs.push(d); };
  if (process.env.PREFIX) add(path.join(process.env.PREFIX, 'bin'));      // Termux
  for (const d of String(process.env.PATH || '').split(path.delimiter)) add(d);
  add('/data/data/com.termux/files/usr/bin');                            // Termux default
  add('/usr/local/bin');
  add('/usr/bin');

  const names = process.versions.bun ? ['bun', 'node', 'nodejs'] : ['node', 'nodejs', 'bun'];
  for (const dir of dirs) {
    for (const name of names) {
      const candidate = path.join(dir, name);
      if (isExecutable(candidate) && looksLikeRuntime(candidate)) return candidate;
    }
  }

  // last resort: our own binary, but never a linker
  if (looksLikeRuntime(process.execPath) && isExecutable(process.execPath)) return process.execPath;
  return null;
}

/** exactly what would be run to bring the bot back */
export function relaunchCommand() {
  const entry = process.argv[1] ? path.resolve(process.argv[1]) : null;
  if (!entry) return null;
  const execPath = resolveNodeBinary();
  if (!execPath) return null;
  return { execPath, entry, args: process.argv.slice(2) };
}

/**
 * The environment handed to a replacement: the one this process has, plus a few
 * flags. Nothing is scrubbed — on Termux LD_PRELOAD (termux-exec) and
 * LD_LIBRARY_PATH are what make exec work at all, and dropping them broke every
 * spawn in the new process (git, npm). Keys are only added, never blanked.
 */
export function childEnv(extra = {}) {
  const env = { ...process.env };
  for (const [k, v] of Object.entries(extra)) {
    if (v === undefined || v === null) delete env[k];
    else env[k] = v;
  }
  return env;
}

/**
 * Start the replacement. Resolves only once it is known to be running, so the
 * caller can decide whether it is safe to exit.
 *   { ok: true, pid }                     → the replacement is alive, exit now
 *   { ok: false, how, detail }            → nothing was started, stay up
 */
export async function scheduleSelfRestart({ watchMs = 1500 } = {}) {
  const plan = restartPlan();
  if (plan.mode !== 'self') return { ok: false, how: 'skipped', detail: plan.mode };

  const spec = relaunchCommand();
  if (!spec) return { ok: false, how: 'none', detail: 'could not resolve the node binary or the entry script' };

  const argv = [spec.entry, ...spec.args];
  console.log('[self-restart] spawning:', spec.execPath, argv.join(' '));

  let child;
  try {
    child = spawn(spec.execPath, argv, {
      cwd: process.cwd(),
      env: childEnv({ UA07_SELF_RESTART: '1', UA07_WAIT_FOR_PID: String(process.pid) }),
      detached: true,
      stdio: 'inherit',
    });
  } catch (e) {
    console.error('[self-restart] spawn failed:', e?.message || e);
    return { ok: false, how: 'spawn', detail: e?.message || String(e) };
  }

  // a failed spawn is an async 'error' event, and a rejected command line makes the
  // child exit at once — watch both before deciding that it is safe to exit
  const early = await new Promise((resolve) => {
    let settled = false;
    const done = (v) => { if (!settled) { settled = true; resolve(v); } };
    child.once('error', (e) => done({ error: e }));
    child.once('exit', (code, sig) => done({ exit: code, sig }));
    setTimeout(() => done(null), watchMs);
  });

  if (early?.error) {
    console.error('[self-restart] could not start the replacement:', early.error?.message || early.error);
    return { ok: false, how: 'spawn', detail: early.error?.message || String(early.error) };
  }
  if (early && early.exit !== undefined) {
    console.error('[self-restart] the replacement exited straight away, code', early.exit, early.sig || '');
    return { ok: false, how: 'exit', detail: `the new process exited with code ${early.exit}` };
  }

  child.unref();
  console.log('[self-restart] the replacement is running (pid', child.pid, ')');
  return { ok: true, how: 'spawn', pid: child.pid };
}

/**
 * Last resort for `.restart` (no new code to load): start the sessions again
 * inside this very process. The code is not reloaded, but the bot keeps serving.
 */
export async function restartInProcess() {
  const host = globalThis.__aljinHost;
  if (!host?.listSessions || !host?.stopSession || !host?.startSession) return false;
  const sessions = host.listSessions() || [];
  if (!sessions.length) return false;
  console.log('[self-restart] restarting inside the running process:', sessions.map((s) => s.id).join(', '));
  for (const s of sessions) {
    try { await host.stopSession(s.id); } catch (e) { console.error('[self-restart] stop', s.id, e?.message || e); }
  }
  for (const s of sessions) {
    try { await host.startSession(s.id, s.number || null); } catch (e) { console.error('[self-restart] start', s.id, e?.message || e); }
  }
  return true;
}

/** one line the user can read in the chat before the process goes down */
export function restartNotice() {
  const plan = restartPlan();
  if (plan.mode === 'self') return 'restarting now — the bot starts itself again in a few seconds…';
  if (plan.mode === 'supervisor') return `restarting now — ${plan.supervisor} brings it back…`;
  if (plan.mode === 'off') return 'restarting now — auto-restart is off, so start it again by hand (`.autorestart on` turns it back on).';
  return 'restarting now — start it again by hand on this system.';
}

/** .autorestart — on | off, and the current state */
export async function autorestartCommand(sock, chat, msg, args = []) {
  const send = (text) => sock.sendMessage(chat, { text }, { quoted: msg });
  const word = String((args || [])[0] || '').toLowerCase().replace(/^[./]/, '');
  const on = selfRestartEnabled();

  if (word === 'on' || word === 'تشغيل') {
    setSetting('selfRestart', true);
    const plan = restartPlan();
    return send(plan.mode === 'self'
      ? '✅ *الرجوع التلقائي اتفعّل* — بعد أي .update أو .restart البوت بيرجع لوحده.'
      : `✅ اتسجل، بس الجهاز ده فيه حاجة بتقوم البوت (${plan.supervisor || 'نظام'}) فمش محتاج.`);
  }
  if (word === 'off' || word === 'ايقاف' || word === 'إيقاف') {
    setSetting('selfRestart', false);
    return send('⛔ *الرجوع التلقائي اتوقف* — بعد .update هتحتاج تشغل البوت بإيدك.');
  }

  const plan = restartPlan();
  return send([
    '🔁 *الرجوع التلقائي*',
    '',
    `الحالة: ${on ? '✅ شغال' : '⛔ متوقف'}`,
    `الطريقة: ${plan.mode === 'self' ? 'البوت بيقوم نفسه بعد .update / .restart'
      : plan.mode === 'supervisor' ? `مسؤول عنها ${plan.supervisor}`
      : plan.mode === 'off' ? 'مقفول بإيدك' : 'النظام ده مش مدعوم'}`,
    '',
    `تشغيل: *.autorestart on*`,
    `إيقاف: *.autorestart off*`,
  ].join('\n'));
}
