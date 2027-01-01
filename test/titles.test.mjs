import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { filterTitles, openTitleStore, validateTitleFilters } from '../src/titles.mjs';

const execFileAsync = promisify(execFile);

const temporaryFile = async (t, name = 'titles.json') => {
  const directory = await mkdtemp(join(tmpdir(), 'title-order-store-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return join(directory, name);
};

test('unit:title-worklist-filters validates stages and closing-before dates', () => {
  assert.deepEqual(validateTitleFilters({
    status: 'open',
    county: '  Travis  ',
    closingBefore: '2026-12-31',
    q: '  Main Street  ',
  }), {
    filters: { status: 'open', county: 'Travis', closingBefore: '2026-12-31', q: 'Main Street' },
  });
  assert.deepEqual(validateTitleFilters({}), {
    filters: { status: '', county: '', closingBefore: '', q: '' },
  });
  assert.equal(validateTitleFilters({ status: 'funding' }).error, 'Choose a valid status: Open, Search, Exam, Curative, Clear, Complete.');
  for (const status of ['funding', 'open,search']) {
    assert.match(validateTitleFilters({ status }).error, /Choose a valid status/);
  }
  for (const closingBefore of ['2026-02-30', '12/31/2026', '2026-13-01']) {
    assert.match(validateTitleFilters({ closingBefore }).error, /Closing before must be a date/);
  }
});

test('unit:title-worklist-filters matches each filter and their intersection', () => {
  const titles = [
    { id: 'T-1', fileNumber: 'TP-0001', property: '120 Main St', county: 'Travis', closingDate: '2026-12-31', status: 'open' },
    { id: 'T-2', fileNumber: 'TP-0002', property: '456 Oak Ave', county: 'Williamson', closingDate: '2026-12-25', status: 'search' },
    { id: 'T-3', fileNumber: 'TP-0003', property: '789 Pine Rd', county: 'Travis', closingDate: '2027-01-15', status: 'open' },
    { id: 'T-4', fileNumber: 'TP-0004', property: 'No closing date', county: 'Travis', closingDate: null, status: 'complete' },
  ];
  const original = structuredClone(titles);
  const ids = (filters) => filterTitles(titles, validateTitleFilters(filters).filters).map((title) => title.id);

  assert.deepEqual(ids({ status: 'open' }), ['T-1', 'T-3']);
  assert.deepEqual(ids({ county: 'tRaViS' }), ['T-1', 'T-3', 'T-4']);
  assert.deepEqual(ids({ closingBefore: '2026-12-31' }), ['T-1', 'T-2']);
  assert.deepEqual(ids({ q: 'main st' }), ['T-1']);
  assert.deepEqual(ids({ q: 'tp-0002' }), ['T-2']);
  assert.deepEqual(ids({ status: 'open', county: 'TRAVIS', closingBefore: '2026-12-31', q: 'main' }), ['T-1']);
  assert.deepEqual(ids({ q: 'does not exist' }), []);
  assert.deepEqual(titles, original);
});

test('unit:title-order-store saves every intake field with a generated file number and open status', async (t) => {
  const file = await temporaryFile(t);
  const store = openTitleStore(file);
  const created = store.create({
    property: '456 Oak Ave',
    county: 'Travis',
    parcelId: 'P-100',
    legalDescription: 'Lot 7, Block 2',
    transactionType: 'refinance',
    buyer: 'Maya Chen',
    seller: 'Luis Ortega',
    lender: 'First Bank',
    loanAmount: '420000',
    salesPrice: 525000,
    closingDate: '2026-12-31',
  });

  assert.equal(created.error, undefined);
  assert.deepEqual(created.title, {
    id: 'T-1',
    fileNumber: 'TP-0001',
    property: '456 Oak Ave',
    county: 'Travis',
    parcelId: 'P-100',
    legalDescription: 'Lot 7, Block 2',
    transactionType: 'refinance',
    buyer: 'Maya Chen',
    seller: 'Luis Ortega',
    lender: 'First Bank',
    loanNumber: null,
    loanAmount: 420000,
    salesPrice: 525000,
    closingDate: '2026-12-31',
    status: 'open',
    activity: [],
    documents: [],
  });
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), [created.title]);
});

