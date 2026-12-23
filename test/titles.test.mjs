import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openTitleStore } from '../src/titles.mjs';

const temporaryFile = async (t, name = 'titles.json') => {
  const directory = await mkdtemp(join(tmpdir(), 'title-order-store-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return join(directory, name);
};

test('unit:title-order-store saves every intake field with a generated file number and open status', async (t) => {
  const file = await temporaryFile(t);
  const store = openTitleStore(file);
  const created = store.create({
    property: '456 Oak Ave',
    county: 'Travis',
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
    transactionType: 'refinance',
    buyer: 'Maya Chen',
    seller: 'Luis Ortega',
    lender: 'First Bank',
    loanAmount: 420000,
    salesPrice: 525000,
    closingDate: '2026-12-31',
    status: 'open',
  });
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), [created.title]);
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
