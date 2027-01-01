import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('unit:title-ui-design-system defines shared tokens and components and renders one accessible app shell', async () => {
  const css = await readFile(new URL('../public/styles.css', import.meta.url), 'utf8');
  for (const token of [
    '--color-surface', '--color-raised', '--color-border', '--color-text', '--color-muted',
    '--color-accent', '--color-success', '--color-warning', '--color-danger',
    '--font-family', '--font-size-sm', '--font-size-body', '--font-size-lg', '--font-size-xl',
    '--space-1', '--space-2', '--space-3', '--space-4', '--space-6', '--space-8',
    '--radius-sm', '--radius-md', '--radius-lg', '--shadow-sm', '--shadow-md',
  ]) {
    assert.match(css, new RegExp(`${token}\\s*:`), `missing design token ${token}`);
  }
  for (const [token, value] of [
    ['--space-1', '4px'], ['--space-2', '8px'], ['--space-3', '12px'], ['--space-4', '16px'], ['--space-6', '24px'], ['--space-8', '32px'],
    ['--radius-sm', '8px'], ['--radius-md', '12px'], ['--radius-lg', '16px'],
  ]) {
    assert.match(css, new RegExp(`${token}:\\s*${value}`), `${token} uses the shared scale`);
  }
  for (const selector of ['button', 'input', 'select', 'textarea', 'table', 'th', '.badge', '.card', '.empty-state', 'dialog', ':focus-visible']) {
    assert.ok(css.includes(selector), `missing base styles for ${selector}`);
  }
  assert.match(css, /@media\s*\(/, 'responsive rules are shared');

  const { appShell } = await import('../src/ui.mjs');
  const html = appShell({
    title: 'Title orders',
    heading: 'Title workspace',
    description: 'Track every title order from intake to completion.',
    active: 'worklist',
    content: '<section class="card"><h2>Worklist</h2></section>',
  });
  assert.match(html, /^<!doctype html>/);
  assert.match(html, /<link rel="stylesheet" href="\/styles\.css">/);
  assert.match(html, /<header class="app-header">/);
  assert.match(html, /<nav class="app-nav" aria-label="Primary navigation">/);
  assert.match(html, /<main class="app-main" id="main-content">/);
  assert.equal((html.match(/<h1>/g) ?? []).length, 1, 'the shell renders one h1');
  assert.match(html, />Title Production</, 'the shell renders the brand');
  for (const label of ['Worklist', 'New order', 'Import']) assert.match(html, new RegExp(`>${label}<`));
  assert.match(html, /href="\/" aria-current="page">Worklist/);
  assert.doesNotMatch(html, /<style>|style=/, 'pages carry no one-off styles');

  const serverSource = await readFile(new URL('../server.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(serverSource, /<style>/, 'pages must not carry one-off styles');
  assert.ok((serverSource.match(/appShell\(\{/g) ?? []).length >= 4, 'every HTML page uses the shared shell');
  assert.match(serverSource, /path === '\/styles\.css'/, 'the server serves the shared stylesheet');
});