test('unit:title-order-documents adds trimmed missing documents and persists the full workload', async (t) => {
  const file = await temporaryFile(t);
  const store = openTitleStore(file);
  const created = store.create({ property: '18 Document Way', county: 'Travis' });
  const names = ['Warranty deed', 'Loan payoff', 'Owner affidavit', 'Tax certificate', 'HOA estoppel', 'Survey'];

  for (const [index, name] of names.entries()) {
    const added = store.addDocument(created.title.id, `  ${name}  `);
    assert.equal(added.error, undefined);
    assert.deepEqual(added.title.documents.at(-1), { id: `D-${index + 1}`, name, status: 'missing', receivedAt: null });
  }

  const saved = openTitleStore(file).get(created.title.id);
  assert.deepEqual(saved.documents, names.map((name, index) => ({ id: `D-${index + 1}`, name, status: 'missing', receivedAt: null })));
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8'))[0].documents, saved.documents);
});

test('unit:title-order-documents refuses an empty name without changing memory or disk', async (t) => {
  const file = await temporaryFile(t);
  const store = openTitleStore(file);
  const created = store.create({ property: '18 Document Way', county: 'Travis' });
  store.addDocument(created.title.id, 'Warranty deed');
  const before = structuredClone(store.get(created.title.id));
  const savedBefore = await readFile(file, 'utf8');

  for (const name of ['', '   ', null, 42]) {
    assert.deepEqual(store.addDocument(created.title.id, name), { error: 'Add a document name.' });
    assert.deepEqual(store.get(created.title.id), before);
    assert.equal(await readFile(file, 'utf8'), savedBefore);
  }
  assert.equal(store.addDocument('T-999', 'Warranty deed'), null);
});

test('unit:title-order-documents marks one document received and persists its timestamp', async (t) => {
  const file = await temporaryFile(t);
  const store = openTitleStore(file);
  const created = store.create({ property: '18 Document Way', county: 'Travis' });
  store.addDocument(created.title.id, 'Warranty deed');
  store.addDocument(created.title.id, 'Loan payoff');

  const received = store.receiveDocument(created.title.id, 0);
  assert.equal(received.title.documents[0].name, 'Warranty deed');
  assert.equal(received.title.documents[0].status, 'received');
  assert.equal(new Date(received.title.documents[0].receivedAt).toISOString(), received.title.documents[0].receivedAt);
  assert.deepEqual(received.title.documents[1], { id: 'D-2', name: 'Loan payoff', status: 'missing', receivedAt: null });

  const saved = openTitleStore(file).get(created.title.id);
  assert.deepEqual(saved, received.title);
  assert.equal(store.receiveDocument(created.title.id, 2), null);
  assert.equal(store.receiveDocument('T-999', 0), null);
  assert.deepEqual(store.get(created.title.id), saved);
});

test('unit:title-duplicate-intake matches normalized property and loan numbers without mutating the store', async (t) => {
  const file = await temporaryFile(t);
  const store = openTitleStore(file);
  const original = store.create({ property: '120 Main St.', county: 'Travis', loanNumber: 'LN-001' }).title;
  const before = await readFile(file, 'utf8');

  const duplicate = store.create({ property: '  120   MAIN st ', county: 'Travis', loanNumber: ' ln 001 ' });

  assert.equal(duplicate.title, undefined);
  assert.deepEqual(duplicate.duplicates, [{
    id: original.id,
    fileNumber: original.fileNumber,
    property: original.property,
    loanNumber: original.loanNumber,
  }]);
  assert.deepEqual(store.list(), [original]);
  assert.equal(await readFile(file, 'utf8'), before);
});

test('unit:title-duplicate-intake creates a matching order only with an explicit override', async (t) => {
  const file = await temporaryFile(t);
  const store = openTitleStore(file);
  const original = store.create({ property: '120 Main St', county: 'Travis', loanNumber: 'LN-001' }).title;

  const blocked = store.create({ property: '120 Main St', county: 'Travis', loanNumber: 'LN-001' });
  const overridden = store.create({ property: '120 Main St', county: 'Travis', loanNumber: 'LN-001', overrideDuplicates: true });

  assert.equal(blocked.title, undefined);
  assert.equal(blocked.duplicates.length, 1);
  assert.equal(overridden.error, undefined);
  assert.equal(overridden.duplicates, undefined);
  assert.notEqual(overridden.title.id, original.id);
  assert.notEqual(overridden.title.fileNumber, original.fileNumber);
  assert.deepEqual(store.list(), [original, overridden.title]);
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), [original, overridden.title]);
});

