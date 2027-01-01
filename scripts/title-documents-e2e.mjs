import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const [mode, orderId, widthValue] = process.argv.slice(2);
const base = process.env.TARGET_URL;
if (!base || !orderId) throw new Error('TARGET_URL and an order id are required.');

const api = (path) => new URL(path, base);
const pdf = Buffer.from('%PDF-1.4\nBrowser document\n%%EOF\n', 'utf8');
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nS8AAAAASUVORK5CYII=', 'base64');
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xd9]);

const upload = async (documentName, fileName, data, type = 'application/pdf') => {
  const form = new FormData();
  if (documentName !== undefined) form.set('documentName', documentName);
  form.set('file', new Blob([data], { type }), fileName);
  return fetch(api(`/api/titles/${orderId}/documents/upload`), { method: 'POST', body: form });
};

const getTitle = async () => (await (await fetch(api(`/api/titles/${orderId}`))).json()).title;
const getDocuments = async () => (await (await fetch(api(`/api/titles/${orderId}/documents`))).json());
const assertWorklistCount = async (missing) => {
  const title = await getTitle();
  const html = await (await fetch(api('/'))).text();
  const row = html.split('</li>').find((part) => part.includes(title.fileNumber) && part.includes(title.property));
  assert.ok(row, `the worklist lists ${title.fileNumber}`);
  const label = `${missing} missing document${missing === 1 ? '' : 's'}`;
  assert.ok(row.includes(label), `the worklist shows "${label}"`);
};

const launchBrowser = async () => {
  const { chromium } = await import('playwright');
  try {
    return await chromium.launch({ headless: true });
  } catch {
    await execFileAsync('npx', ['playwright', 'install', 'chromium'], { timeout: 180_000 });
    return chromium.launch({ headless: true });
  }
};

