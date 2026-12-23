import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const repository = fileURLToPath(new URL('..', import.meta.url));
const git = async (...args) => (await execFileAsync('git', ['-C', repository, ...args])).stdout.trim();
const gitFile = async (spec) => (await execFileAsync('git', ['-C', repository, 'show', spec])).stdout;

test('unit:title-published-workspace serves the exact candidate and configures Mainworks deployment', async (t) => {
  const servedCommit = await git('rev-parse', 'HEAD');
  const previousCommit = await git('rev-parse', 'HEAD~1');
  const directory = await mkdtemp(join(tmpdir(), 'title-published-workspace-'));
  const pidFile = join(directory, 'title-app.pid');
  const deployDirectory = join(directory, 'checkout');
  t.after(async () => {
    try { process.kill(-JSON.parse(await readFile(pidFile, 'utf8')).pid, 'SIGTERM'); } catch {}
    await rm(directory, { recursive: true, force: true });
  });

  const policy = JSON.parse(await readFile(new URL('../mainworks.json', import.meta.url), 'utf8'));
  const deployCommand = 'MAINWORKS_SERVED_COMMIT="$MAINWORKS_CANDIDATE_SHA" node scripts/deploy.mjs';
  const deploy = (overrides = {}) => execFileAsync('/bin/sh', ['-c', deployCommand], {
    cwd: repository,
    env: { ...process.env, PORT: '43931', MAINWORKS_CANDIDATE_SHA: servedCommit, MAINWORKS_DEPLOY_PID_FILE: pidFile, MAINWORKS_DEPLOY_DIRECTORY: deployDirectory, ...overrides },
  });

  await deploy();
  const firstPid = JSON.parse(await readFile(pidFile, 'utf8')).pid;
  const health = await fetch('http://127.0.0.1:43931/healthz').then((response) => response.json());
  assert.deepEqual(health, { ok: true, commit: servedCommit });
  assert.equal(await readFile(join(deployDirectory, 'server.mjs'), 'utf8'), await gitFile(`${servedCommit}:server.mjs`));

  const root = await fetch('http://127.0.0.1:43931/');
  const html = await root.text();
  assert.equal(root.status, 200);
  assert.equal(root.headers.get('content-type'), 'text/html; charset=utf-8');
  assert.match(html, /<h2>Title orders<\/h2>/);

  assert.equal(policy.app.url, 'http://46.62.145.182:43911/');
  assert.equal(policy.e2e.serve.url, 'http://127.0.0.1:{port}/');
  assert.equal(policy.delivery.deploy.uat, deployCommand);
  assert.equal(policy.delivery.deploy.production, deployCommand);
  assert.equal(policy.delivery.applications.length, 1);
  assert.equal(policy.delivery.applications[0].kind, 'node');
  assert.equal(policy.delivery.applications[0].start, 'MAINWORKS_SERVED_COMMIT="$(git rev-parse HEAD)" npm start');
  assert.equal(policy.delivery.applications[0].versionPath, '/healthz');
  assert.equal(policy.delivery.cases['title-published-workspace'], 'title-workspace');

  await assert.rejects(deploy({ MAINWORKS_CANDIDATE_SHA: '' }), 'a deploy without the candidate SHA fails');
  assert.equal(alive(firstPid), true, 'a failed deploy leaves the current release serving');

  await deploy({ MAINWORKS_CANDIDATE_SHA: previousCommit });
  const secondPid = JSON.parse(await readFile(pidFile, 'utf8')).pid;
  assert.notEqual(secondPid, firstPid);
  assert.equal(alive(firstPid), false, 'the previous deployment stops before its replacement starts');
  assert.deepEqual(await fetch('http://127.0.0.1:43931/healthz').then((response) => response.json()), { ok: true, commit: previousCommit });
  assert.equal(await readFile(join(deployDirectory, 'server.mjs'), 'utf8'), await gitFile(`${previousCommit}:server.mjs`));
});