test('unit:title-duplicate-intake allows missing or distinct values and rejects invalid loan numbers without writes', async (t) => {
  const file = await temporaryFile(t);
  const store = openTitleStore(file);
  const original = store.create({ property: '120 Main St', county: 'Travis', loanNumber: 'LN-001' }).title;
  const missing = store.create({ property: '120 Main St', county: 'Travis' });
  const blank = store.create({ property: '120 Main St', county: 'Travis', loanNumber: '   ' });
  const distinctProperty = store.create({ property: '121 Main St', county: 'Travis', loanNumber: 'LN-001' });
  const distinctLoan = store.create({ property: '120 Main St', county: 'Travis', loanNumber: 'LN-002' });

  assert.equal(missing.title.loanNumber, null);
  assert.equal(blank.title.loanNumber, null);
  assert.equal(distinctProperty.error, undefined);
  assert.equal(distinctLoan.error, undefined);
  const before = await readFile(file, 'utf8');
  for (const loanNumber of [42, true, {}, []]) {
    assert.equal(store.create({ property: '120 Main St', county: 'Travis', loanNumber }).error, 'Loan number must be text.');
  }
  assert.equal(store.list().length, 5);
  assert.deepEqual(store.list()[0], original);
  assert.equal(await readFile(file, 'utf8'), before);
});

test('unit:title-order-store persists orders and reads them after a restart', async (t) => {
  const file = await temporaryFile(t);
  const first = openTitleStore(file);
  const created = first.create({ property: '120 Main St', county: 'Travis' });

  const reopened = openTitleStore(file);
  assert.deepEqual(reopened.list(), [created.title]);
  assert.deepEqual(reopened.get(created.title.id), created.title);
});

test('unit:title-order-store gives every order a unique file number and id across restarts', async (t) => {
  const file = await temporaryFile(t);
  const first = openTitleStore(file);
  const one = first.create({ property: '1 A St', county: 'Travis' });
  const two = first.create({ property: '2 B St', county: 'Travis' });

  const reopened = openTitleStore(file);
  const three = reopened.create({ property: '3 C St', county: 'Travis' });
  const orders = [one.title, two.title, three.title];

  assert.deepEqual(orders.map((order) => order.id), ['T-1', 'T-2', 'T-3']);
  assert.deepEqual(orders.map((order) => order.fileNumber), ['TP-0001', 'TP-0002', 'TP-0003']);
  assert.equal(new Set(orders.map((order) => order.fileNumber)).size, 3);
  assert.equal(reopened.list().length, 3);
});

test('unit:title-order-store persists completion across a restart', async (t) => {
  const file = await temporaryFile(t);
  const store = openTitleStore(file);
  const created = store.create({ property: '120 Main St', county: 'Travis' });

  const completed = store.complete(created.title.id);
  assert.equal(completed.status, 'complete');
  assert.equal(openTitleStore(file).get(created.title.id).status, 'complete');
  assert.equal(openTitleStore(file).complete('T-999'), null);
});

test('unit:title-order-store refuses invalid input without creating the file', async (t) => {
  const file = await temporaryFile(t);
  const store = openTitleStore(file);

  assert.equal(store.create({ county: 'Travis' }).error, 'Add a property and county.');
  assert.equal(store.create({ property: '1 A St', county: 'Travis', transactionType: 'lease' }).error, 'Transaction type must be purchase or refinance.');
  assert.equal(store.create({ property: '1 A St', county: 'Travis', loanAmount: 'abc' }).error, 'Loan amount must be a number of 0 or more.');
  assert.equal(store.create({ property: '1 A St', county: 'Travis', salesPrice: -1 }).error, 'Sales price must be a number of 0 or more.');
  assert.equal(store.create({ property: '1 A St', county: 'Travis', closingDate: '2026-02-30' }).error, 'Closing date must be a date like 2026-12-31.');
  assert.deepEqual(store.list(), []);
  await assert.rejects(readFile(file, 'utf8'), { code: 'ENOENT' });
});

