import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openTitleStore } from '../src/titles.mjs';
import {
  acceptExtraction,
  extractDocument,
  openModelConfig,
  rejectExtraction,
  resolveModelConfig,
} from '../src/title-extraction.mjs';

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

const modelFields = [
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

const setup = async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'title-extraction-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const titlesFile = join(directory, 'titles.json');
  const modelFile = join(directory, 'model.json');
  const store = openTitleStore(titlesFile);
  const modelConfig = openModelConfig(modelFile);
  const created = store.create({ property: 'Pending extraction', county: 'Travis' });
  store.addDocument(created.title.id, 'Lender package', documentText);
  return { titlesFile, modelFile, store, modelConfig, titleId: created.title.id };
};

const configuredModel = (modelConfig) => {
  const saved = modelConfig.set({ baseUrl: 'http://model.test/v1', model: 'test-model' });
  assert.equal(saved.error, undefined);
};

const fakeFetch = (content, check = () => {}) => async (url, options) => {
  const body = JSON.parse(options.body);
  assert.equal(url, 'http://model.test/v1/chat/completions');
  assert.equal(body.model, 'test-model');
  assert.ok(body.messages.some((message) => message.content.includes('456 Oak Ave')));
  check(body);
  return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: typeof content === 'string' ? content : JSON.stringify(content) } }] }) };
};

test('unit:title-document-extraction extracts fields with citations and confidence and records the document and model', async (t) => {
  const { titlesFile, store, modelConfig, titleId } = await setup(t);
  configuredModel(modelConfig);

  const result = await extractDocument({
    store,
    modelConfigStore: modelConfig,
    env: {},
    titleId,
    documentIndex: 0,
    fetchImpl: fakeFetch({ fields: modelFields }),
  });

  assert.equal(result.status, 200);
  assert.equal(result.error, undefined);
  assert.equal(result.extraction.model, 'test-model');
  assert.equal(result.extraction.documentId, 'D-1');
  assert.equal(result.extraction.documentName, 'Lender package');
  assert.equal(result.extraction.fields.length, 10);
  assert.deepEqual(result.extraction.fields[0], {
    field: 'property',
    value: '456 Oak Ave',
    citation: { snippet: 'Property address: 456 Oak Ave', page: 1 },
    confidence: 0.98,
    decision: 'pending',
  });
  assert.equal(result.extraction.fields[1].value, 'Travis');
  assert.equal(result.extraction.fields[7].value, 420000);
  assert.equal(result.extraction.fields[8].value, 525000);
  assert.equal(result.extraction.fields[8].citation.page, 2);
  assert.ok(result.extraction.fields.every((field) => field.citation.snippet && typeof field.confidence === 'number'));

  const title = store.get(titleId);
  assert.equal(title.property, 'Pending extraction');
  assert.equal(title.buyer, null);
  assert.equal(title.loanAmount, null);
  assert.equal(title.documents[0].extraction.model, 'test-model');
  assert.deepEqual(title.activity.map((entry) => entry.action), ['extraction']);
  assert.equal(title.activity[0].documentId, 'D-1');
  assert.equal(title.activity[0].model, 'test-model');
  assert.match(title.activity[0].note, /Extracted 10 fields from Lender package with test-model\./);
  assert.equal(new Date(title.activity[0].at).toISOString(), title.activity[0].at);
  assert.deepEqual(openTitleStore(titlesFile).get(titleId), title);
});

