import { spawn } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const commit = process.env.MAINWORKS_SERVED_COMMIT ?? '';
if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error('MAINWORKS_SERVED_COMMIT must be the 40-character candidate SHA.');

const port = Number(process.env.PORT || 43911);
const pidFile = process.env.MAINWORKS_DEPLOY_PID_FILE || join(root, '.mainworks', 'title-app.pid');
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const trackedPid = async () => {
  try { return JSON.parse(await readFile(pidFile, 'utf8')).pid; } catch { return null; }
};
const stop = async (pid) => {
  if (!pid || !alive(pid)) return;
  let command = '';
  try { command = (await readFile(`/proc/${pid}/cmdline`, 'utf8')).replaceAll('\0', ' '); } catch {}
  if (command && !command.includes('npm') && !command.includes('server.mjs')) return;
  for (const signal of ['SIGTERM', 'SIGKILL']) {
    try { process.kill(-pid, signal); } catch {}
    for (let attempt = 0; attempt < 20; attempt += 1) {
      if (!alive(pid)) return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
};

await stop(await trackedPid());
await mkdir(dirname(pidFile), { recursive: true });
const child = spawn('npm', ['start'], { cwd: root, env: { ...process.env, PORT: String(port), MAINWORKS_SERVED_COMMIT: commit }, detached: true, stdio: 'ignore' });
child.on('error', () => {});
child.unref();
if (!child.pid) throw new Error('The title workspace did not start.');
await writeFile(pidFile, `${JSON.stringify({ pid: child.pid, commit })}\n`);

const health = `http://127.0.0.1:${port}/healthz`;
for (let attempt = 0; attempt < 100; attempt += 1) {
  if (child.exitCode !== null) break;
  try {
    const response = await fetch(health);
    const body = await response.json();
    if (response.status === 200 && body.ok === true && body.commit === commit) {
      console.log(`title-production ${commit} serving on port ${port}`);
      process.exit(0);
    }
  } catch {}
  await new Promise((resolve) => setTimeout(resolve, 100));
}
await stop(child.pid);
await rm(pidFile, { force: true });
throw new Error(`The title workspace did not answer ${health} with ${commit}.`);