test('unit:title-order-store starts empty when the file is missing and refuses corrupt files', async (t) => {
  const file = await temporaryFile(t);
  const store = openTitleStore(file);
  assert.deepEqual(store.list(), []);
  assert.equal(store.create({ property: '1 A St', county: 'Travis' }).title.fileNumber, 'TP-0001');

  const corrupt = join(file, '..', 'corrupt.json');
  await writeFile(corrupt, '{ not json');
  assert.throws(() => openTitleStore(corrupt), /not valid JSON/);

  const notArray = join(file, '..', 'not-array.json');
  await writeFile(notArray, '{"titles": []}');
  assert.throws(() => openTitleStore(notArray), /JSON array/);
});

test('unit:title-order-store accepts purchase and refinance and stores blank optional fields as null', async (t) => {
  const file = await temporaryFile(t);
  const store = openTitleStore(file);
  const purchase = store.create({
    property: '1 A St',
    county: 'Travis',
    transactionType: 'Purchase',
    buyer: '   ',
    loanAmount: '',
    closingDate: '',
  });
  const refinance = store.create({ property: '2 B St', county: 'Travis', transactionType: 'refinance' });

  assert.equal(purchase.title.transactionType, 'purchase');
  assert.equal(purchase.title.buyer, null);
  assert.equal(purchase.title.loanAmount, null);
  assert.equal(purchase.title.closingDate, null);
  assert.equal(refinance.title.transactionType, 'refinance');
});

test('unit:title-order-pipeline records and persists the full status workload with times and notes', async (t) => {
  const file = await temporaryFile(t);
  const store = openTitleStore(file);
  const created = store.create({ property: '120 Main St', county: 'Travis' });
  const stages = ['search', 'exam', 'curative', 'clear', 'complete'];

  stages.forEach((status, index) => {
    const changed = store.changeStatus(created.title.id, status, `Note ${index + 1}`);
    assert.equal(changed.error, undefined);
    assert.equal(changed.title.status, status);
  });

  const saved = openTitleStore(file).get(created.title.id);
  assert.equal(saved.status, 'complete');
  assert.deepEqual(saved.activity.map(({ status, note }) => ({ status, note })), stages.map((status, index) => ({
    status,
    note: `Note ${index + 1}`,
  })));
  assert.equal(saved.activity.length, 5);
  saved.activity.forEach((entry) => assert.equal(new Date(entry.at).toISOString(), entry.at));
});

test('unit:title-order-pipeline refuses an unknown stage without changing memory or disk', async (t) => {
  const file = await temporaryFile(t);
  const store = openTitleStore(file);
  const created = store.create({ property: '120 Main St', county: 'Travis' });
  store.changeStatus(created.title.id, 'search', 'Search started');
  const before = structuredClone(store.get(created.title.id));
  const savedBefore = await readFile(file, 'utf8');

  const refused = store.changeStatus(created.title.id, 'funding', 'Do not save this');

  assert.match(refused.error, /Unknown status/);
  assert.deepEqual(store.get(created.title.id), before);
  assert.equal(await readFile(file, 'utf8'), savedBefore);
});

test('unit:title-order-pipeline supports inverse stages and logs legacy completion', async (t) => {
  const file = await temporaryFile(t);
  const store = openTitleStore(file);
  const created = store.create({ property: '120 Main St', county: 'Travis' });

  store.changeStatus(created.title.id, 'exam', 'Examination started');
  const reopened = store.changeStatus(created.title.id, 'open', 'Returned to intake');
  assert.equal(reopened.title.status, 'open');
  assert.equal(reopened.title.activity.at(-1).note, 'Returned to intake');

  const completed = store.complete(created.title.id);
  assert.equal(completed.status, 'complete');
  const saved = openTitleStore(file).get(created.title.id);
  assert.deepEqual(saved.activity.map((entry) => entry.status), ['exam', 'open', 'complete']);
  assert.equal(saved.activity.at(-1).note, null);
  assert.equal(new Date(saved.activity.at(-1).at).toISOString(), saved.activity.at(-1).at);
  assert.equal(store.changeStatus('T-999', 'search'), null);
});

