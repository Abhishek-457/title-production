import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CSV_HEADER, importTitleOrders } from '../src/title-import.mjs';
import { openTitleStore } from '../src/titles.mjs';

const temporaryStore = async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'title-csv-import-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, 'titles.json');
  return { file, store: openTitleStore(file) };
};

test('unit:title-csv-import parses quoted CRLF rows and persists every order once', async (t) => {
  const { file, store } = await temporaryStore(t);
  const csv = `${CSV_HEADER}\r\n"120 Main St, Unit 4",Travis,purchase,"Chen, Maya",Luis Ortega,"First ""National"" Bank",420000,525000,2026-12-31\r\n789 Pine Rd,Williamson,refinance,Noah Patel,Elena Rossi,Second Credit Union,310000,480000,2027-01-15\r\n`;

  const imported = importTitleOrders(store, csv);

  assert.equal(imported.error, undefined);
  assert.deepEqual(imported.titles.map((title) => title.fileNumber), ['TP-0001', 'TP-0002']);
  assert.equal(imported.titles[0].property, '120 Main St, Unit 4');
  assert.equal(imported.titles[0].buyer, 'Chen, Maya');
  assert.equal(imported.titles[0].lender, 'First "National" Bank');
  assert.equal(imported.titles[0].loanAmount, 420000);
  assert.equal(imported.titles[1].transactionType, 'refinance');
  assert.deepEqual(openTitleStore(file).list(), imported.titles);
  assert.equal(new Set(imported.titles.map((title) => title.id)).size, 2);
});

test('unit:title-csv-import rejects a wrong header and an empty CSV without writes', async (t) => {
  const { file, store } = await temporaryStore(t);
  const headerError = `Row 1: Use the header ${CSV_HEADER}.`;

  assert.deepEqual(importTitleOrders(store, 'address,county\n120 Main St,Travis\n'), { error: headerError });
  assert.deepEqual(importTitleOrders(store, ' \r\n'), { error: headerError });
  assert.deepEqual(store.list(), []);
  await assert.rejects(readFile(file, 'utf8'), { code: 'ENOENT' });
});

test('unit:title-csv-import validates every row before creating earlier valid rows', async (t) => {
  const { file, store } = await temporaryStore(t);
  const csv = `${CSV_HEADER}\n120 Main St,Travis,purchase,,,,,,\n789 Pine Rd,Williamson,purchase,Noah Patel,Elena Rossi,Second Credit Union,420000,-1,2027-01-15\n`;

  assert.deepEqual(importTitleOrders(store, csv), {
    error: 'Row 3: Sales price must be a number of 0 or more.',
  });
  assert.deepEqual(store.list(), []);
  await assert.rejects(readFile(file, 'utf8'), { code: 'ENOENT' });
});

test('unit:title-csv-import reports malformed rows with their CSV row number', async (t) => {
  const { file, store } = await temporaryStore(t);

  assert.deepEqual(importTitleOrders(store, `${CSV_HEADER}\n120 Main St,Travis\n`), {
    error: 'Row 2: Expected 9 values; got 2.',
  });
  assert.deepEqual(importTitleOrders(store, `${CSV_HEADER}\n"120 Main St,Travis,purchase,,,,,,,\n`), {
    error: 'Row 2: Close the quoted value.',
  });
  assert.deepEqual(store.list(), []);
  await assert.rejects(readFile(file, 'utf8'), { code: 'ENOENT' });
});
