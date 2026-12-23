import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
test('unit:title-published-workspace serves the exact candidate and configures Mainworks deployment', async (t) => {
  const servedCommit = 'a'.repeat(40);
  const server = spawn(process.execPath, ['server.mjs'], {
    env: { PATH: process.env.PATH, PORT: '43931', MAINWORKS_SERVED_COMMIT: servedCommit },
  });
  t.after(() => server.kill());

  let health;
  for (let attempt = 0; !health; attempt += 1) {
    try {
      health = await fetch('http://127.0.0.1:43931/healthz').then((response) => response.json());
    } catch {
      assert.ok(attempt < 100, 'the title server started and answered /healthz');
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
  assert.deepEqual(health, { ok: true, commit: servedCommit });

  const root = await fetch('http://127.0.0.1:43931/');
  const html = await root.text();
  assert.equal(root.status, 200);
  assert.equal(root.headers.get('content-type'), 'text/html; charset=utf-8');
  assert.match(html, /<h2>Title orders<\/h2>/);

  const policy = JSON.parse(await readFile(new URL('../mainworks.json', import.meta.url), 'utf8'));
  const deployCommand = 'MAINWORKS_SERVED_COMMIT="$MAINWORKS_CANDIDATE_SHA" npm start';
  assert.equal(policy.app.url, 'http://46.62.145.182:43911/');
  assert.equal(policy.e2e.serve.url, 'http://127.0.0.1:{port}/');
  assert.equal(policy.delivery.deploy.uat, deployCommand);
  assert.equal(policy.delivery.deploy.production, deployCommand);
});