test('unit:title-document-extraction accepts chosen fields and leaves rejected fields unchanged', async (t) => {
  const { titlesFile, store, modelConfig, titleId } = await setup(t);
  configuredModel(modelConfig);
  await extractDocument({ store, modelConfigStore: modelConfig, env: {}, titleId, documentIndex: 0, fetchImpl: fakeFetch({ fields: modelFields }) });

  const rejected = rejectExtraction({ store, titleId, documentIndex: 0, fields: ['seller'] });
  assert.equal(rejected.status, 200);
  assert.equal(store.get(titleId).seller, null);
  assert.equal(store.get(titleId).documents[0].extraction.fields.find((field) => field.field === 'seller').decision, 'rejected');
  assert.equal(store.get(titleId).activity.at(-1).action, 'rejection');
  assert.equal(store.get(titleId).activity.at(-1).documentId, 'D-1');
  assert.equal(store.get(titleId).activity.at(-1).model, 'test-model');

  const accepted = acceptExtraction({ store, titleId, documentIndex: 0, fields: ['property', 'county', 'loanAmount', 'closingDate'] });

  assert.equal(accepted.status, 200);
  assert.equal(accepted.error, undefined);
  const title = store.get(titleId);
  assert.equal(title.property, '456 Oak Ave');
  assert.equal(title.county, 'Travis');
  assert.equal(title.loanAmount, 420000);
  assert.equal(title.closingDate, '2026-12-31');
  assert.equal(title.buyer, null);
  assert.equal(title.seller, null);
  assert.equal(title.salesPrice, null);
  const decisions = Object.fromEntries(title.documents[0].extraction.fields.map((field) => [field.field, field.decision]));
  assert.equal(decisions.property, 'accepted');
  assert.equal(decisions.loanAmount, 'accepted');
  assert.equal(decisions.buyer, 'pending');
  assert.equal(decisions.seller, 'rejected');
  const acceptance = title.activity.at(-1);
  assert.equal(acceptance.action, 'acceptance');
  assert.equal(acceptance.documentId, 'D-1');
  assert.equal(acceptance.model, 'test-model');
  assert.deepEqual(acceptance.fields, ['property', 'county', 'loanAmount', 'closingDate']);
  assert.match(acceptance.note, /Accepted Property address, County, Loan amount, Closing date from Lender package with test-model\./);
  assert.equal(title.activity.at(-2).action, 'rejection');
  assert.deepEqual(openTitleStore(titlesFile).get(titleId), title);

  const before = structuredClone(title);
  const savedBefore = await readFile(titlesFile, 'utf8');
  assert.deepEqual(acceptExtraction({ store, titleId, documentIndex: 0, fields: [] }), { status: 400, error: 'Choose at least one field to accept.' });
  assert.deepEqual(acceptExtraction({ store, titleId, documentIndex: 0, fields: ['buyer', 'notAField'] }), { status: 400, error: 'That field is not in this extraction.' });
  assert.deepEqual(store.get(titleId), before);
  assert.equal(await readFile(titlesFile, 'utf8'), savedBefore);
});

test('unit:title-document-extraction refuses an unconfigured model and a failed call without changing the order', async (t) => {
  const { titlesFile, store, modelConfig, titleId } = await setup(t);
  const before = structuredClone(store.get(titleId));
  const savedBefore = await readFile(titlesFile, 'utf8');

  const unconfigured = await extractDocument({ store, modelConfigStore: modelConfig, env: {}, titleId, documentIndex: 0, fetchImpl: fakeFetch({ fields: modelFields }) });
  assert.equal(unconfigured.status, 400);
  assert.equal(unconfigured.error, 'AI extraction is not set up yet. Ask an administrator to connect a model.');
  assert.deepEqual(store.get(titleId), before);
  assert.equal(await readFile(titlesFile, 'utf8'), savedBefore);

  configuredModel(modelConfig);
  const failed = await extractDocument({
    store,
    modelConfigStore: modelConfig,
    env: {},
    titleId,
    documentIndex: 0,
    fetchImpl: async () => ({ ok: false, status: 500, json: async () => ({}) }),
  });
  assert.equal(failed.status, 502);
  assert.match(failed.error, /^AI extraction failed\./);
  assert.deepEqual(store.get(titleId), before);
  assert.equal(await readFile(titlesFile, 'utf8'), savedBefore);

  const disconnected = await extractDocument({
    store,
    modelConfigStore: modelConfig,
    env: {},
    titleId,
    documentIndex: 0,
    fetchImpl: async () => { throw new Error('connection refused'); },
  });
  assert.equal(disconnected.status, 502);
  assert.equal(disconnected.error, 'AI extraction failed. Try again, or ask an administrator to check the model connection.');
  assert.deepEqual(store.get(titleId), before);
  assert.equal(await readFile(titlesFile, 'utf8'), savedBefore);

  const malformed = await extractDocument({
    store,
    modelConfigStore: modelConfig,
    env: {},
    titleId,
    documentIndex: 0,
    fetchImpl: fakeFetch('not json at all'),
  });
  assert.equal(malformed.status, 502);
  assert.match(malformed.error, /^AI extraction failed\./);
  assert.deepEqual(store.get(titleId), before);
  assert.equal(await readFile(titlesFile, 'utf8'), savedBefore);

  assert.deepEqual(modelConfig.set({ baseUrl: 'not a url', model: 'test-model' }), { error: 'Add a model URL like https://api.fireworks.ai/inference/v1.' });
  assert.deepEqual(modelConfig.set({ baseUrl: 'http://model.test/v1', model: '  ' }), { error: 'Add a model name.' });
  assert.deepEqual(resolveModelConfig({}, {}), { error: 'AI extraction is not set up yet. Ask an administrator to connect a model.' });
  assert.deepEqual(resolveModelConfig({ FIREWORKS_API_KEY: 'key', TITLE_AI_MODEL: 'fireworks-model' }, {}), {
    baseUrl: 'https://api.fireworks.ai/inference/v1',
    model: 'fireworks-model',
    apiKey: 'key',
  });
  assert.deepEqual(resolveModelConfig({ FIREWORKS_API_KEY: 'key', TITLE_AI_MODEL: 'fireworks-model' }, { baseUrl: 'http://other.test/v1', model: 'other' }), {
    baseUrl: 'http://other.test/v1',
    model: 'other',
    apiKey: '',
  });
});