if (mode === 'reject') {
  const before = await getTitle();
  const unsupported = await upload('Order package', 'payload.exe', pdf, 'application/octet-stream');
  assert.equal(unsupported.status, 400);
  assert.equal((await unsupported.json()).error, 'Choose a PDF, PNG, JPG, or JPEG file.');
  const oversized = await upload('Order package', 'large.pdf', Buffer.alloc(10 * 1024 * 1024 + 1));
  assert.equal(oversized.status, 400);
  assert.equal((await oversized.json()).error, 'Files must be 10 MB or smaller.');
  const empty = await upload('Order package', 'empty.pdf', Buffer.alloc(0));
  assert.equal(empty.status, 400);
  assert.equal((await empty.json()).error, 'Choose a file to upload.');
  assert.deepEqual(await getTitle(), before);
  const listed = await getDocuments();
  assert.equal(listed.documents.length, 0);
  assert.equal(listed.missing, 4);
  assert.deepEqual(listed.checklist.map((item) => item.status), ['missing', 'missing', 'missing', 'missing']);
  assert.deepEqual(listed.items.map((item) => [item.name, item.status, item.index]), [
    ['Order package', 'missing', null],
    ['Search package', 'missing', null],
    ['Commitment', 'missing', null],
    ['Closing', 'missing', null],
  ]);
  await assertWorklistCount(4);
} else if (mode === 'upload') {
  const orderPackage = await upload('Order package', 'order-package.pdf', pdf);
  assert.equal(orderPackage.status, 201);
  const orderPackageBody = await orderPackage.json();
  assert.equal(orderPackageBody.document.status, 'received');
  assert.equal(orderPackageBody.document.file.name, 'order-package.pdf');
  assert.equal(orderPackageBody.document.file.type, 'application/pdf');
  assert.equal(orderPackageBody.document.file.size, pdf.length);
  assert.equal(orderPackageBody.title.activity.at(-1).type, 'document-upload');

  const searchPackage = await upload('Search package', 'search-package.png', png, 'image/png');
  assert.equal(searchPackage.status, 201);
  assert.equal((await searchPackage.json()).document.file.type, 'image/png');

  const commitment = await upload('Commitment', 'commitment.jpg', jpeg, 'image/jpeg');
  assert.equal(commitment.status, 201);
  assert.equal((await commitment.json()).document.file.type, 'image/jpeg');

  const listed = await getDocuments();
  assert.deepEqual(listed.checklist.map((item) => item.status), ['received', 'received', 'received', 'missing']);
  assert.equal(listed.missing, 1);
  await assertWorklistCount(1);

  const deleted = await fetch(api(`/api/titles/${orderId}/documents/2`), { method: 'DELETE' });
  assert.equal(deleted.status, 200);
  const deletedBody = await deleted.json();
  assert.equal(deletedBody.document.name, 'Commitment');
  assert.equal(deletedBody.document.status, 'missing');
  assert.equal(deletedBody.title.activity.at(-1).type, 'document-delete');
  const afterDelete = await getDocuments();
  assert.deepEqual(afterDelete.checklist.map((item) => item.status), ['received', 'received', 'missing', 'missing']);
  assert.equal(afterDelete.missing, 2);
  assert.equal(afterDelete.documents.length, 3);
  assert.equal(afterDelete.documents[2].file, undefined);
  await assertWorklistCount(2);
} else if (mode === 'download') {
  const preview = await fetch(api(`/api/titles/${orderId}/documents/0/file`));
  assert.equal(preview.status, 200);
  assert.equal(preview.headers.get('content-type'), 'application/pdf');
  assert.match(preview.headers.get('content-disposition'), /^inline;/);
  assert.ok(Buffer.from(await preview.arrayBuffer()).equals(pdf));
  const download = await fetch(api(`/api/titles/${orderId}/documents/0/file?download=1`));
  assert.equal(download.status, 200);
  assert.match(download.headers.get('content-disposition'), /^attachment;/);
  assert.ok(Buffer.from(await download.arrayBuffer()).equals(pdf));
  const image = await fetch(api(`/api/titles/${orderId}/documents/1/file`));
  assert.equal(image.status, 200);
  assert.equal(image.headers.get('content-type'), 'image/png');
  assert.ok(Buffer.from(await image.arrayBuffer()).equals(png));
  assert.equal((await fetch(api(`/api/titles/${orderId}/documents/2/file`))).status, 404);
} else if (mode === 'page') {
  const html = await (await fetch(api(`/titles/${orderId}`))).text();
  const panel = /<section id="documents">([\s\S]*?)<\/section>/.exec(html);
  assert.ok(panel, 'order page renders one documents section');
  assert.ok(!html.includes('id="document-checklist"'), 'the checklist is not duplicated');
  assert.ok(!html.includes('id="upload-document-form"'), 'there is one document form');
  assert.ok(!html.includes('id="add-document-form"'), 'there is one document form');
  assert.equal((panel[1].match(/id="document-form"/g) || []).length, 1);
  assert.equal((panel[1].match(/name="documentName"/g) || []).length, 1);
  assert.equal((panel[1].match(/class="document-entry"/g) || []).length, 4);
  assert.equal((panel[1].match(/>Received</g) || []).length, 2);
  assert.equal((panel[1].match(/>Missing</g) || []).length, 2);
  assert.equal((panel[1].match(/<strong>Order package<\/strong>/g) || []).length, 1, 'Order package appears once');
  assert.equal((panel[1].match(/<strong>Closing<\/strong>/g) || []).length, 1, 'Closing appears once');
  for (const name of ['Order package', 'Search package', 'Commitment', 'Closing']) {
    assert.ok(panel[1].includes(`<strong>${name}</strong>`), `checklist names ${name}`);
  }
  assert.ok(panel[1].includes('order-package.pdf'));
  assert.ok(panel[1].includes('search-package.png'));
  assert.ok(panel[1].includes('PDF'));
  assert.ok(panel[1].includes('PNG'));
  assert.ok(panel[1].includes('KB'));
  assert.ok(panel[1].includes('Uploaded'));
  assert.ok(panel[1].includes('>Preview<'));
  assert.ok(panel[1].includes('>Download<'));
  assert.ok(panel[1].includes('Delete Order package file'));
  assert.ok(panel[1].includes('Delete Search package file'));
  assert.ok(panel[1].includes('Upload file'));
  assert.ok(html.includes('Document uploaded'));
  assert.ok(html.includes('Document deleted'));
} else if (mode === 'capture') {
  const width = Number(widthValue || 390);
  const output = resolve(process.env.E2E_SCREENSHOTS_DIR || join('test-results', 'title-documents'));
  await mkdir(output, { recursive: true });
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : 900 } });
    await page.goto(api(`/titles/${orderId}`).toString(), { waitUntil: 'networkidle' });
    const section = page.locator('#documents');
    await section.getByRole('heading', { name: 'Document checklist', exact: true }).waitFor();
    assert.equal(await section.locator('.document-entry').count(), 4);
    assert.equal(await section.getByText('Received', { exact: true }).count(), 2);
    assert.equal(await section.getByText('Missing', { exact: true }).count(), 2);
    assert.equal(await section.getByLabel('Document name', { exact: true }).count(), 1);
    assert.equal(await section.getByLabel('File', { exact: true }).count(), 1);
    await section.getByText('order-package.pdf', { exact: true }).waitFor();
    await section.getByText('search-package.png', { exact: true }).waitFor();
    assert.equal(await section.getByRole('link', { name: 'Preview', exact: true }).count(), 2);
    assert.equal(await section.getByRole('link', { name: 'Download', exact: true }).count(), 2);
    assert.equal(await section.getByRole('button', { name: 'Delete Order package file', exact: true }).count(), 1);
    const layout = await page.evaluate(() => ({
      viewport: window.innerWidth,
      documentWidth: document.documentElement.scrollWidth,
      bodyWidth: document.body.scrollWidth,
      pills: [...document.querySelectorAll('#documents .document-status')].map((pill) => Math.round(pill.getBoundingClientRect().right)),
      smallControls: [...document.querySelectorAll('button, input, select, a.button')]
        .filter((control) => control.offsetParent !== null)
        .map((control) => control.getBoundingClientRect().height)
        .filter((height) => height < 40),
    }));
    assert.ok(layout.documentWidth <= layout.viewport && layout.bodyWidth <= layout.viewport, `document page overflows at ${width}px: ${layout.documentWidth}/${layout.bodyWidth} > ${layout.viewport}`);
    assert.deepEqual(layout.smallControls, [], `controls below 40px at ${width}px`);
    assert.ok(Math.max(...layout.pills) - Math.min(...layout.pills) <= 1, `status pills align at ${width}px: ${layout.pills.join(', ')}`);
    await page.screenshot({ path: join(output, `title-documents-${width}.png`), fullPage: true });
  } finally {
    await browser.close();
  }
} else if (mode === 'interact') {
  const width = Number(widthValue || 390);
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage({ viewport: { width, height: 844 } });
    await page.goto(api(`/titles/${orderId}`).toString(), { waitUntil: 'networkidle' });
    const section = page.locator('#documents');
    const form = section.locator('#document-form');
    const nameInput = form.getByLabel('Document name', { exact: true });
    const fileInput = form.getByLabel('File', { exact: true });
    const closingRow = section.locator('.document-entry').filter({ hasText: 'Closing' });
    assert.equal(await closingRow.getByText('Missing', { exact: true }).count(), 1);

    await closingRow.getByRole('button', { name: 'Upload file', exact: true }).click();
    assert.equal(await nameInput.inputValue(), 'Closing');

    await nameInput.fill('Warranty deed');
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle' }),
      form.getByRole('button', { name: 'Add document', exact: true }).click(),
    ]);
    const deedRow = section.locator('.document-entry').filter({ hasText: 'Warranty deed' });
    assert.equal(await deedRow.getByText('Missing', { exact: true }).count(), 1);
    assert.equal((await getDocuments()).missing, 3);
    await assertWorklistCount(3);

    await nameInput.fill('Closing');
    await fileInput.setInputFiles({ name: 'payload.exe', mimeType: 'application/octet-stream', buffer: pdf });
    await form.getByRole('button', { name: 'Upload document', exact: true }).click();
    await form.getByText('Choose a PDF, PNG, JPG, or JPEG file.', { exact: true }).waitFor();
    assert.equal(await closingRow.getByText('Missing', { exact: true }).count(), 1);

    await fileInput.setInputFiles({ name: 'closing.pdf', mimeType: 'application/pdf', buffer: pdf });
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle' }),
      form.getByRole('button', { name: 'Upload document', exact: true }).click(),
    ]);
    assert.equal(await closingRow.getByText('Received', { exact: true }).count(), 1);
    await section.getByText('closing.pdf', { exact: true }).waitFor();
    assert.equal(await section.getByRole('button', { name: 'Delete Closing file', exact: true }).count(), 1);

    const downloaded = page.waitForEvent('download');
    await closingRow.getByRole('link', { name: 'Download', exact: true }).click();
    assert.equal((await downloaded).suggestedFilename(), 'closing.pdf');

    await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle' }),
      section.getByRole('button', { name: 'Delete Closing file', exact: true }).click(),
    ]);
    assert.equal(await closingRow.getByText('Missing', { exact: true }).count(), 1);
    assert.equal(await section.getByRole('button', { name: 'Delete Closing file', exact: true }).count(), 0);
    const activity = page.locator('#activity-list');
    await activity.getByText('Document uploaded', { exact: true }).first().waitFor();
    await activity.getByText('Document deleted', { exact: true }).first().waitFor();
    const finalTitle = await getTitle();
    assert.equal(finalTitle.documents.find((document) => document.name === 'Closing').status, 'missing');
    assert.equal(finalTitle.activity.at(-1).type, 'document-delete');
    assert.ok(finalTitle.activity.some((entry) => entry.type === 'document-upload' && entry.note.includes('closing.pdf')));
    assert.equal((await getDocuments()).missing, 3);
    await assertWorklistCount(3);
  } finally {
    await browser.close();
  }
} else {
  throw new Error(`Unknown mode: ${mode}`);
}