test('unit:title-order-edit updates every detail, preserves identity and prior activity, and survives reload', async (t) => {
  const file = await temporaryFile(t);
  const store = openTitleStore(file);
  const created = store.create({
    property: '456 Oak Ave',
    county: 'Travis',
    transactionType: 'purchase',
    buyer: 'Maya Chen',
    seller: 'Luis Ortega',
    lender: 'First Bank',
    loanNumber: 'LN-100',
    loanAmount: 420000,
    salesPrice: 525000,
    closingDate: '2026-12-31',
  });
  store.changeStatus(created.title.id, 'search', 'County search ordered');
  const priorActivity = structuredClone(store.get(created.title.id).activity);
  const input = {
    property: '900 Cedar Ave',
    county: 'Williamson',
    transactionType: 'refinance',
    buyer: 'Avery Jordan',
    seller: 'Riley Smith',
    lender: 'Second Credit Union',
    loanAmount: '375000.50',
    salesPrice: 610000,
    closingDate: '2027-02-28',
  };

  const updated = store.update(created.title.id, input);

  assert.equal(updated.error, undefined);
  assert.equal(updated.title.id, created.title.id);
  assert.equal(updated.title.fileNumber, created.title.fileNumber);
  assert.equal(updated.title.status, 'search');
  assert.equal(updated.title.loanNumber, 'LN-100');
  assert.deepEqual({
    property: updated.title.property,
    county: updated.title.county,
    transactionType: updated.title.transactionType,
    buyer: updated.title.buyer,
    seller: updated.title.seller,
    lender: updated.title.lender,
    loanAmount: updated.title.loanAmount,
    salesPrice: updated.title.salesPrice,
    closingDate: updated.title.closingDate,
  }, { ...input, loanAmount: 375000.5 });
  assert.equal(updated.title.activity.length, 2);
  assert.deepEqual(updated.title.activity[0], priorActivity[0]);
  assert.equal(updated.title.activity[1].status, 'edit');
  assert.equal(updated.title.activity[1].note, 'Order details edited.');
  assert.equal(new Date(updated.title.activity[1].at).toISOString(), updated.title.activity[1].at);
  assert.deepEqual(openTitleStore(file).get(created.title.id), updated.title);
});

test('unit:title-order-edit refuses invalid details and unknown ids without changing memory or disk', async (t) => {
  const file = await temporaryFile(t);
  const store = openTitleStore(file);
  const created = store.create({ property: '120 Main St', county: 'Travis', loanAmount: 1000 });
  store.changeStatus(created.title.id, 'exam', 'Examination started');
  const valid = {
    property: '120 Main St',
    county: 'Travis',
    transactionType: 'purchase',
    buyer: 'Maya Chen',
    seller: 'Luis Ortega',
    lender: 'First Bank',
    loanAmount: 1000,
    salesPrice: 2000,
    closingDate: '2026-12-31',
  };
  const cases = [
    [{ ...valid, property: undefined }, 'Add a property and county.'],
    [{ ...valid, county: '' }, 'Add a property and county.'],
    [{ ...valid, loanAmount: -1 }, 'Loan amount must be a number of 0 or more.'],
    [{ ...valid, salesPrice: 'not-money' }, 'Sales price must be a number of 0 or more.'],
    [{ ...valid, closingDate: '2026-02-30' }, 'Closing date must be a date like 2026-12-31.'],
  ];
  const before = structuredClone(store.list());
  const savedBefore = await readFile(file, 'utf8');

  for (const [input, message] of cases) {
    assert.deepEqual(store.update(created.title.id, input), { error: message });
    assert.deepEqual(store.list(), before);
    assert.equal(await readFile(file, 'utf8'), savedBefore);
  }
  assert.equal(store.update('T-999', valid), null);
  assert.deepEqual(store.list(), before);
  assert.equal(await readFile(file, 'utf8'), savedBefore);
});

