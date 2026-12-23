import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { access, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as titleStore from '../src/titles.mjs';

const { buildDocumentChecklist, listDocumentItems, maxDocumentFileSize, missingDocumentCount, openTitleStore } = titleStore;

const root = fileURLToPath(new URL('..', import.meta.url));
const pdf = Buffer.from('%PDF-1.4\nTitle document\n%%EOF\n', 'utf8');
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nS8AAAAASUVORK5CYII=', 'base64');
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xd9]);

const temporaryFile = async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'title-documents-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return join(directory, 'titles.json');
};

const upload = (store, id, documentName, fileName, data = pdf) => store.uploadDocument(id, {
  documentName,
  fileName,
  data,
});

const availablePort = async () => {
  const listener = createServer();
  await new Promise((resolve) => listener.listen(0, '127.0.0.1', resolve));
  const { port } = listener.address();
  await new Promise((resolve) => listener.close(resolve));
  return port;
};

const startServer = async (file, port) => {
  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: root,
    env: { ...process.env, PORT: String(port), TITLE_DATA_FILE: file },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout.on('data', (chunk) => { output += chunk; });
  child.stderr.on('data', (chunk) => { output += chunk; });
  const base = `http://127.0.0.1:${port}/`;
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (child.exitCode !== null) throw new Error(`Server exited before ready: ${output}`);
    try {
      if ((await fetch(new URL('/healthz', base))).ok) return { child, base, output: () => output };
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  child.kill('SIGTERM');
  throw new Error(`Server did not become ready: ${output}`);
};

const stopServer = async (server) => {
  if (!server?.child || server.child.exitCode !== null || server.child.signalCode !== null) return;
  const exited = new Promise((resolve) => server.child.once('exit', resolve));
  server.child.kill('SIGTERM');
  await exited;
};

const multipart = (documentName, fileName, data, type = 'application/pdf') => {
  const form = new FormData();
  if (documentName !== undefined) form.set('documentName', documentName);
  form.set('file', new Blob([data], { type }), fileName);
  return { method: 'POST', body: form };
};

test('unit:title-documents persists a full upload workload and file contents across a restart', async (t) => {
  const file = await temporaryFile(t);
  const store = openTitleStore(file);
  const id = store.create({ property: '28 Document Way', county: 'Travis' }).title.id;
  assert.equal(missingDocumentCount(store.get(id)), 4);
  assert.deepEqual(listDocumentItems(store.get(id)).map((item) => [item.name, item.status, item.required]), [
    ['Order package', 'missing', true],
    ['Search package', 'missing', true],
    ['Commitment', 'missing', true],
    ['Closing', 'missing', true],
  ]);
  const files = [
    ['Order package', 'order-package.pdf', pdf, 'application/pdf'],
    ['Search package', 'search-package.png', png, 'image/png'],
    ['Commitment', 'commitment.jpg', jpeg, 'image/jpeg'],
    ['Closing', 'closing.pdf', Buffer.concat([pdf, Buffer.from('Closing')]), 'application/pdf'],
  ];

  for (const [documentName, fileName, data, type] of files) {
    const result = upload(store, id, documentName, fileName, data);
    assert.equal(result.error, undefined);
    assert.equal(result.document.name, documentName);
    assert.equal(result.document.status, 'received');
    assert.equal(result.document.file.name, fileName);
    assert.equal(result.document.file.type, type);
    assert.equal(result.document.file.size, data.length);
    assert.ok(result.document.receivedAt);
  }

  assert.deepEqual(buildDocumentChecklist(store.get(id)), [
    { name: 'Order package', status: 'received' },
    { name: 'Search package', status: 'received' },
    { name: 'Commitment', status: 'received' },
    { name: 'Closing', status: 'received' },
  ]);
  assert.equal(missingDocumentCount(store.get(id)), 0);
  assert.deepEqual(listDocumentItems(store.get(id)).map((item) => [item.name, item.status]), files.map(([name]) => [name, 'received']));

  const reopened = openTitleStore(file);
  const saved = reopened.get(id);
  assert.equal(saved.documents.length, 4);
  assert.deepEqual(saved.activity.map((entry) => entry.type), ['document-upload', 'document-upload', 'document-upload', 'document-upload']);
  for (const [index, [, fileName, data]] of files.entries()) {
    const stored = reopened.readDocumentFile(id, index);
    assert.equal(stored.file.name, fileName);
    assert.ok(stored.data.equals(data));
    await access(join(`${file}.files`, saved.documents[index].file.storageName));
  }
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8'))[0].documents, saved.documents);
});

test('unit:title-documents rejects unsupported, empty, and oversized files without changing memory or disk', async (t) => {
  const file = await temporaryFile(t);
  const store = openTitleStore(file);
  const id = store.create({ property: '28 Document Way', county: 'Travis' }).title.id;
  store.addDocument(id, 'Order package');
  const before = structuredClone(store.get(id));
  const savedBefore = await readFile(file, 'utf8');

  assert.deepEqual(upload(store, id, 'Order package', 'payload.exe'), { error: 'Choose a PDF, PNG, JPG, or JPEG file.' });
  assert.deepEqual(upload(store, id, 'Order package', 'empty.pdf', Buffer.alloc(0)), { error: 'Choose a file to upload.' });
  assert.deepEqual(upload(store, id, 'Order package', 'large.pdf', Buffer.alloc(maxDocumentFileSize + 1)), { error: 'Files must be 10 MB or smaller.' });
  assert.deepEqual(store.uploadDocument(id, { documentName: 'Order package', fileName: 'no-data.pdf' }), { error: 'Choose a file to upload.' });
  assert.equal(upload(store, 'T-999', 'Order package', 'deed.pdf'), null);
  assert.equal(missingDocumentCount(store.get(id)), 4);
  assert.deepEqual(store.get(id), before);
  assert.equal(await readFile(file, 'utf8'), savedBefore);
  await assert.rejects(readdir(`${file}.files`), { code: 'ENOENT' });
});

test('unit:title-documents replaces, deletes, and records the inverse activity', async (t) => {
  const file = await temporaryFile(t);
  const store = openTitleStore(file);
  const id = store.create({ property: '28 Document Way', county: 'Travis' }).title.id;
  const original = upload(store, id, 'Order package', 'order-package.pdf', pdf).document;
  const originalStorageName = original.file.storageName;
  const replacementData = Buffer.from('%PDF-1.4\nReplacement\n%%EOF\n');
  const replacement = upload(store, id, '  Order package  ', 'replacement.pdf', replacementData).document;
  const replacementStorageName = replacement.file.storageName;

  assert.equal(store.get(id).documents.length, 1);
  assert.equal(replacement.file.name, 'replacement.pdf');
  assert.equal(store.readDocumentFile(id, 0).file.name, 'replacement.pdf');
  assert.ok(store.readDocumentFile(id, 0).data.equals(replacementData));
  await assert.rejects(access(join(`${file}.files`, originalStorageName)), { code: 'ENOENT' });
  assert.equal(buildDocumentChecklist(store.get(id))[0].status, 'received');
  assert.equal(missingDocumentCount(store.get(id)), 3);

  const deleted = store.deleteDocumentFile(id, 0);
  assert.equal(deleted.document.status, 'missing');
  assert.equal(deleted.document.receivedAt, null);
  assert.equal(deleted.document.file, undefined);
  assert.equal(buildDocumentChecklist(store.get(id))[0].status, 'missing');
  assert.equal(missingDocumentCount(store.get(id)), 4);
  assert.equal(store.readDocumentFile(id, 0), null);
  assert.deepEqual(store.get(id).activity.map((entry) => entry.type), ['document-upload', 'document-upload', 'document-delete']);
  await assert.rejects(access(join(`${file}.files`, replacementStorageName)), { code: 'ENOENT' });

  const reopened = openTitleStore(file);
  assert.deepEqual(reopened.get(id), deleted.title);
  assert.equal(store.deleteDocumentFile(id, 0), null);
  assert.equal(store.deleteDocumentFile(id, 8), null);
  assert.equal(store.deleteDocumentFile('T-999', 0), null);
});

test('unit:title-documents lists required and added documents once with a matching missing count', async (t) => {
  const file = await temporaryFile(t);
  const store = openTitleStore(file);
  const id = store.create({ property: '28 Document Way', county: 'Travis' }).title.id;

  store.addDocument(id, 'Warranty deed');
  assert.deepEqual(listDocumentItems(store.get(id)).map((item) => [item.name, item.status, item.required, item.index]), [
    ['Order package', 'missing', true, null],
    ['Search package', 'missing', true, null],
    ['Commitment', 'missing', true, null],
    ['Closing', 'missing', true, null],
    ['Warranty deed', 'missing', false, 0],
  ]);
  assert.equal(missingDocumentCount(store.get(id)), 5);

  upload(store, id, 'Order package', 'order-package.pdf', pdf);
  assert.deepEqual(listDocumentItems(store.get(id)).map((item) => [item.name, item.status, item.index]), [
    ['Order package', 'received', 1],
    ['Search package', 'missing', null],
    ['Commitment', 'missing', null],
    ['Closing', 'missing', null],
    ['Warranty deed', 'missing', 0],
  ]);
  assert.equal(missingDocumentCount(store.get(id)), 4);

  upload(store, id, 'Warranty deed', 'warranty-deed.pdf', pdf);
  assert.equal(listDocumentItems(store.get(id)).length, 5);
  assert.equal(listDocumentItems(store.get(id)).find((item) => item.name === 'Warranty deed').status, 'received');
  assert.equal(missingDocumentCount(store.get(id)), 3);

  store.deleteDocumentFile(id, 1);
  assert.equal(listDocumentItems(store.get(id)).find((item) => item.name === 'Order package').status, 'missing');
  assert.equal(missingDocumentCount(store.get(id)), 4);
});

test('unit:title-documents serves multipart writes, failures, restart reads, downloads and deletes through the real entrypoint', async (t) => {
  const file = await temporaryFile(t);
  const port = await availablePort();
  let server = await startServer(file, port);
  t.after(() => stopServer(server));

  try {
    const createdResponse = await fetch(new URL('/api/titles', server.base), {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ property: '28 API Way', county: 'Travis' }),
    });
    assert.equal(createdResponse.status, 201);
    const { title: created } = await createdResponse.json();
    const id = created.id;

    const empty = await fetch(new URL(`/api/titles/${id}/documents`, server.base));
    assert.equal(empty.status, 200);
    assert.deepEqual(await empty.json(), {
      documents: [],
      checklist: [
        { name: 'Order package', status: 'missing' },
        { name: 'Search package', status: 'missing' },
        { name: 'Commitment', status: 'missing' },
        { name: 'Closing', status: 'missing' },
      ],
      items: [
        { name: 'Order package', status: 'missing', receivedAt: null, file: null, index: null, required: true },
        { name: 'Search package', status: 'missing', receivedAt: null, file: null, index: null, required: true },
        { name: 'Commitment', status: 'missing', receivedAt: null, file: null, index: null, required: true },
        { name: 'Closing', status: 'missing', receivedAt: null, file: null, index: null, required: true },
      ],
      missing: 4,
    });
    assert.equal((await fetch(new URL('/api/titles/T-999/documents', server.base))).status, 404);
    assert.equal((await fetch(new URL('/api/titles/T-999/documents/upload', server.base), multipart('Order package', 'deed.pdf', pdf))).status, 404);
    assert.equal((await fetch(new URL('/api/titles/T-999/documents/0/file', server.base))).status, 404);
    assert.equal((await fetch(new URL('/api/titles/T-999/documents/0', server.base), { method: 'DELETE' })).status, 404);

    const malformed = await fetch(new URL(`/api/titles/${id}/documents/upload`, server.base), {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}',
    });
    assert.equal(malformed.status, 400);
    assert.deepEqual(await malformed.json(), { error: 'Choose a file to upload.' });

    const unsupported = await fetch(new URL(`/api/titles/${id}/documents/upload`, server.base), multipart('Order package', 'payload.exe', pdf, 'application/octet-stream'));
    assert.equal(unsupported.status, 400);
    assert.deepEqual(await unsupported.json(), { error: 'Choose a PDF, PNG, JPG, or JPEG file.' });
    const oversized = await fetch(new URL(`/api/titles/${id}/documents/upload`, server.base), multipart('Order package', 'large.pdf', Buffer.alloc(maxDocumentFileSize + 1)));
    assert.equal(oversized.status, 400);
    assert.deepEqual(await oversized.json(), { error: 'Files must be 10 MB or smaller.' });
    const unchanged = await (await fetch(new URL(`/api/titles/${id}`, server.base))).json();
    assert.equal(unchanged.title.documents.length, 0);
    assert.equal((await (await fetch(new URL(`/api/titles/${id}/documents`, server.base))).json()).missing, 4);
    await assert.rejects(access(`${file}.files`), { code: 'ENOENT' });

    const uploaded = await fetch(new URL(`/api/titles/${id}/documents/upload`, server.base), multipart('Order package', 'order-package.pdf', pdf));
    assert.equal(uploaded.status, 201);
    const uploadedBody = await uploaded.json();
    assert.equal(uploadedBody.document.name, 'Order package');
    assert.equal(uploadedBody.document.status, 'received');
    assert.equal(uploadedBody.document.file.name, 'order-package.pdf');
    assert.equal(uploadedBody.document.file.type, 'application/pdf');
    assert.equal(uploadedBody.document.file.size, pdf.length);
    assert.equal(uploadedBody.title.activity.at(-1).type, 'document-upload');

    const image = await fetch(new URL(`/api/titles/${id}/documents/upload`, server.base), multipart('Search package', 'search-package.png', png, 'image/png'));
    assert.equal(image.status, 201);
    assert.equal((await image.json()).document.file.type, 'image/png');

    const listed = await (await fetch(new URL(`/api/titles/${id}/documents`, server.base))).json();
    assert.equal(listed.documents.length, 2);
    assert.equal(listed.documents[0].file.name, 'order-package.pdf');
    assert.deepEqual(listed.checklist.map((item) => item.status), ['received', 'received', 'missing', 'missing']);
    assert.equal(listed.missing, 2);
    assert.equal(listed.items.length, 4);
    assert.equal(listed.items[0].name, 'Order package');
    assert.equal(listed.items[0].status, 'received');
    assert.equal(listed.items[0].index, 0);
    assert.equal(listed.items[0].file.name, 'order-package.pdf');
    assert.equal(listed.items[2].status, 'missing');
    assert.equal(listed.items[2].index, null);

    const added = await fetch(new URL(`/api/titles/${id}/documents`, server.base), {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Warranty deed' }),
    });
    assert.equal(added.status, 201);
    const withExtra = await (await fetch(new URL(`/api/titles/${id}/documents`, server.base))).json();
    assert.equal(withExtra.documents.length, 3);
    assert.equal(withExtra.missing, 3);
    assert.deepEqual(withExtra.items[4], {
      name: 'Warranty deed', status: 'missing', receivedAt: null, file: null, index: 2, required: false,
    });

    const worklist = await (await fetch(new URL('/', server.base))).text();
    const worklistRow = worklist.split('</li>').find((part) => part.includes('28 API Way'));
    assert.ok(worklistRow, 'the worklist lists the order');
    assert.ok(worklistRow.includes('3 missing documents'), 'the worklist count matches the checklist');

    const page = await (await fetch(new URL(`/titles/${id}`, server.base))).text();
    assert.match(page, /<section id="documents">/);
    assert.doesNotMatch(page, /id="document-checklist"/);
    assert.doesNotMatch(page, /id="upload-document-form"/);
    assert.doesNotMatch(page, /id="add-document-form"/);
    assert.equal((page.match(/id="document-form"/g) || []).length, 1);
    assert.equal((page.match(/name="documentName"/g) || []).length, 1);
    assert.equal((page.match(/class="document-entry"/g) || []).length, 5);
    assert.equal((page.match(/>Received</g) || []).length, 2);
    assert.equal((page.match(/>Missing</g) || []).length, 3);
    assert.equal((page.match(/class="receive-document"/g) || []).length, 1);
    assert.match(page, /Document checklist/);
    assert.match(page, /2 of 4 required received/);
    assert.match(page, /Order package/);
    assert.match(page, /Search package/);
    assert.match(page, /Commitment/);
    assert.match(page, /Closing/);
    assert.match(page, /Warranty deed/);
    assert.match(page, /Preview/);
    assert.match(page, /Download/);
    assert.match(page, /Delete Order package file/);
    assert.match(page, /Uploaded/);
    assert.match(page, /Upload file/);

    const preview = await fetch(new URL(`/api/titles/${id}/documents/0/file`, server.base));
    assert.equal(preview.status, 200);
    assert.equal(preview.headers.get('content-type'), 'application/pdf');
    assert.match(preview.headers.get('content-disposition'), /^inline;/);
    assert.ok(Buffer.from(await preview.arrayBuffer()).equals(pdf));
    const download = await fetch(new URL(`/api/titles/${id}/documents/0/file?download=1`, server.base));
    assert.equal(download.status, 200);
    assert.match(download.headers.get('content-disposition'), /^attachment;/);
    assert.equal((await fetch(new URL(`/api/titles/${id}/documents/1/file`, server.base))).headers.get('content-type'), 'image/png');

    await stopServer(server);
    server = await startServer(file, port);
    const persisted = await fetch(new URL(`/api/titles/${id}/documents/0/file`, server.base));
    assert.equal(persisted.status, 200);
    assert.ok(Buffer.from(await persisted.arrayBuffer()).equals(pdf));
    const persistedList = await (await fetch(new URL(`/api/titles/${id}/documents`, server.base))).json();
    assert.equal(persistedList.documents[0].file.name, 'order-package.pdf');
    assert.equal(persistedList.missing, 3);

    const deleted = await fetch(new URL(`/api/titles/${id}/documents/0`, server.base), { method: 'DELETE' });
    assert.equal(deleted.status, 200);
    const deletedBody = await deleted.json();
    assert.equal(deletedBody.document.status, 'missing');
    assert.equal(deletedBody.document.file, undefined);
    assert.equal(deletedBody.title.activity.at(-1).type, 'document-delete');
    assert.equal((await fetch(new URL(`/api/titles/${id}/documents/0/file`, server.base))).status, 404);
    const afterDelete = await (await fetch(new URL(`/api/titles/${id}/documents`, server.base))).json();
    assert.equal(afterDelete.documents[0].status, 'missing');
    assert.equal(afterDelete.checklist[0].status, 'missing');
    assert.equal(afterDelete.missing, 4);
    assert.equal(afterDelete.items[0].status, 'missing');
    const afterDeleteWorklist = await (await fetch(new URL('/', server.base))).text();
    const afterDeleteRow = afterDeleteWorklist.split('</li>').find((part) => part.includes('28 API Way'));
    assert.ok(afterDeleteRow?.includes('4 missing documents'), 'the worklist count follows the checklist after delete');
    assert.equal((await fetch(new URL(`/api/titles/${id}/documents/0`, server.base), { method: 'DELETE' })).status, 404);
    const afterRepeatedDelete = await (await fetch(new URL(`/api/titles/${id}`, server.base))).json();
    assert.deepEqual(afterRepeatedDelete, { title: deletedBody.title });

    await stopServer(server);
    server = await startServer(file, port);
    const finalChecklist = await (await fetch(new URL(`/api/titles/${id}/documents`, server.base))).json();
    assert.equal(finalChecklist.documents[0].status, 'missing');
    assert.equal(finalChecklist.missing, 4);
    assert.equal((await fetch(new URL(`/api/titles/${id}/documents/0/file`, server.base))).status, 404);
  } finally {
    await stopServer(server);
  }
});
