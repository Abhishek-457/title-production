import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { chromium } from 'playwright';

const execFileAsync = promisify(execFile);
const base = process.env.TARGET_URL;
assert.ok(base, 'TARGET_URL names the running title workspace');
const output = resolve(process.env.E2E_SCREENSHOTS_DIR || 'test-results/screenshots/title-order-edit');
await mkdir(output, { recursive: true });

const post = async (path, body) => {
  const response = await fetch(new URL(path, base), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { response, body: await response.json().catch(() => null) };
};
const getTitle = async (id) => (await (await fetch(new URL(`/api/titles/${id}`, base))).json()).title;

const suffix = Date.now().toString(36);
const created = await post('/api/titles', {
  property: `70 Edit Way ${suffix}`,
  county: 'Travis',
  transactionType: 'purchase',
  buyer: 'Maya Chen',
  seller: 'Luis Ortega',
  lender: 'First Bank',
  loanAmount: 420000,
  salesPrice: 525000,
  closingDate: '2027-01-15',
});
assert.equal(created.response.status, 201, 'the edit workload creates a real title order');
const { title } = created.body;
const moved = await post(`/api/titles/${title.id}/status`, { status: 'search', note: 'County search ordered' });
assert.equal(moved.response.status, 200, 'the order has prior pipeline activity');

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
  for (const width of [390, 1280]) {
    const property = `${width === 390 ? '72' : '74'} Edit Way ${suffix}`;
    const county = width === 390 ? 'Hays' : 'Bastrop';
    const before = await getTitle(title.id);
    const page = await browser.newPage({ viewport: { width, height: 800 } });
    try {
      const checkLayout = async (label) => {
        const layout = await page.evaluate(() => ({
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          smallTargets: [...document.querySelectorAll('button, input, select, textarea')]
            .filter((control) => control.offsetParent !== null && control.getBoundingClientRect().height < 40).length,
          unlabelled: [...document.querySelectorAll('input, select, textarea')]
            .filter((control) => control.type !== 'hidden' && !control.labels?.length).length,
        }));
        assert.ok(layout.overflow <= 0, `${label} has no horizontal scroll at ${width}px: ${layout.overflow}`);
        assert.equal(layout.smallTargets, 0, `${label} keeps controls at least 40px tall at ${width}px`);
        assert.equal(layout.unlabelled, 0, `${label} labels every control at ${width}px`);
      };

      const response = await page.goto(new URL(`/titles/${title.id}`, base).toString(), { waitUntil: 'load' });
      assert.equal(response.status(), 200, `the detail page loads at ${width}px`);
      assert.equal(await page.locator('h1').innerText(), before.property, `the detail heading names the property at ${width}px`);
      const details = page.locator('#details-list');
      const editForm = page.locator('#edit-form');
      const editButton = page.getByRole('button', { name: 'Edit details', exact: true });
      assert.ok(await details.isVisible(), `details are shown at ${width}px`);
      assert.equal(await editForm.isVisible(), false, `the edit form stays closed until asked at ${width}px`);
      assert.ok(await editButton.isVisible(), `the edit action sits with the details at ${width}px`);
      const editBottom = await editButton.evaluate((element) => element.getBoundingClientRect().bottom);
      assert.ok(editBottom < 800, `the edit action is above the fold at ${width}px: ${editBottom}`);
      assert.equal(await page.getByText(before.buyer, { exact: true }).filter({ visible: true }).count(), 1, `the buyer shows once before editing at ${width}px`);
      await checkLayout('the detail page');
      await page.screenshot({ path: join(output, `${width}-detail.png`), fullPage: true });

      await editButton.click();
      assert.equal(await details.isVisible(), false, `the static details step aside while editing at ${width}px`);
      assert.ok(await editForm.isVisible(), `the edit form opens at ${width}px`);
      assert.equal(await page.locator('h1').innerText(), 'Edit order details', `the heading names the edit mode at ${width}px`);
      assert.equal(await editForm.getByLabel('Property').inputValue(), before.property, `the form is pre-filled with the property at ${width}px`);
      assert.equal(await editForm.getByLabel('County').inputValue(), before.county, `the form is pre-filled with the county at ${width}px`);
      assert.equal(await editForm.getByLabel('Buyer').inputValue(), before.buyer, `the form is pre-filled with the buyer at ${width}px`);
      assert.equal(await page.getByText(before.buyer, { exact: true }).filter({ visible: true }).count(), 0, `the buyer is not repeated while editing at ${width}px`);
      await checkLayout('the edit form');
      await page.screenshot({ path: join(output, `${width}-edit.png`), fullPage: true });

      await editForm.getByLabel('Property').fill('Discarded value');
      await page.getByRole('button', { name: 'Cancel', exact: true }).click();
      assert.ok(await details.isVisible(), `cancel returns to the details at ${width}px`);
      assert.equal(await editForm.isVisible(), false, `cancel closes the edit form at ${width}px`);
      assert.equal(await page.locator('h1').innerText(), before.property, `cancel restores the heading at ${width}px`);
      assert.equal((await getTitle(title.id)).property, before.property, `cancel leaves the order unchanged at ${width}px`);
      await editButton.click();
      assert.equal(await editForm.getByLabel('Property').inputValue(), before.property, `reopening the edit form restores the saved property at ${width}px`);
      assert.equal(await editForm.getByLabel('County').inputValue(), before.county, `reopening the edit form restores the saved county at ${width}px`);

      await editForm.getByLabel('Property').fill(property);
      await editForm.getByLabel('County').fill(county);
      await editForm.getByLabel('Buyer').fill('Morgan Lee');
      await page.getByRole('button', { name: 'Save details', exact: true }).click();
      await page.getByRole('heading', { level: 1, name: property, exact: true }).waitFor();
      assert.ok(await details.isVisible(), `the updated details return after save at ${width}px`);
      assert.equal(await editForm.isVisible(), false, `the edit form closes after save at ${width}px`);
      assert.equal(await page.locator('[data-detail="county"]').innerText(), `${county} County`, `the saved county shows at ${width}px`);
      assert.equal(await page.locator('[data-detail="buyer"]').innerText(), 'Morgan Lee', `the saved buyer shows at ${width}px`);
      const activity = page.locator('#activity');
      await activity.getByText('Order details edited.', { exact: true }).first().waitFor();
      const after = await getTitle(title.id);
      assert.equal(after.id, title.id, 'the order id is preserved');
      assert.equal(after.fileNumber, title.fileNumber, 'the file number is preserved');
      assert.equal(after.status, 'search', 'the current status is preserved');
      assert.deepEqual(after.activity.slice(0, before.activity.length), before.activity, `prior activity is preserved at ${width}px`);
      assert.equal(after.activity.length, before.activity.length + 1, `one edit activity entry is appended at ${width}px`);
      const entry = after.activity.at(-1);
      assert.equal(entry.status, 'edit');
      assert.equal(entry.note, 'Order details edited.');
      assert.ok(!Number.isNaN(Date.parse(entry.at)), 'the edit activity is timed');
      await activity.getByText(entry.at, { exact: true }).waitFor();
      await checkLayout('the saved detail page');
      await page.screenshot({ path: join(output, `${width}-saved.png`), fullPage: true });

      await page.goto(new URL('/', base).toString(), { waitUntil: 'load' });
      const row = page.locator('li.order').filter({ hasText: title.fileNumber });
      if (await row.count() === 0 && await page.locator('#toggle-orders').isVisible()) await page.locator('#toggle-orders').click();
      await row.getByText(property, { exact: true }).waitFor();
      await row.getByText(`${county} County · Purchase`, { exact: true }).waitFor();
      await checkLayout('the worklist');
      await page.screenshot({ path: join(output, `${width}-worklist.png`), fullPage: true });
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}

console.log(`Walked the order edit form at 390 and 1280 px in ${output}`);
