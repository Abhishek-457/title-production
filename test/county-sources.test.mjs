import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { openCountySourceStore } from '../src/county-sources.mjs';

const temporaryFile = (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'county-sources-'));
  return join(directory, 'sources.json');
};

test('unit:county-source-directory refuses invalid input without changing the store', async (t) => {
  const file = temporaryFile(t);
  const store = openCountySourceStore(file);
  const source = { county: 'Travis', name: 'County Clerk', url: 'https://records.example.com' };
  const invalid = [
    { ...source, county: undefined },
    { ...source, county: 7 },
    { ...source, county: ' ' },
    { ...source, name: undefined },
    { ...source, name: 7 },
    { ...source, name: ' ' },
    { ...source, url: undefined },
    { ...source, url: 7 },
    { ...source, url: 'not-a-url' },
    { ...source, url: 'ftp://records.example.com' },
    { ...source, coverageNote: 7 },
    { ...source, retrievalGuidance: [] },
  ];

  for (const input of invalid) {
    assert.match(store.save(input).error, / county\.| name\.| http or https URL\.| must be text\./);
    assert.equal(existsSync(file), false, input);
    assert.deepEqual(store.list(), []);
  }
});

test('unit:county-source-directory saves a source and reopens it', async (t) => {
  const file = temporaryFile(t);
  const store = openCountySourceStore(file);
  const saved = store.save({
    county: 'Travis',
    name: 'County Clerk',
    url: 'https://records.example.com/',
    coverageNote: ' Deeds since 1840 ',
    retrievalGuidance: ' Search grantor first ',
  }).source;

  assert.deepEqual(saved, {
    county: 'Travis',
    name: 'County Clerk',
    url: 'https://records.example.com/',
    coverageNote: 'Deeds since 1840',
    retrievalGuidance: 'Search grantor first',
  });
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), [saved]);
  assert.deepEqual(openCountySourceStore(file).list(), [saved]);
});

test('unit:county-source-directory matches county names case-insensitively', async (t) => {
  const file = temporaryFile(t);
  const store = openCountySourceStore(file);
  const saved = store.save({ county: 'Travis', name: 'County Clerk', url: 'https://records.example.com' }).source;

  assert.deepEqual(store.list(' TRAVIS ').map((source) => source.name), ['County Clerk']);
  assert.deepEqual(store.list('tRaViS'), [saved]);
  assert.deepEqual(store.list('Williamson'), []);
});

test('unit:county-source-directory replaces a matching county and name on update', async (t) => {
  const file = temporaryFile(t);
  const store = openCountySourceStore(file);
  store.save({ county: 'Travis', name: 'County Clerk', url: 'https://old.example.com' });
  const updated = store.save({
    county: 'TRAVIS',
    name: 'county clerk',
    url: 'https://new.example.com',
    coverageNote: 'Deeds since 1840',
  }).source;

  assert.deepEqual(store.list('travis'), [updated]);
  assert.equal(updated.url, 'https://new.example.com/');
  assert.deepEqual(openCountySourceStore(file).list(), [updated]);
});
