import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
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
  const history = (await git('rev-list', 'HEAD')).split('\n').filter(Boolean);
  const healthyCommits = [];
  let failingCommit = null;
  for (const sha of history) {
    const source = await gitFile(`${sha}:server.mjs`).catch(() => null);
    if (!source) continue;
    if (source.includes('MAINWORKS_SERVED_COMMIT')) { if (healthyCommits.length < 2) healthyCommits.push(sha); }
    else if (!failingCommit) failingCommit = sha;
    if (healthyCommits.length === 2 && failingCommit) break;
  }
  assert.equal(healthyCommits.length, 2, 'history contains two commits with the health contract');
  assert.ok(failingCommit, 'history contains an older commit whose health response lacks the commit');
  const [servedCommit, previousCommit] = healthyCommits;

  const directory = await mkdtemp(join(tmpdir(), 'title-published-workspace-'));
  const pidFile = join(directory, 'title-app.pid');
  const deployDirectory = join(directory, 'checkout');
  const rootDataFile = join(repository, 'data', 'titles.json');
  const originalData = await readFile(rootDataFile, 'utf8').catch(() => null);
  const seeded = [{
    id: 'T-7', fileNumber: 'TP-0007', property: '7 Root St', county: 'Travis', transactionType: 'purchase',
    buyer: null, seller: null, lender: null, loanAmount: null, salesPrice: null, closingDate: null, status: 'open', activity: [],
  }];
  await mkdir(join(repository, 'data'), { recursive: true });
  await writeFile(rootDataFile, `${JSON.stringify(seeded, null, 2)}\n`);
  t.after(async () => {
    try { process.kill(-JSON.parse(await readFile(pidFile, 'utf8')).pid, 'SIGTERM'); } catch {}
    if (originalData === null) await rm(rootDataFile, { force: true });
    else await writeFile(rootDataFile, originalData);
    await rm(directory, { recursive: true, force: true });
  });

  const policy = JSON.parse(await readFile(new URL('../mainworks.json', import.meta.url), 'utf8'));
  const deployCommand = 'MAINWORKS_SERVED_COMMIT="$MAINWORKS_CANDIDATE_SHA" node scripts/deploy.mjs';
  const deploy = (overrides = {}) => execFileAsync('/bin/sh', ['-c', deployCommand], {
    cwd: repository,
    env: { ...process.env, PORT: '43931', MAINWORKS_CANDIDATE_SHA: servedCommit, MAINWORKS_DEPLOY_PID_FILE: pidFile, MAINWORKS_DEPLOY_DIRECTORY: deployDirectory, ...overrides },
  });
  const health = () => fetch('http://127.0.0.1:43931/healthz').then((response) => response.json());
  const titles = () => fetch('http://127.0.0.1:43931/api/titles').then((response) => response.json());

  await deploy();
  const firstPid = JSON.parse(await readFile(pidFile, 'utf8')).pid;
  assert.deepEqual(await health(), { ok: true, commit: servedCommit });
  assert.equal(await readFile(join(deployDirectory, 'server.mjs'), 'utf8'), await gitFile(`${servedCommit}:server.mjs`));
  assert.deepEqual(JSON.parse(await readFile(join(deployDirectory, 'data', 'titles.json'), 'utf8')), seeded, 'the first deploy preserves root data/titles.json');

  const root = await fetch('http://127.0.0.1:43931/');
  const html = await root.text();
  assert.equal(root.status, 200);
  assert.equal(root.headers.get('content-type'), 'text/html; charset=utf-8');
  assert.match(html, /<h2>Title orders<\/h2>/);

  assert.equal(policy.app.url, 'http://46.62.145.182:43911/');
  assert.equal(policy.app.healthUrl, 'http://46.62.145.182:43911/healthz');
  assert.equal(new URL(policy.app.healthUrl).origin, new URL(policy.app.url).origin);
  assert.equal(policy.e2e.serve.url, 'http://127.0.0.1:{port}/');
  assert.equal(policy.delivery.deploy.uat, deployCommand);
  assert.equal(policy.delivery.deploy.production, deployCommand);
  assert.equal(new Set([policy.delivery.deploy.uat, policy.delivery.deploy.production]).size, 1, 'both stages use the one deploy command');
  assert.deepEqual(policy.delivery.applications, [], 'no second native node server is declared');
  assert.deepEqual(policy.delivery.cases, {});

  const added = await fetch('http://127.0.0.1:43931/api/titles', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ property: '8 Deployed St', county: 'Travis' }),
  }).then((response) => response.json());
  assert.ok(added.title?.id, 'the deployed workspace writes an order');

  await deploy({ MAINWORKS_CANDIDATE_SHA: previousCommit });
  const secondPid = JSON.parse(await readFile(pidFile, 'utf8')).pid;
  assert.notEqual(secondPid, firstPid);
  assert.equal(alive(firstPid), false, 'the previous deployment stops before its replacement starts');
  assert.deepEqual(await health(), { ok: true, commit: previousCommit });
  assert.equal(await readFile(join(deployDirectory, 'server.mjs'), 'utf8'), await gitFile(`${previousCommit}:server.mjs`));
  assert.deepEqual((await titles()).titles.map((title) => title.id).sort(), [added.title.id, 'T-7'].sort(), 'a later deploy preserves the deployed store');

  await assert.rejects(deploy({ MAINWORKS_CANDIDATE_SHA: failingCommit }), 'a candidate that fails its health contract is refused');
  assert.deepEqual(await health(), { ok: true, commit: previousCommit }, 'a failed replacement leaves the current release serving');
  assert.deepEqual((await titles()).titles.map((title) => title.id).sort(), [added.title.id, 'T-7'].sort(), 'a failed replacement preserves the orders');
  assert.equal(alive(secondPid), false, 'the failed candidate process stops');
  assert.equal(JSON.parse(await readFile(pidFile, 'utf8')).commit, previousCommit);
  assert.equal(await readFile(join(deployDirectory, 'server.mjs'), 'utf8'), await gitFile(`${previousCommit}:server.mjs`));

  await assert.rejects(deploy({ MAINWORKS_CANDIDATE_SHA: '' }), 'a deploy without the candidate SHA fails');
  assert.deepEqual(await health(), { ok: true, commit: previousCommit });
  assert.deepEqual((await titles()).titles.map((title) => title.id).sort(), [added.title.id, 'T-7'].sort());
});
