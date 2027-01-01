import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';

const base = process.env.TARGET_URL;
assert.ok(base, 'TARGET_URL names the running title workspace');
const output = process.env.E2E_SCREENSHOTS_DIR || 'test-results/screenshots/title-document-extraction';
await mkdir(output, { recursive: true });

const documentText = [
  'Lender Package — Oak Street',
  'Property address: 456 Oak Ave',
  'County: Travis County',
  'Parcel ID: 12345-6789',
  'Legal description: Lot 7, Block 2, Oak Hills Subdivision',
  'Buyer: Maya Chen',
  'Seller: Luis Ortega',
  'Lender: First Bank',
  'Loan amount: $420,000',
  'Sales price: $525,000',
  'Closing date: 2026-12-31',
].join('\n');

const fields = [
  { field: 'property', value: '456 Oak Ave', snippet: 'Property address: 456 Oak Ave', page: 1, confidence: 0.98 },
  { field: 'county', value: 'Travis County', snippet: 'County: Travis County', page: 1, confidence: 0.96 },
  { field: 'parcelId', value: '12345-6789', snippet: 'Parcel ID: 12345-6789', page: 1, confidence: 0.94 },
  { field: 'legalDescription', value: 'Lot 7, Block 2, Oak Hills Subdivision', snippet: 'Legal description: Lot 7, Block 2, Oak Hills Subdivision', page: 1, confidence: 0.93 },
  { field: 'buyer', value: 'Maya Chen', snippet: 'Buyer: Maya Chen', page: 1, confidence: 0.99 },
  { field: 'seller', value: 'Luis Ortega', snippet: 'Seller: Luis Ortega', page: 1, confidence: 0.97 },
  { field: 'lender', value: 'First Bank', snippet: 'Lender: First Bank', page: 1, confidence: 0.95 },
  { field: 'loanAmount', value: '$420,000', snippet: 'Loan amount: $420,000', page: 1, confidence: 0.92 },
  { field: 'salesPrice', value: '$525,000', snippet: 'Sales price: $525,000', page: 2, confidence: 0.91 },
  { field: 'closingDate', value: '2026-12-31', snippet: 'Closing date: 2026-12-31', page: 2, confidence: 0.9 },
];

let modelMode = 'ok';
let modelCalls = 0;
const stub = createServer((request, response) => {
  let raw = '';
  request.on('data', (chunk) => { raw += chunk; });
  request.on('end', () => {
    if (request.method !== 'POST' || request.url !== '/v1/chat/completions') {
      response.writeHead(404, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ error: 'not found' }));
      return;
    }
    modelCalls += 1;
    if (modelMode === 'fail') {
      response.writeHead(500, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ error: 'model unavailable' }));
      return;
    }
    const body = JSON.parse(raw);
    assert.equal(body.model, 'title-extraction-test');
    assert.ok(body.messages.some((message) => message.content.includes('456 Oak Ave') && message.content.includes('Closing date: 2026-12-31')));
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ fields }) } }] }));
  });
});

