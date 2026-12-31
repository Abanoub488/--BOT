// ─────────────────────────────────────────────
//  𝐔𝐀𝟎𝟕 · core/self-restart.js
//  Bring the bot back by itself after .update / .restart on a plain install
//  (Termux, a VPS, a plain terminal) where nothing else restarts the process.
//
//  How: before exiting we start a tiny detached node helper (no shell — Termux has
//  no /bin at all) that waits for this PID to disappear, then starts the same
//  command again — same node/bun binary, same flags, same arguments (--number …),
//  same folder, same environment. It writes to the same terminal, so the console
//  keeps working exactly like the first start.
//
//  Where something else already supervises the process (pm2, Pterodactyl, docker,
//  systemd) nothing is spawned: a second instance would fight over the same
//  session. `.autorestart off` turns it off by hand as well.
// ─────────────────────────────────────────────
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { getSetting, setSetting } from './settings.js';
import { inState } from './paths.js';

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

// the detached helper: waits for the bot's PID to disappear, then starts it again
const HELPER_SRC = `'use strict';
const { spawn } = require('node:child_process');
const cfg = JSON.parse(process.env.UA07_RELAUNCH || '{}');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
(async () => {
  for (let i = 0; i < 240 && cfg.pid && alive(cfg.pid); i++) await sleep(500);
  await sleep(1000);
  const env = { ...process.env, UA07_SELF_RESTART: '1' };
  delete env.UA07_RELAUNCH;
  const args = cfg.argv || [];
  console.log('[self-restart] starting again:', cfg.execPath, args.join(' '));
  try {
    const child = spawn(cfg.execPath, args, { cwd: cfg.cwd || process.cwd(), env, detached: true, stdio: 'inherit' });
    child.on('error', (e) => console.error('[self-restart] relaunch failed:', (e && e.message) || e));
    child.on('exit', (code, sig) => { if (code && code !== 0) console.error('[self-restart] the bot exited right after the restart, code', code, sig || ''); });
    child.unref();
  } catch (e) {
    console.error('[self-restart] relaunch failed:', (e && e.message) || e);
  }
  process.exit(0);
})();
`;

/**
 * Start the detached relaunch helper. Returns true when it was started.
 * Safe to call right before process.exit(): the helper only runs once this
 * process is gone.
 */
export function scheduleSelfRestart() {
  const plan = restartPlan();
  if (plan.mode !== 'self') return false;

  const execPath = process.execPath;
  // Only the script and its own arguments. The node flags npm adds (--disable-warning=…)
  // are not replayed: newer node versions reject them in that position, and the bot does
  // not need them to run.
  const argv = process.argv.slice(1);
  if (!argv.length) return false;
  const target = argv;

  // an older version left a helper file in the state folder; drop it so nothing
  // stale can ever be picked up again
  try { fs.rmSync(inState('self-restart-helper.cjs'), { force: true }); } catch {}

  // The helper is handed to node as an inline script: no shell, no file on disk,
  // nothing that could ever be executed on its own (a text file exec'd directly
  // is what produced "bad ELF magic" on Termux).
  const child = spawn(execPath, ['-e', HELPER_SRC], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      UA07_SELF_RESTART: '1',
      UA07_RELAUNCH: JSON.stringify({ pid: process.pid, execPath, argv: target, cwd: process.cwd() }),
    },
    detached: true,
    stdio: 'inherit',
  });

  // a failed spawn is an async 'error' event, not a throw
  let failed = false;
  child.on('error', (e) => {
    failed = true;
    console.error('[self-restart] could not start the helper:', e?.message || e);
    console.error('[self-restart] node:', execPath, '| script:', JSON.stringify(argv));
  });
  child.unref();
  if (!failed) console.log('[self-restart] relaunch helper started (pid', child.pid, ')');
  return !failed;
}

/** one line the user can read in the chat before the process goes down */
export function restartNotice() {
  const plan = restartPlan();
  if (plan.mode === 'self') return 'restarting now — the bot comes back on its own in a few seconds…';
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
