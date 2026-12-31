// test/self-restart-env.test.js
// Regression: a process started the way the self-restart starts one must still be
// able to spawn git and npm. Scrubbing LD_PRELOAD / LD_LIBRARY_PATH on Termux made
// every spawn fail with EACCES in the new process (.update died on "spawn git").
import assert from 'node:assert';
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

import { childEnv, relaunchCommand } from '../core/self-restart.js';

const run = promisify(execFile);

console.log('Testing the self-restart environment...');

// ── 1. the environment is copied, not scrubbed ──────────────────────────────
process.env.LD_PRELOAD = process.env.LD_PRELOAD || '';
process.env.LD_LIBRARY_PATH = process.env.LD_LIBRARY_PATH || '/tmp/ua07-test-lib';
const env = childEnv({ UA07_SELF_RESTART: '1' });
assert.strictEqual(env.LD_PRELOAD, process.env.LD_PRELOAD, 'LD_PRELOAD must survive the relaunch');
assert.strictEqual(env.LD_LIBRARY_PATH, process.env.LD_LIBRARY_PATH, 'LD_LIBRARY_PATH must survive the relaunch');
assert.strictEqual(env.UA07_SELF_RESTART, '1', 'the extra flags are still added');
assert.ok(!('UA07_NOPE' in childEnv({ UA07_NOPE: undefined })), 'a key passed as undefined is dropped, not blanked');
console.log('ok  the replacement inherits the environment unchanged');

// ── 2. a process started that way can still spawn git and npm ───────────────
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ua07-restart-'));
const helper = path.join(dir, 'probe.mjs');
fs.writeFileSync(helper, `
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const run = promisify(execFile);
try {
  const git = await run('git', ['--version'], { timeout: 20000 });
  const npm = await run('npm', ['--version'], { timeout: 20000 });
  console.log('git:', git.stdout.trim(), '| npm:', npm.stdout.trim());
  process.exit(git.stdout.includes('git version') && /\\d/.test(npm.stdout) ? 0 : 1);
} catch (e) {
  console.error('spawn failed:', e.code || '', e.message);
  process.exit(1);
}
`, 'utf8');

const spec = relaunchCommand();
assert.ok(spec && spec.execPath, 'the relaunch must resolve a runtime to run');

const child = spawn(spec.execPath, [helper], {
  cwd: process.cwd(),
  env: childEnv({ UA07_SELF_RESTART: '1' }),
  stdio: 'inherit',
});
const code = await new Promise((resolve) => child.on('exit', resolve));
assert.strictEqual(code, 0, 'git and npm must still spawn in a process started by the relaunch');
console.log('ok  git and npm spawn in the replacement');

fs.rmSync(dir, { recursive: true, force: true });
console.log('self-restart environment: all good');