const post = async (path, body) => {
  const response = await fetch(new URL(path, base), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await response.json().catch(() => ({}));
  return { response, json };
};

const getTitle = async (id) => (await (await fetch(new URL(`/api/titles/${id}`, base))).json()).title;

await new Promise((resolve) => stub.listen(0, '127.0.0.1', resolve));
let browser;
try {
  const { port } = stub.address();
  const configured = await post('/api/model-config', { baseUrl: `http://127.0.0.1:${port}/v1`, model: 'title-extraction-test' });
  assert.equal(configured.response.status, 200, 'the model is configured through the app');

  const created = await post('/api/titles', { property: 'Pending extraction', county: 'Travis', transactionType: 'purchase' });
  assert.equal(created.response.status, 201);
  const id = created.json.title.id;

  const uploaded = await post(`/api/titles/${id}/documents`, { name: 'Lender package', text: documentText });
  assert.equal(uploaded.response.status, 201);
  assert.equal(uploaded.json.title.documents[0].id, 'D-1');

  const extracted = await post(`/api/titles/${id}/documents/0/extract`);
  assert.equal(extracted.response.status, 200);
  const extraction = extracted.json.extraction;
  assert.equal(extraction.model, 'title-extraction-test');
  assert.equal(extraction.documentId, 'D-1');
  assert.equal(extraction.fields.length, 10);
  for (const field of extraction.fields) {
    assert.ok(field.value !== null && field.value !== '');
    assert.ok(field.citation.snippet.length > 0);
    assert.ok(field.confidence > 0 && field.confidence <= 1);
  }
  assert.equal(extraction.fields.find((field) => field.field === 'county').value, 'Travis');
  assert.equal(extraction.fields.find((field) => field.field === 'loanAmount').value, 420000);
  assert.equal(modelCalls, 1);

  const afterExtraction = await getTitle(id);
  assert.equal(afterExtraction.property, 'Pending extraction');
  assert.equal(afterExtraction.buyer, null);
  const extractionActivity = afterExtraction.activity.find((entry) => entry.action === 'extraction');
  assert.equal(extractionActivity.documentId, 'D-1');
  assert.equal(extractionActivity.model, 'title-extraction-test');

  browser = await chromium.launch({ headless: true });
  for (const width of [390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : 900 } });
    try {
      const response = await page.goto(new URL(`/titles/${id}`, base).toString(), { waitUntil: 'networkidle' });
      assert.equal(response.status(), 200);
      await page.getByRole('heading', { name: 'Review extracted fields' }).waitFor();
      const panel = page.locator('.extraction-panel');
      await panel.waitFor();
      assert.equal(await panel.locator('.extraction-field').count(), 5, `the review list starts capped at ${width}px`);
      await panel.getByRole('button', { name: 'Show 5 more' }).click();
      assert.equal(await panel.locator('.extraction-field').count(), 10, `the review list expands at ${width}px`);
      await panel.getByRole('button', { name: 'Show fewer' }).click();
      assert.equal(await panel.locator('.extraction-field').count(), 5, `the review list collapses at ${width}px`);
      await panel.getByRole('button', { name: 'Show 5 more' }).click();
      assert.equal(await page.locator('h1').count(), 1, 'one h1');
      assert.ok((await panel.locator('.extraction-field[data-field="buyer"] .citation').innerText()).includes('Buyer: Maya Chen'));
      assert.ok((await panel.innerText()).includes('98%'));
      assert.ok((await panel.innerText()).includes('p. 1'));
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.ok(overflow <= 0, `no horizontal scroll at ${width}px: ${overflow}`);
      const smallTargets = await page.locator('button:visible, input:visible, select:visible, textarea:visible').evaluateAll((elements) => elements
        .filter((element) => element.getBoundingClientRect().height < 40)
        .map((element) => element.textContent || element.getAttribute('name')));
      assert.deepEqual(smallTargets, [], `touch targets are at least 40px at ${width}px`);

      if (width === 390) {
        const seller = panel.locator('.extraction-field[data-field="seller"]');
        await seller.getByRole('button', { name: 'Reject' }).click();
        await seller.getByText('Rejected').waitFor();
        const afterReject = await getTitle(id);
        assert.equal(afterReject.seller, null, 'rejecting a field leaves the order unchanged');
        assert.equal(afterReject.documents[0].extraction.fields.find((field) => field.field === 'seller').decision, 'rejected');
        const rejection = afterReject.activity.find((entry) => entry.action === 'rejection');
        assert.equal(rejection.documentId, 'D-1');
        assert.equal(rejection.model, 'title-extraction-test');
        await page.locator('#activity').getByText('Rejected Seller from Lender package with title-extraction-test.', { exact: true }).waitFor();
        await page.reload({ waitUntil: 'networkidle' });
        await panel.getByRole('button', { name: 'Show 5 more' }).click();
        await panel.locator('.extraction-field[data-field="seller"]').getByText('Rejected').waitFor();

        const property = panel.locator('.extraction-field[data-field="property"]');
        await property.getByRole('button', { name: 'Accept' }).click();
        await property.getByText('Accepted').waitFor();
        await page.getByText('Added Property address to the order.').waitFor();
        assert.equal(await property.locator('.field-value').count(), 0, 'accepted property value leaves the review row');
        assert.equal(await property.locator('.citation').count(), 0, 'accepted property citation is collapsed');
        assert.equal(await page.getByText('456 Oak Ave', { exact: true }).count(), 1, 'accepted property appears once');
        await page.locator('#activity').getByText('Accepted Property address from Lender package with title-extraction-test.', { exact: true }).waitFor();

        const county = panel.locator('.extraction-field[data-field="county"]');
        await county.getByRole('button', { name: 'Accept' }).click();
        await county.getByText('Accepted').waitFor();
        await page.getByText('Added County to the order.').waitFor();
        assert.equal(await county.locator('.field-value').count(), 0, 'accepted county value leaves the review row');
        assert.equal(await page.getByText('Travis County', { exact: true }).count(), 1, 'accepted county appears once');
        await page.locator('#activity').getByText('Accepted County from Lender package with title-extraction-test.', { exact: true }).waitFor();
        const afterAccept = await getTitle(id);
        assert.equal(afterAccept.property, '456 Oak Ave');
        assert.equal(afterAccept.county, 'Travis');
        assert.equal(afterAccept.seller, null);
        assert.equal(afterAccept.buyer, null);
        assert.equal(afterAccept.loanAmount, null);
      }
      if (width === 1280) {
        const loanAmount = panel.locator('.extraction-field[data-field="loanAmount"]');
        await loanAmount.getByRole('button', { name: 'Accept' }).click();
        await loanAmount.getByText('Accepted').waitFor();
        assert.equal(await loanAmount.locator('.field-value').count(), 0, 'accepted amount leaves the review row');
        await page.locator('#activity').getByText('Accepted Loan amount from Lender package with title-extraction-test.', { exact: true }).waitFor();
        const afterAccept = await getTitle(id);
        assert.equal(afterAccept.loanAmount, 420000);
        assert.equal(afterAccept.property, '456 Oak Ave');
      }
      await page.evaluate(() => {
        document.scrollingElement.style.scrollBehavior = 'auto';
        document.scrollingElement.scrollTop = 0;
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      });
      await page.screenshot({ path: join(output, `order-detail-${width}.png`), fullPage: true });
    } finally {
      await page.close();
    }
  }

  const afterReview = await getTitle(id);
  const acceptances = afterReview.activity.filter((entry) => entry.action === 'acceptance');
  assert.equal(acceptances.length, 3);
  assert.ok(acceptances.every((entry) => entry.documentId === 'D-1' && entry.model === 'title-extraction-test'));
  assert.equal(afterReview.activity.filter((entry) => entry.action === 'rejection').length, 1);

  const noText = await post(`/api/titles/${id}/documents`, { name: 'No text yet' });
  assert.equal(noText.response.status, 201);
  const beforeNoText = JSON.stringify(await getTitle(id));
  const refusedNoText = await post(`/api/titles/${id}/documents/1/extract`);
  assert.equal(refusedNoText.response.status, 400);
  assert.equal(refusedNoText.json.error, 'Add document text before extracting.');
  assert.equal(JSON.stringify(await getTitle(id)), beforeNoText);

  const failedUpload = await post(`/api/titles/${id}/documents`, { name: 'Second package', text: documentText });
  assert.equal(failedUpload.response.status, 201);
  modelMode = 'fail';
  const beforeFailure = JSON.stringify(await getTitle(id));
  const failed = await post(`/api/titles/${id}/documents/2/extract`);
  assert.equal(failed.response.status, 502);
  assert.match(failed.json.error, /^AI extraction failed\./);
  assert.equal(JSON.stringify(await getTitle(id)), beforeFailure);
  assert.equal(modelCalls, 2);
  modelMode = 'ok';
} finally {
  if (browser) await browser.close();
  await new Promise((resolve) => stub.close(resolve));
}