test('unit:title-order-edit supports an inverse edit and appends one timed entry per save', async (t) => {
  const file = await temporaryFile(t);
  const store = openTitleStore(file);
  const original = {
    property: '120 Main St',
    county: 'Travis',
    transactionType: 'purchase',
    buyer: 'Maya Chen',
    seller: 'Luis Ortega',
    lender: 'First Bank',
    loanAmount: 1000,
    salesPrice: 2000,
    closingDate: '2026-12-31',
  };
  const created = store.create(original);
  store.update(created.title.id, { ...original, property: '900 Cedar Ave', county: 'Williamson' });

  const restored = store.update(created.title.id, original);

  assert.equal(restored.title.property, original.property);
  assert.equal(restored.title.county, original.county);
  assert.equal(restored.title.id, created.title.id);
  assert.equal(restored.title.fileNumber, created.title.fileNumber);
  assert.equal(restored.title.status, 'open');
  assert.equal(restored.title.activity.length, 2);
  assert.ok(restored.title.activity.every((entry) => entry.status === 'edit' && entry.note === 'Order details edited.'));
  assert.ok(restored.title.activity.every((entry) => new Date(entry.at).toISOString() === entry.at));
  assert.deepEqual(openTitleStore(file).get(created.title.id), restored.title);
});

test('unit:e2e-title-order-intake-pinned joins TARGET_URL and /api/titles and keeps the cap and expanding-count assertions', { timeout: 60_000 }, async (t) => {
  const caseFile = JSON.parse(await readFile(new URL('../e2e/cases/title-order-intake.json', import.meta.url), 'utf8'));
  const capStep = caseFile.steps.find((step) => step.kind === 'command' && step.name.includes('caps a list over five rows'));
  assert.ok(capStep, 'title-order-intake has a worklist-cap command step');

  const titles = [];
  let htmlOptions = {};
  const server = createServer((request, response) => {
    if (request.method === 'GET' && request.url === '/api/titles') {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ titles, open: titles.length }));
      return;
    }
    if (request.method === 'POST' && request.url === '/api/titles') {
      let raw = '';
      request.on('data', (chunk) => { raw += chunk; });
      request.on('end', () => {
        const body = JSON.parse(raw);
        const title = { id: `T-${titles.length + 1}`, fileNumber: `TP-${String(titles.length + 1).padStart(4, '0')}`, status: 'open', ...body };
        titles.push(title);
        response.writeHead(201, { 'content-type': 'application/json' });
        response.end(JSON.stringify({ title }));
      });
      return;
    }
    if (request.method === 'GET' && request.url === '/') {
      const rows = (list) => list.map((title) => `<li class="order">${title.property}</li>`).join('');
      const shown = titles.slice(0, htmlOptions.cap ?? 5);
      const more = titles.slice(shown.length);
      const label = htmlOptions.label ?? `Show ${more.length} more`;
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end(`<ul class="orders" id="orders-list">${rows(shown)}</ul>${more.length ? `<template id="more-orders">${rows(more)}</template><button>${label}</button>` : ''}`);
      return;
    }
    response.writeHead(404, { 'content-type': 'text/plain' });
    response.end('Not found');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => { server.closeAllConnections?.(); server.close(() => resolve()); }));
  const { port } = server.address();
  const origin = `http://127.0.0.1:${port}`;
  const runCap = (targetUrl) => execFileAsync('/bin/sh', ['-c', capStep.run], { env: { ...process.env, TARGET_URL: targetUrl }, timeout: 30_000 });

  for (const targetUrl of [origin, `${origin}/`]) {
    titles.length = 0;
    htmlOptions = {};
    await runCap(targetUrl);
    assert.equal(titles.length, 6, `the command fills the worklist to six orders for ${targetUrl}`);
  }

  titles.length = 0;
  htmlOptions = { cap: 6 };
  const uncapped = await runCap(origin).then(() => null, (error) => error);
  assert.ok(uncapped, 'the command fails when six rows are shown instead of five');
  assert.equal(uncapped.code, 1);

  titles.length = 0;
  htmlOptions = { label: 'Show 2 more' };
  const wrongCount = await runCap(origin).then(() => null, (error) => error);
  assert.ok(wrongCount, 'the command fails when the expanding count is wrong');
  assert.equal(wrongCount.code, 1);
});
