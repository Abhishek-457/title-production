import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { chromium } from 'playwright';

const execFileAsync = promisify(execFile);
const target = process.env.TARGET_URL;
assert.ok(target, 'TARGET_URL names the running title workspace');
const width = Number(process.env.UI_WIDTH || 1280);
assert.ok(width === 390 || width === 1280, 'UI_WIDTH is 390 or 1280');
const height = width === 390 ? 844 : 800;
const output = resolve(process.env.E2E_SCREENSHOTS_DIR || 'test-results/screenshots/title-worklist-filters');
await mkdir(output, { recursive: true });

const launchBrowser = async () => {
  try {
    return await chromium.launch({ headless: true });
  } catch {
    await execFileAsync('npx', ['playwright', 'install', 'chromium'], { timeout: 180_000 });
    return chromium.launch({ headless: true });
  }
};

const browser = await launchBrowser();
try {
  const page = await browser.newPage({ viewport: { width, height } });
  try {
    await page.goto(new URL('/', target).href, { waitUntil: 'networkidle' });
    assert.equal(await page.locator('h1').count(), 1, `the worklist has one h1 at ${width}px`);
    assert.equal(await page.locator('header.app-header').count(), 1, `the shared header renders at ${width}px`);
    assert.equal(await page.getByRole('navigation', { name: 'Primary navigation' }).count(), 1, `the shared navigation renders at ${width}px`);
    for (const label of ['Worklist', 'New order', 'Import']) {
      assert.equal(await page.getByRole('link', { name: label, exact: true }).count(), 1, `${label} is in the shared navigation at ${width}px`);
    }
    assert.equal(await page.locator('details.filter-panel').evaluate((panel) => panel.open), false, `filters start collapsed at ${width}px`);
    assert.equal(await page.getByRole('link', { name: 'Clear filters', exact: true }).count(), 0, `Clear filters is hidden without filters at ${width}px`);

    const checkLayout = async () => {
      const layout = await page.evaluate(() => {
        const root = getComputedStyle(document.documentElement);
        const firstOrder = document.querySelector('#orders-list .order');
        return {
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
          documentWidth: document.documentElement.scrollWidth,
          bodyWidth: document.body.scrollWidth,
          firstOrderTop: firstOrder?.getBoundingClientRect().top ?? Infinity,
          firstOrderBottom: firstOrder?.getBoundingClientRect().bottom ?? Infinity,
          tokens: ['--color-surface', '--color-raised', '--color-border', '--color-text', '--color-muted', '--color-accent', '--color-success', '--color-warning', '--color-danger', '--space-4', '--radius-md', '--shadow-sm'].map((token) => root.getPropertyValue(token).trim()),
          unlabelled: [...document.querySelectorAll('input, select, textarea')].filter((control) => (
            !control.labels?.length && !control.getAttribute('aria-label') && !control.getAttribute('aria-labelledby')
          )).length,
          smallTargets: [...document.querySelectorAll('button, input, select, textarea, .button, .nav-link')].filter((control) => (
            control.offsetParent !== null && control.getBoundingClientRect().height < 40
          )).length,
        };
      });
      assert.ok(layout.tokens.every(Boolean), `shared design tokens load at ${width}px`);
      assert.ok(layout.documentWidth <= width && layout.bodyWidth <= width, `no horizontal overflow at ${width}px: ${JSON.stringify(layout)}`);
      assert.equal(layout.unlabelled, 0, `every control is labelled at ${width}px`);
      assert.equal(layout.smallTargets, 0, `every visible control is at least 40px tall at ${width}px`);
      return layout;
    };

    const capturePage = async (name, fullPage = true) => {
      await page.locator('h1').scrollIntoViewIfNeeded();
      const scrollTop = await page.evaluate(() => {
        const scrolling = document.scrollingElement;
        scrolling.style.scrollBehavior = 'auto';
        scrolling.scrollTop = 0;
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        return scrolling.scrollTop;
      });
      assert.equal(scrollTop, 0, `${name} capture starts at the top of the page at ${width}px`);
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await page.screenshot({ path: join(output, `${width}-${name}.png`), fullPage });
    };

    const initialLayout = await checkLayout();
    assert.ok(initialLayout.firstOrderTop >= 0 && initialLayout.firstOrderBottom <= initialLayout.viewportHeight, `the first saved order stays above the fold at ${width}px: ${JSON.stringify(initialLayout)}`);
    await capturePage('worklist', false);

    const assertAnchorClearsHeader = async (selector) => {
      const result = await page.evaluate((targetSelector) => {
        const header = document.querySelector('header.app-header');
        const target = document.querySelector(targetSelector);
        const margin = Number.parseFloat(getComputedStyle(target).scrollMarginTop);
        target.scrollIntoView({ block: 'start', behavior: 'instant' });
        return { margin, headerBottom: header.getBoundingClientRect().bottom, targetTop: target.getBoundingClientRect().top };
      }, selector);
      await page.waitForFunction((targetSelector) => {
        const header = document.querySelector('header.app-header').getBoundingClientRect().bottom;
        const target = document.querySelector(targetSelector).getBoundingClientRect().top;
        return target >= header && target < header + 180;
      }, selector);
      assert.ok(result.margin >= 80, `${selector} defines a sticky-header scroll margin at ${width}px`);
      return page.evaluate((targetSelector) => {
        const headerBottom = document.querySelector('header.app-header').getBoundingClientRect().bottom;
        const targetTop = document.querySelector(targetSelector).getBoundingClientRect().top;
        return { headerBottom, targetTop };
      }, selector);
    };

    await page.getByRole('link', { name: 'New order', exact: true }).click();
    await page.waitForURL((url) => url.hash === '#new-order');
    const newOrderPosition = await assertAnchorClearsHeader('#new-order');
    const newOrderLabels = await page.evaluate(() => {
      const headerBottom = document.querySelector('header.app-header').getBoundingClientRect().bottom;
      return ['#new-order h2', '#new-order label:first-of-type'].map((selector) => document.querySelector(selector).getBoundingClientRect().top >= headerBottom);
    });
    assert.ok(newOrderPosition.targetTop >= newOrderPosition.headerBottom, `#new-order clears the sticky header at ${width}px`);
    assert.ok(newOrderLabels.every(Boolean), `the Add a title order heading and property label clear the sticky header at ${width}px`);
    await page.screenshot({ path: join(output, `${width}-new-order-anchor.png`) });

    await page.evaluate(() => {
      document.scrollingElement.style.scrollBehavior = 'auto';
      document.scrollingElement.scrollTop = document.scrollingElement.scrollHeight;
    });
    await page.locator('.skip-link').focus();
    await page.keyboard.press('Enter');
    await page.waitForURL((url) => url.hash === '#main-content');
    const mainPosition = await assertAnchorClearsHeader('#main-content');
    const pageHeadingClearsHeader = await page.evaluate(() => {
      const headerBottom = document.querySelector('header.app-header').getBoundingClientRect().bottom;
      return document.querySelector('h1').getBoundingClientRect().top >= headerBottom;
    });
    assert.ok(mainPosition.targetTop >= mainPosition.headerBottom, `#main-content clears the sticky header at ${width}px`);
    assert.ok(pageHeadingClearsHeader, `the page heading clears the sticky header after Skip to content at ${width}px`);
    await page.goto(new URL('/', target).href, { waitUntil: 'networkidle' });

    await page.locator('details.filter-panel summary').click();
    const filters = page.locator('form.filters');
    await filters.locator('select[name="status"]').selectOption('open');
    await filters.locator('input[name="county"]').fill('GY9Filter');
    await filters.locator('input[name="closingBefore"]').fill('2027-01-01');
    await filters.locator('input[name="q"]').fill('GY9');
    await Promise.all([
      page.waitForURL((url) => url.searchParams.get('county') === 'GY9Filter'),
      page.getByRole('button', { name: 'Apply filters', exact: true }).click(),
    ]);
    await page.getByRole('link', { name: 'Clear filters', exact: true }).waitFor();
    assert.equal(await filters.locator('select[name="status"]').inputValue(), 'open', `status is preserved at ${width}px`);
    assert.equal(await filters.locator('input[name="county"]').inputValue(), 'GY9Filter', `county is preserved at ${width}px`);
    assert.equal(await filters.locator('input[name="closingBefore"]').inputValue(), '2027-01-01', `closingBefore is preserved at ${width}px`);
    assert.equal(await filters.locator('input[name="q"]').inputValue(), 'GY9', `q is preserved at ${width}px`);
    assert.equal(await page.locator('details.filter-panel').evaluate((panel) => panel.open), true, `active filters stay visible at ${width}px`);

    const titles = await fetch(new URL('/api/titles', target)).then((response) => response.json()).then((body) => body.titles);
    const expected = titles.filter((title) => title.status === 'open' && title.county.toLowerCase() === 'gy9filter' && title.closingDate <= '2027-01-01' && `${title.fileNumber} ${title.property}`.toLowerCase().includes('gy9'));
    assert.ok(expected.length > 0, 'the real workload contains matching saved orders');
    const html = await page.content();
    for (const title of expected) assert.ok(html.includes(title.fileNumber), `${title.fileNumber} is in the filtered server-rendered result at ${width}px`);
    assert.equal(await page.locator('#orders-list .order').count(), Math.min(5, expected.length), `filtered results retain the five-row cap at ${width}px`);
    if (expected.length > 5) {
      await page.locator('#toggle-orders').click();
      assert.equal(await page.locator('#orders-list .order').count(), expected.length, `the filtered count expands at ${width}px`);
      await page.locator('#toggle-orders').click();
      assert.equal(await page.locator('#orders-list .order').count(), 5, `the filtered list collapses again at ${width}px`);
    }
    await checkLayout();
    await capturePage('filters', false);

    await Promise.all([
      page.waitForURL((url) => url.pathname === '/' && !url.search),
      page.getByRole('link', { name: 'Clear filters', exact: true }).first().click(),
    ]);
    assert.equal(await page.locator('details.filter-panel').evaluate((panel) => panel.open), false, `Clear filters restores the collapsed worklist at ${width}px`);
    assert.equal(await page.getByRole('link', { name: 'Clear filters', exact: true }).count(), 0, `Clear filters disappears after clearing at ${width}px`);

    for (const [name, path, heading, expectedStatus] of [
      ['detail', `/titles/${expected[0].id}`, expected[0].property, 200],
      ['counties', '/counties', 'County records sources', 200],
      ['import', '/import', 'Import title orders', 200],
      ['not-found', '/missing-page', 'Page not found', 404],
    ]) {
      const response = await page.goto(new URL(path, target).href, { waitUntil: 'networkidle' });
      assert.equal(response.status(), expectedStatus, `${name} answers ${expectedStatus} at ${width}px`);
      assert.equal(await page.locator('h1').count(), 1, `${name} has one h1 at ${width}px`);
      assert.equal(await page.locator('h1').innerText(), heading, `${name} uses the shared page heading at ${width}px`);
      assert.equal(await page.locator('header.app-header').count(), 1, `${name} uses the shared header at ${width}px`);
      await checkLayout();
      await capturePage(name);
    }
  } finally {
    await page.close();
  }
} finally {
  await browser.close();
}

console.log(`Captured the title worklist and active filters at ${width}px in ${output}`);