test('unit:title-document-extraction refuses missing document text and unknown records without calling the model', async (t) => {
  const { store, modelConfig, titleId } = await setup(t);
  configuredModel(modelConfig);
  store.addDocument(titleId, 'No text yet');
  let calls = 0;
  const fetchImpl = async () => { calls += 1; return { ok: true, status: 200, json: async () => ({}) }; };

  assert.deepEqual(await extractDocument({ store, modelConfigStore: modelConfig, env: {}, titleId, documentIndex: 1, fetchImpl }), { status: 400, error: 'Add document text before extracting.' });
  assert.deepEqual(await extractDocument({ store, modelConfigStore: modelConfig, env: {}, titleId, documentIndex: 9, fetchImpl }), { status: 404, error: 'No document with that index.' });
  assert.deepEqual(await extractDocument({ store, modelConfigStore: modelConfig, env: {}, titleId: 'T-999', documentIndex: 0, fetchImpl }), { status: 404, error: 'No title order with that id.' });
  assert.deepEqual(acceptExtraction({ store, titleId, documentIndex: 1, fields: ['buyer'] }), { status: 400, error: 'Extract fields before accepting them.' });
  assert.equal(calls, 0);
});

test('unit:title-document-extraction reads fenced JSON and drops unknown, uncited and invalid fields', async (t) => {
  const { store, modelConfig, titleId } = await setup(t);
  configuredModel(modelConfig);
  const fenced = [
    '```json',
    JSON.stringify({
      fields: [
        { field: 'buyer', value: '  Maya Chen  ', snippet: 'Buyer: Maya Chen', confidence: 95 },
        { field: 'loanAmount', value: '420,000', snippet: 'Loan amount: $420,000', page: '1', confidence: 0.8 },
        { field: 'seller', value: 'Luis Ortega', snippet: '   ', confidence: 0.9 },
        { field: 'unknownField', value: 'ignored', snippet: 'Buyer: Maya Chen', confidence: 0.9 },
        { field: 'closingDate', value: 'next Friday', snippet: 'Closing date: 2026-12-31', confidence: 0.9 },
      ],
    }),
    '```',
  ].join('\n');

  const result = await extractDocument({ store, modelConfigStore: modelConfig, env: {}, titleId, documentIndex: 0, fetchImpl: fakeFetch(fenced) });

  assert.equal(result.status, 200);
  assert.deepEqual(result.extraction.fields.map((field) => field.field), ['buyer', 'loanAmount']);
  assert.equal(result.extraction.fields[0].value, 'Maya Chen');
  assert.equal(result.extraction.fields[0].confidence, 0.95);
  assert.deepEqual(result.extraction.fields[1].citation, { snippet: 'Loan amount: $420,000', page: 1 });
  assert.equal(result.extraction.fields[1].value, 420000);
});
