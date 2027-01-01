import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { chromium } from 'playwright';

const execFileAsync = promisify(execFile);
const target = process.env.TARGET_URL;
assert.ok(target, 'TARGET_URL names the running title workspace');
const output = resolve(process.env.E2E_SCREENSHOTS_DIR || 'test-results/screenshots/title-ui-design-system');
await mkdir(output, { recursive: true });

const post = async (path, body) => {
  const response = await fetch(new URL(path, target), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { response, body: await response.json().catch(() => null) };
};

const created = await post('/api/titles', {
  property: '120 Main Street, Apartment 4B',
  county: 'Travis',
  transactionType: 'purchase',
  buyer: 'Maya Chen',
  seller: 'Luis Ortega',
  lender: 'First Bank',
  loanAmount: 420000,
  salesPrice: 525000,
  closingDate: '2027-01-15',
});
assert.equal(created.response.status, 201, 'the browser workload creates a real title order');
const { title } = created.body;
assert.ok(title?.id && title?.fileNumber, 'the created order carries an id and file number');

const documentAdded = await post(`/api/titles/${title.id}/documents`, { name: 'Warranty deed' });
assert.equal(documentAdded.response.status, 201, 'the order accepts a real document');
const searched = await post(`/api/titles/${title.id}/status`, { status: 'search', note: 'County search ordered' });
assert.equal(searched.response.status, 200, 'the order moves to search');
const reopened = await post(`/api/titles/${title.id}/status`, { status: 'open', note: 'Returned to intake' });
assert.equal(reopened.response.status, 200, 'the order moves back to open');
assert.equal(reopened.body.title.status, 'open', 'the inverse transition returns the order to open');
const received = await post(`/api/titles/${title.id}/documents/0/received`);
assert.equal(received.response.status, 200, 'the document is marked received');
const sourceSaved = await post('/api/county-sources', {
  county: 'Travis',
  name: 'Travis County Clerk',
  url: 'https://records.example.com/travis',
  coverageNote: 'Deeds and liens',
  retrievalGuidance: 'Search by grantor',
});
assert.equal(sourceSaved.response.status, 201, 'the workload saves a county source');

const refused = await post(`/api/titles/${title.id}/status`, { status: 'funding' });
assert.equal(refused.response.status, 400, 'an unknown stage is refused');
assert.equal(refused.body.error, 'Unknown status. Choose open, search, exam, curative, clear, complete.');
const unchanged = await fetch(new URL(`/api/titles/${title.id}`, target)).then((response) => response.json());
assert.equal(unchanged.title.status, 'open', 'the refused write leaves the status unchanged');
assert.equal(unchanged.title.activity.length, 2, 'the refused write adds no activity');

const launchBrowser = async () => {
  try {
    return await chromium.launch({ headless: true });
  } catch {
    await execFileAsync('npx', ['playwright', 'install', 'chromium'], { timeout: 180_000 });
    return chromium.launch({ headless: true });
  }
};

const checkPage = async ({ browser, width, name, path, heading, expectedStatus }) => {
  const page = await browser.newPage({ viewport: { width, height: 800 } });
  try {
    const response = await page.goto(new URL(path, target).toString(), { waitUntil: 'load' });
    assert.equal(response.status(), expectedStatus, `${name} answers ${expectedStatus} at ${width}px`);
    assert.equal(await page.locator('h1').count(), 1, `${name} renders one h1 at ${width}px`);
    assert.equal(await page.locator('h1').innerText(), heading, `${name} names the page at ${width}px`);
    assert.equal(await page.locator('header.app-header').count(), 1, `${name} uses the shared header at ${width}px`);
    assert.equal(await page.getByRole('navigation', { name: 'Primary navigation' }).count(), 1, `${name} uses the shared navigation at ${width}px`);
    for (const label of ['Worklist', 'New order', 'Import']) {
      assert.equal(await page.getByRole('link', { name: label, exact: true }).count(), 1, `${name} links ${label} at ${width}px`);
    }
    const layout = await page.evaluate(() => {
      const root = getComputedStyle(document.documentElement);
      return {
        viewport: window.innerWidth,
        viewportHeight: window.innerHeight,
        documentWidth: document.documentElement.scrollWidth,
        bodyWidth: document.body.scrollWidth,
        accent: root.getPropertyValue('--color-accent').trim(),
        surface: root.getPropertyValue('--color-surface').trim(),
        stylesheet: [...document.styleSheets].some((sheet) => sheet.href?.endsWith('/styles.css')),
        unlabelled: [...document.querySelectorAll('input, select, textarea')].filter((control) => (
          control.type !== 'hidden' && !control.labels?.length && !control.getAttribute('aria-label') && !control.getAttribute('aria-labelledby')
        )).length,
        smallTargets: [...document.querySelectorAll('button, input, select, textarea')].filter((control) => (
          control.offsetParent !== null && control.getBoundingClientRect().height < 40
        )).length,
      };
    });
    assert.ok(layout.accent && layout.surface, `the shared design tokens load at ${width}px`);
    assert.ok(layout.stylesheet, `the shared stylesheet loads at ${width}px`);
    assert.ok(
      layout.documentWidth <= layout.viewport && layout.bodyWidth <= layout.viewport,
      `${name} has no horizontal scroll at ${width}px: ${layout.documentWidth}/${layout.bodyWidth} > ${layout.viewport}`,
    );
    assert.equal(layout.unlabelled, 0, `${name} labels every form control at ${width}px`);
    assert.equal(layout.smallTargets, 0, `${name} keeps every control at least 40px tall at ${width}px`);

    if (name === 'worklist') {
      assert.ok(await page.locator('li.order').count() > 0, `the worklist shows order rows at ${width}px`);
      assert.ok((await page.content()).includes(title.fileNumber), `the worklist lists ${title.fileNumber} at ${width}px`);
      const fold = await page.evaluate(() => {
        const section = document.getElementById('title-orders');
        const firstOrder = section?.querySelector('li.order');
        return {
          headingBottom: section?.querySelector('h2')?.getBoundingClientRect().bottom ?? Infinity,
          firstOrderBottom: firstOrder?.getBoundingClientRect().bottom ?? Infinity,
        };
      });
      assert.ok(fold.headingBottom < layout.viewportHeight, `the Title orders heading is above the fold at ${width}px: ${fold.headingBottom}`);
      assert.ok(fold.firstOrderBottom < layout.viewportHeight, `the first order is above the fold at ${width}px: ${fold.firstOrderBottom}`);
    }
    if (name === 'detail') {
      const text = await page.locator('main').innerText();
      assert.ok(text.includes(title.fileNumber), `the detail page shows the file number at ${width}px`);
      assert.ok(text.includes('Warranty deed'), `the detail page shows the document at ${width}px`);
      assert.ok(text.includes('County search ordered'), `the detail page shows the activity at ${width}px`);
      assert.equal(await page.locator('main .badge').first().innerText(), 'Open', `the detail page shows the status badge at ${width}px`);
      const facts = await page.evaluate(() => ({
        lede: document.querySelector('.page-heading .lede')?.textContent ?? '',
        rows: [...document.querySelectorAll('dl div')].map((row) => [row.querySelector('dt')?.textContent, row.querySelector('dd')?.textContent]),
      }));
      assert.ok(!facts.lede.includes('Travis County'), `the detail header does not repeat the county at ${width}px`);
      assert.equal(facts.rows.filter(([label, value]) => label === 'County' && value === 'Travis County').length, 1, `the detail page shows the county once at ${width}px`);
      assert.equal(facts.rows.filter(([label, value]) => label === 'File number' && value === title.fileNumber).length, 1, `the detail page shows the file number once at ${width}px`);
      assert.ok(text.includes('Travis County Clerk'), `the detail page shows the county source at ${width}px`);
      if (width === 1280) {
        const fold = await page.evaluate(() => {
          const details = [...document.querySelectorAll('main section')].find((section) => section.querySelector('dl'));
          const documentRow = document.querySelector('#documents-list li.document-entry');
          return {
            detailsBottom: details?.getBoundingClientRect().bottom ?? Infinity,
            documentBottom: documentRow?.getBoundingClientRect().bottom ?? Infinity,
          };
        });
        assert.ok(fold.detailsBottom < layout.viewportHeight, `the order details are above the fold at ${width}px: ${fold.detailsBottom}`);
        assert.ok(fold.documentBottom < layout.viewportHeight, `the first document is above the fold at ${width}px: ${fold.documentBottom}`);
      }
    }
    if (name === 'import') {
      assert.equal(await page.locator('textarea#csv').count(), 1, `the import page shows the CSV field at ${width}px`);
      if (width === 1280) {
        const fold = await page.evaluate(() => document.querySelector('#import-form button[type="submit"]')?.getBoundingClientRect().bottom ?? Infinity);
        assert.ok(fold < layout.viewportHeight, `the Import orders button is above the fold at ${width}px: ${fold}`);
      }
    }
    if (name === 'counties') {
      assert.ok((await page.locator('main').innerText()).includes('Travis County Clerk'), `the county directory lists the saved source at ${width}px`);
      if (width === 1280) {
        const fold = await page.evaluate(() => document.querySelector('#directory-source-list li.directory-source')?.getBoundingClientRect().bottom ?? Infinity);
        assert.ok(fold < layout.viewportHeight, `the first county source is above the fold at ${width}px: ${fold}`);
      }
    }

    await page.screenshot({ path: join(output, `${width}-${name}.png`), fullPage: true });

    await page.keyboard.press('Tab');
    const focus = await page.evaluate(() => {
      const active = document.activeElement;
      const style = getComputedStyle(active);
      return { tag: active.tagName, outline: style.outlineStyle, width: Number.parseFloat(style.outlineWidth) };
    });
    assert.notEqual(focus.tag, 'BODY', `keyboard focus enters ${name} at ${width}px`);
    assert.notEqual(focus.outline, 'none', `keyboard focus is visible on ${name} at ${width}px`);
    assert.ok(focus.width >= 2, `the focus outline is visible on ${name} at ${width}px`);
  } finally {
    await page.close();
  }
};

const browser = await launchBrowser();
try {
  const widths = process.env.UI_WIDTH ? [Number(process.env.UI_WIDTH)] : [390, 1280];
  const pages = [
    ['import', '/import', 'Import title orders', 200],
    ['detail', `/titles/${title.id}`, title.property, 200],
    ['counties', '/counties?county=Travis', 'County records sources', 200],
    ['notfound', '/missing-page', 'Page not found', 404],
    ['worklist', '/', 'Title workspace', 200],
  ];
  for (const width of widths) {
    for (const [name, path, heading, expectedStatus] of pages) {
      await checkPage({ browser, width, name, path, heading, expectedStatus });
    }
  }
} finally {
  await browser.close();
}

console.log(`Captured worklist, import, order detail and not-found pages at ${process.env.UI_WIDTH ?? '390 and 1280'} px in ${output}`);
