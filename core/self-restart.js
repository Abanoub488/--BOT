// ─────────────────────────────────────────────
//  𝐔𝐀𝟎𝟕 · core/self-restart.js
//  Bring the bot back by itself after .update / .restart on a plain install
//  (Termux, a VPS, a plain terminal) where nothing else restarts the process.
//
//  How: before exiting we start a tiny detached shell that waits for this PID to
//  disappear, then execs the same command again — same node/bun binary, same
//  arguments (--number …), same folder, same environment. It writes to the same
//  terminal, so the console keeps working exactly like the first start.
//
//  Where something else already supervises the process (pm2, Pterodactyl, docker,
//  systemd) nothing is spawned: a second instance would fight over the same
//  session. `.autorestart off` turns it off by hand as well.
// ─────────────────────────────────────────────
import { spawn } from 'node:child_process';
import fs from 'node:fs';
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

/**
 * Start the detached relaunch helper. Returns true when it was started.
 * Safe to call right before process.exit(): the helper only runs once this
 * process is gone.
 */
export function scheduleSelfRestart() {
  const plan = restartPlan();
  if (plan.mode !== 'self') return false;

  const execPath = process.execPath;
  const argv = process.argv.slice(1);
  if (!argv.length) return false;
  // node flags npm passed in (--preserve-symlinks, --disable-warning=…) come back with it
  const nodeFlags = Array.isArray(process.execArgv) ? process.execArgv : [];

  // sh: wait for this pid to go away (max 60s), then replace itself with the bot
  const script = [
    'n=0',
    'while kill -0 "$1" 2>/dev/null; do sleep 0.5; n=$((n+1)); [ "$n" -ge 120 ] && break; done',
    'sleep 1',
    'shift',
    'exec "$@"',
  ].join('; ');

  try {
    const child = spawn('/bin/sh', ['-c', script, 'ua07-restart', String(process.pid), execPath, ...nodeFlags, ...argv], {
      cwd: process.cwd(),
      env: { ...process.env, UA07_SELF_RESTART: '1' },
      detached: true,
      stdio: 'inherit',
    });
    child.unref();
    console.log('[self-restart] relaunch helper started (pid', child.pid, ')');
    return true;
  } catch (e) {
    console.error('[self-restart] could not start the helper:', e?.message || e);
    return false;
  }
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
