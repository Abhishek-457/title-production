import { createServer } from 'node:http';
import { CSV_TEMPLATE, importTitleOrders } from './src/title-import.mjs';
import { acceptExtraction, extractDocument, extractionFieldLabels, openModelConfig, rejectExtraction } from './src/title-extraction.mjs';
import { openCountySourceStore } from './src/county-sources.mjs';
import { designStyles } from './src/styles.mjs';
import { buildDocumentChecklist, defaultDocumentChecklist, listDocumentItems, maxDocumentFileSize, missingDocumentCount, openTitleStore, titleStatuses } from './src/titles.mjs';

const port = Number(process.env.PORT || process.env.MAINWORKS_E2E_SERVE_PORT || 43911);
const store = openTitleStore(process.env.TITLE_DATA_FILE || undefined);
const modelConfig = openModelConfig();
const countySources = openCountySourceStore();

const sendJson = (response, status, body) => {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(body));
};

const readJson = (request) => new Promise((resolve) => {
  let raw = '';
  request.setEncoding('utf8');
  request.on('data', (chunk) => { raw += chunk; });
  request.on('end', () => {
    if (!raw) return resolve({});
    try { resolve(JSON.parse(raw)); } catch { resolve(null); }
  });
});

const readUpload = async (request) => {
  const contentType = request.headers['content-type'] ?? '';
  if (!contentType.startsWith('multipart/form-data;')) return { error: 'Choose a file to upload.' };
  const chunks = [];
  let size = 0;
  let oversized = false;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxDocumentFileSize + 1024 * 1024) oversized = true;
    else chunks.push(chunk);
  }
  if (oversized) return { error: 'Files must be 10 MB or smaller.' };
  try {
    const form = await new Request('http://127.0.0.1', {
      method: 'POST',
      headers: { 'content-type': contentType },
      body: Buffer.concat(chunks),
    }).formData();
    const file = form.get('file');
    if (!file || typeof file === 'string') return { error: 'Choose a file to upload.' };
    return {
      documentName: form.get('documentName'),
      fileName: file.name,
      data: Buffer.from(await file.arrayBuffer()),
    };
  } catch {
    return { error: 'Choose a file to upload.' };
  }
};

const escape = (value) => String(value).replace(/[&<>"']/g, (character) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]
));

const transactionLabel = (type) => (type ? `${type.charAt(0).toUpperCase()}${type.slice(1)}` : '');

const orderRow = (title) => {
  const missing = missingDocumentCount(title);
  return `<li class="order">
  <div class="order-main">
    <a class="file-number" href="/titles/${escape(title.id)}">${escape(title.fileNumber ?? '')}</a>
    <strong>${escape(title.property)}</strong>
    <span class="meta">${escape(title.county)} County${title.transactionType ? ` · ${escape(transactionLabel(title.transactionType))}` : ''}</span>
    <span class="meta">${missing} missing document${missing === 1 ? '' : 's'}</span>
  </div>
  ${title.status === 'open'
    ? `<div class="order-side"><span class="status open">Open</span><form class="complete" data-id="${escape(title.id)}"><button type="submit">Mark complete</button></form></div>`
    : `<div class="order-side"><span class="status ${title.status === 'complete' ? 'done' : 'open'}">${escape(transactionLabel(title.status))}</span></div>`}
</li>`;
};

const detailRow = (label, value, field) => `<div><dt>${escape(label)}</dt><dd${field ? ` data-detail="${escape(field)}"` : ''}>${escape(value ?? '—')}</dd></div>`;
const activityTitle = (entry) => {
  if (entry.action === 'extraction') return 'AI extraction';
  if (entry.action === 'acceptance') return 'Fields accepted';
  if (entry.action === 'rejection') return 'Fields rejected';
  if (entry.type === 'document-upload') return 'Document uploaded';
  if (entry.type === 'document-delete') return 'Document deleted';
  return transactionLabel(entry.status);
};
const activityRow = (entry) => `<li class="activity-entry"><div class="activity-meta"><strong>${escape(activityTitle(entry))}</strong><time datetime="${escape(entry.at)}">${escape(entry.at)}</time></div>${entry.note ? `<p class="note">${escape(entry.note)}</p>` : ''}</li>`;
const fileSize = (bytes) => bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.ceil(bytes / 1024))} KB`;
const fileTypeLabel = (type) => ({ 'application/pdf': 'PDF', 'image/png': 'PNG', 'image/jpeg': 'JPEG' }[type] ?? type);
const confidenceLabel = (value) => `${Math.round(Number(value ?? 0) * 100)}%`;

const extractionFieldRow = (field, index) => {
  const label = extractionFieldLabels[field.field] ?? field.field;
  const accepted = field.decision === 'accepted';
  const rejected = field.decision === 'rejected';
  const page = field.citation?.page ? ` <span class="page">p. ${escape(field.citation.page)}</span>` : '';
  return `<li class="extraction-field" data-field="${escape(field.field)}">
      <div class="field-main">
        <span class="field-label">${escape(label)}</span>
        ${accepted
          ? '<span class="meta">Added to the order.</span>'
          : `<strong class="field-value">${escape(field.value)}</strong>
        <blockquote class="citation">“${escape(field.citation?.snippet ?? '')}”${page}</blockquote>`}
      </div>
      <div class="field-side">
        <span class="confidence" title="Confidence">${confidenceLabel(field.confidence)}</span>
        ${accepted || rejected
          ? `<span class="badge ${accepted ? 'accepted' : 'rejected'}">${accepted ? 'Accepted' : 'Rejected'}</span>`
          : `<button type="button" class="accept-field" data-index="${index}" data-field="${escape(field.field)}">Accept</button>
        <button type="button" class="text-button reject-field" data-index="${index}" data-field="${escape(field.field)}">Reject</button>`}
      </div>
    </li>`;
};

const extractionPanel = (document, index) => {
  const extraction = document.extraction;
  if (!extraction) return '';
  const fields = extraction.fields ?? [];
  const rows = fields.slice(0, 5).map((field) => extractionFieldRow(field, index)).join('\n');
  const moreRows = fields.slice(5).map((field) => extractionFieldRow(field, index)).join('\n');
  const more = fields.length - 5;
  return `<div class="extraction-panel" data-index="${index}">
      <div class="extraction-head">
        <h3>Review extracted fields</h3>
        <span class="badge model">${escape(extraction.model)}</span>
      </div>
      <p class="meta">Check each value against the source, then accept what belongs on the order.</p>
      ${rows ? `<ul class="extraction-fields">${rows}</ul>${more > 0 ? `<template class="more-extraction-fields">${moreRows}</template>
      <button type="button" class="text-button toggle-extraction" aria-expanded="false">Show ${more} more</button>` : ''}` : '<p class="empty">No order fields found in this document.</p>'}
    </div>`;
};

const documentItemRow = (item, titleId, document) => {
  const received = item.status === 'received';
  const status = received ? 'received' : 'missing';
  const statusLabel = received ? 'Received' : 'Missing';
  const file = item.file;
  const hasText = typeof document?.text === 'string' && document.text.trim().length > 0;
  const extraction = document?.extraction ?? null;
  const content = file
    ? `<div class="document-file">
        <span class="document-filename">${escape(file.name)}</span>
        <span class="document-meta">${escape(fileTypeLabel(file.type))} · ${fileSize(file.size)} · Uploaded <time datetime="${escape(item.receivedAt)}">${escape((item.receivedAt ?? '').slice(0, 10))}</time></span>
      </div>
      <div class="document-actions">
        <a class="button secondary" href="/api/titles/${escape(titleId)}/documents/${item.index}/file" target="_blank" rel="noopener">Preview</a>
        <a class="button secondary" href="/api/titles/${escape(titleId)}/documents/${item.index}/file?download=1" download>Download</a>
        <form class="delete-document" data-index="${item.index}"><button type="submit" class="danger" aria-label="Delete ${escape(item.name)} file">Delete</button><span class="row-error" role="status" aria-live="polite"></span></form>
      </div>`
    : item.receivedAt
      ? `<time datetime="${escape(item.receivedAt)}">${escape(item.receivedAt)}</time>`
      : `<div class="document-actions">
        <button type="button" class="secondary upload-document" data-document-name="${escape(item.name)}">Upload file</button>
        ${item.index !== null ? `<form class="receive-document" data-index="${item.index}"><button type="submit" class="text-button">Mark received</button></form>` : ''}
      </div>`;
  const extract = item.index !== null && hasText
    ? `<div class="document-extract"><span class="meta">Document text ready</span><form class="extract-document" data-index="${item.index}"><button type="submit">Extract with AI</button></form></div>`
    : '';
  const panel = item.index !== null && extraction ? extractionPanel(document, item.index) : '';
  return `<li class="document-entry"><div class="document-head"><strong>${escape(item.name)}</strong><span class="document-status ${status}">${statusLabel}</span></div>${content}${extract}${panel}</li>`;
};

const detailPage = (title, sources) => {
  const activity = (title.activity ?? []).slice().reverse();
  const rows = activity.slice(0, 5).map(activityRow).join('\n');
  const moreRows = activity.slice(5).map(activityRow).join('\n');
  const more = activity.length - 5;
  const sourceRows = sources.slice(0, 5).map((source) => `<li class="source">
    <a href="${escape(source.url)}" target="_blank" rel="noopener noreferrer">${escape(source.name)}</a>
    ${source.coverageNote ? `<p>${escape(source.coverageNote)}</p>` : ''}
    ${source.retrievalGuidance ? `<p class="guidance">${escape(source.retrievalGuidance)}</p>` : ''}
  </li>`).join('\n');
  const moreSourceRows = sources.slice(5).map((source) => `<li class="source">
    <a href="${escape(source.url)}" target="_blank" rel="noopener noreferrer">${escape(source.name)}</a>
    ${source.coverageNote ? `<p>${escape(source.coverageNote)}</p>` : ''}
    ${source.retrievalGuidance ? `<p class="guidance">${escape(source.retrievalGuidance)}</p>` : ''}
  </li>`).join('\n');
  const moreSources = sources.length - 5;
  const countyDirectoryHref = `/counties?county=${encodeURIComponent(title.county)}&order=${encodeURIComponent(title.id)}`;
  const items = listDocumentItems(title);
  const checklist = buildDocumentChecklist(title);
  const receivedRequired = checklist.filter((item) => item.status === 'received').length;
  const documentFor = (item) => item.index === null ? null : (title.documents ?? [])[item.index];
  const documentRows = items.slice(0, 5).map((item) => documentItemRow(item, title.id, documentFor(item))).join('\n');
  const moreDocumentRows = items.slice(5).map((item) => documentItemRow(item, title.id, documentFor(item))).join('\n');
  const moreDocuments = items.length - 5;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title.fileNumber ?? title.property)} · Title Production</title>
<style>
  ${designStyles}
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--color-surface); color: var(--color-text); font-family: var(--font-body); font-size: var(--font-size-body); line-height: 1.5; }
  main { max-width: 960px; margin: 0 auto; padding: var(--space-6) var(--space-4) var(--space-8); }
  a { color: var(--color-accent); }
  a:hover { color: var(--color-accent-hover); }
  .back { display: inline-flex; align-items: center; min-height: 40px; margin-bottom: var(--space-4); }
  h1 { font-size: var(--font-size-xl); line-height: 1.25; margin: 0 0 var(--space-1); overflow-wrap: anywhere; }
  .file-number { margin: 0 0 var(--space-6); color: var(--color-muted); }
  section { min-width: 0; background: var(--color-raised); border: 1px solid var(--color-border); border-radius: var(--radius-md); padding: var(--space-4); margin-bottom: var(--space-4); box-shadow: var(--shadow-sm); }
  h2 { font-size: var(--font-size-lg); margin: 0 0 var(--space-3); }
  .section-note { margin: 0 0 var(--space-4); color: var(--color-muted); font-size: var(--font-size-sm); }
  .current { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-3); margin-bottom: var(--space-4); }
  .current h2 { margin: 0; }
  .status { font-weight: 650; color: var(--color-success); }
  form { display: grid; gap: var(--space-3); }
  label { display: grid; gap: var(--space-1); min-width: 0; color: var(--color-muted); font-size: var(--font-size-sm); font-weight: 600; }
  input, select, textarea { font: inherit; width: 100%; min-width: 0; min-height: 40px; padding: var(--space-2) var(--space-3); border: 1px solid var(--color-border); border-radius: var(--radius-sm); background: var(--color-raised); color: var(--color-text); }
  textarea { min-height: 88px; resize: vertical; }
  .wide { grid-column: 1 / -1; }
  input[type="file"] { padding: 3px; }
  input[type="file"]::file-selector-button { min-height: 32px; margin-right: var(--space-2); padding: 4px 10px; border: 1px solid var(--color-border); border-radius: var(--radius-sm); background: var(--color-raised); color: var(--color-accent); font: inherit; cursor: pointer; }
  button, .button { display: inline-flex; align-items: center; justify-content: center; min-height: 40px; padding: var(--space-2) var(--space-3); border: 1px solid var(--color-accent); border-radius: var(--radius-sm); background: var(--color-accent); color: var(--color-raised); font: inherit; font-weight: 600; cursor: pointer; justify-self: start; text-decoration: none; }
  button:hover, .button:hover { background: var(--color-accent-hover); color: var(--color-raised); }
  button.secondary, .button.secondary { background: var(--color-raised); color: var(--color-accent); border-color: var(--color-border); }
  button.secondary:hover, .button.secondary:hover { background: var(--color-accent-soft); color: var(--color-accent); }
  button.danger { background: var(--color-raised); color: var(--color-danger); border-color: var(--color-border); }
  button.danger:hover { background: var(--color-danger-soft); color: var(--color-danger); }
  button.text-button { background: none; color: var(--color-accent); border-color: transparent; padding: var(--space-2) 0; }
  button:focus-visible, a:focus-visible, input:focus-visible, select:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; box-shadow: var(--shadow-focus); }
  button:disabled { opacity: 0.65; cursor: wait; }
  dl { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: var(--space-4); margin: 0; }
  dl div { min-width: 0; }
  dt { color: var(--color-muted); font-size: var(--font-size-sm); margin-bottom: var(--space-1); }
  dd { margin: 0; overflow-wrap: anywhere; }
  ul { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-3); }
  li { border-top: 1px solid var(--color-border); padding-top: var(--space-3); }
  li:first-child { border-top: 0; padding-top: 0; }
  .section-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-2); margin-bottom: var(--space-2); }
  .section-head h2 { margin: 0; }
  .checklist-summary { color: var(--color-muted); font-size: var(--font-size-sm); font-weight: 600; }
  .document-status { display: inline-flex; flex: none; align-items: center; border-radius: 999px; padding: 2px 10px; font-size: 0.8rem; font-weight: 650; white-space: nowrap; }
  .document-status.received { color: var(--color-success); background: var(--color-success-soft); }
  .document-status.missing { color: var(--color-warning); background: var(--color-warning-soft); }
  #document-form { margin-bottom: var(--space-4); padding-bottom: var(--space-4); border-bottom: 1px solid var(--color-border); }
  .document-entry { overflow-wrap: anywhere; min-width: 0; }
  .document-head { display: flex; flex-wrap: nowrap; align-items: center; justify-content: space-between; gap: var(--space-2); }
  .document-head strong { min-width: 0; overflow-wrap: anywhere; }
  .document-file { display: grid; gap: var(--space-1); margin-top: var(--space-2); color: var(--color-muted); }
  .document-filename { color: var(--color-text); font-weight: 600; overflow-wrap: anywhere; }
  .document-meta { font-size: var(--font-size-sm); overflow-wrap: anywhere; }
  .document-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); margin-top: var(--space-2); }
  .document-actions form { display: block; }
  .document-entry time { display: block; margin-top: var(--space-1); color: var(--color-muted); font-size: var(--font-size-sm); }
  .document-meta time { display: inline; margin: 0; }
  .row-error { color: var(--color-danger); font-size: var(--font-size-sm); }
  .activity-meta { display: flex; flex-wrap: wrap; justify-content: space-between; gap: var(--space-1) var(--space-3); }
  time { color: var(--color-muted); font-size: var(--font-size-sm); overflow-wrap: anywhere; }
  .note { margin: var(--space-1) 0 0; overflow-wrap: anywhere; }
  .empty { margin: 0; color: var(--color-muted); }
  .error { min-height: 1.2em; margin: 0; color: var(--color-danger); font-size: var(--font-size-sm); }
  ul.sources { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-3); }
  li.source { border-top: 1px solid var(--color-border); padding-top: var(--space-3); min-width: 0; }
  .document-extract { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-3); margin-top: var(--space-2); }
  .document-extract form { display: block; }
  .meta { color: var(--color-muted); font-size: var(--font-size-sm); overflow-wrap: anywhere; }
  .extraction-panel { display: grid; gap: var(--space-2); margin-top: var(--space-3); padding: var(--space-3); border: 1px solid var(--color-border); border-radius: var(--radius-sm); background: var(--color-surface); }
  .extraction-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-2); }
  .extraction-head h3 { margin: 0; font-size: 0.95rem; }
  .badge { display: inline-flex; align-items: center; min-height: 24px; padding: 2px 8px; border-radius: 999px; background: var(--color-accent-soft); color: var(--color-accent); font-size: 0.8rem; font-weight: 600; overflow-wrap: anywhere; }
  .badge.accepted { background: var(--color-success-soft); color: var(--color-success); }
  .badge.rejected { background: var(--color-danger-soft); color: var(--color-danger); }
  .extraction-fields { gap: var(--space-2); }
  .extraction-fields li { border-top: 1px solid var(--color-border); padding-top: var(--space-2); }
  .extraction-fields li:first-child { border-top: 1px solid var(--color-border); padding-top: var(--space-2); }
  .extraction-field { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: var(--space-2) var(--space-3); padding: var(--space-3); border: 1px solid var(--color-border); border-radius: var(--radius-sm); background: var(--color-raised); }
  .field-main { display: grid; flex: 1 1 220px; gap: 2px; min-width: 0; }
  .field-label { color: var(--color-muted); font-size: 0.8rem; }
  .field-value { overflow-wrap: anywhere; }
  .citation { margin: var(--space-1) 0 0; padding-left: var(--space-2); border-left: 2px solid var(--color-border); color: var(--color-muted); font-size: var(--font-size-sm); overflow-wrap: anywhere; }
  .citation .page { color: var(--color-text); white-space: nowrap; }
  .field-side { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); }
  .confidence { color: var(--color-muted); font-size: var(--font-size-sm); font-variant-numeric: tabular-nums; }
  .status-message { min-height: 1.2em; margin: var(--space-2) 0 0; color: var(--color-success); }
  .status-message.error { color: var(--color-danger); }
  li.source:first-child { border-top: 0; padding-top: 0; }
  li.source p { margin: var(--space-1) 0 0; color: var(--color-muted); overflow-wrap: anywhere; }
  li.source .guidance { color: var(--color-text); }
  .source-manage { margin: var(--space-3) 0 0; }
  .next-action { display: inline-block; margin-top: var(--space-2); }
  @media (min-width: 600px) {
    main { padding: var(--space-8) var(--space-6) 48px; }
    section { padding: var(--space-6); }
    form { grid-template-columns: 1fr 1fr auto; align-items: end; }
    .error { grid-column: 1 / -1; }
  }
</style>
</head>
<body>
<main>
  <a class="back" href="/">← All title orders</a>
  <h1 id="order-property">${escape(title.property)}</h1>
  <p class="file-number">${escape(title.fileNumber ?? '')}</p>
  <section>
    <div class="current"><h2>Current status</h2><span class="status">${escape(transactionLabel(title.status))}</span></div>
    <form id="status-form">
      <label>Move to
        <select name="status">${titleStatuses.map((status) => `<option value="${status}"${status === title.status ? ' selected' : ''}>${transactionLabel(status)}</option>`).join('')}</select>
      </label>
      <label>Note<input name="note" placeholder="What happened?"></label>
      <button type="submit">Save status</button>
      <p class="error" id="error" role="status"></p>
    </form>
  </section>
  <section id="documents">
    <div class="section-head">
      <h2>Document checklist</h2>
      <span class="checklist-summary">${receivedRequired} of ${checklist.length} required received</span>
    </div>
    <p class="section-note">Upload a PDF, PNG, JPG or JPEG up to 10 MB, or leave the file blank to add a missing document. A matching checklist item becomes received.</p>
    <form id="document-form" enctype="multipart/form-data">
      <label>Document name<input name="documentName" list="checklist-names" placeholder="Order package"></label>
      <datalist id="checklist-names">${defaultDocumentChecklist.map((name) => `<option value="${escape(name)}"></option>`).join('')}</datalist>
      <label>File<input type="file" name="file" accept=".pdf,.png,.jpg,.jpeg,.txt,.md"></label>
      <label class="wide">Document text<textarea name="text" rows="4" placeholder="Paste document text to extract fields with AI"></textarea></label>
      <button type="submit">Add document</button>
      <p class="error" id="document-error" role="status" aria-live="polite"></p>
    </form>
    <p class="status-message" id="extraction-status" role="status" aria-live="polite"></p>
    <ul class="documents" id="documents-list">${documentRows}</ul>${moreDocuments > 0 ? `<template id="more-documents">${moreDocumentRows}</template>
    <button type="button" class="text-button" id="toggle-documents" aria-expanded="false">Show ${moreDocuments} more</button>` : ''}
  </section>
  <section>
    <h2>Details</h2>
    <dl>
      ${detailRow('County', `${title.county} County`, 'county')}
      ${detailRow('Parcel ID', title.parcelId, 'parcelId')}
      ${detailRow('Legal description', title.legalDescription, 'legalDescription')}
      ${detailRow('Transaction type', transactionLabel(title.transactionType) || null, 'transactionType')}
      ${detailRow('Buyer', title.buyer, 'buyer')}
      ${detailRow('Seller', title.seller, 'seller')}
      ${detailRow('Lender', title.lender, 'lender')}
      ${detailRow('Loan amount', title.loanAmount, 'loanAmount')}
      ${detailRow('Sales price', title.salesPrice, 'salesPrice')}
      ${detailRow('Closing date', title.closingDate, 'closingDate')}
    </dl>
  </section>
  <section>
    <h2>County sources</h2>
    ${sources.length ? `<ul class="sources" id="county-source-list">${sourceRows}</ul>${moreSources > 0 ? `<template id="more-county-sources">${moreSourceRows}</template>
    <button type="button" class="text-button" id="toggle-county-sources" aria-expanded="false">Show ${moreSources} more</button>` : ''}<p class="source-manage"><a href="${escape(countyDirectoryHref)}">Manage ${escape(title.county)} County sources</a></p>` : `<p class="empty">No sources saved for ${escape(title.county)} County yet.</p>
    <a class="next-action" href="${escape(countyDirectoryHref)}">Add a source for ${escape(title.county)} County</a>`}
  </section>
  <section id="activity">
    <h2>Activity</h2>
    ${activity.length ? `<ul class="activity" id="activity-list">${rows}</ul>${more > 0 ? `<template id="more-activity">${moreRows}</template>
    <button type="button" class="text-button" id="toggle-activity" aria-expanded="false">Show ${more} more</button>` : ''}` : '<p class="empty">No activity yet.</p>'}
  </section>
</main>
<script>
  const form = document.getElementById('status-form');
  const error = document.getElementById('error');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    error.textContent = '';
    const data = Object.fromEntries(new FormData(form));
    const response = await fetch('/api/titles/${escape(title.id)}/status', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
    if (response.ok) { location.reload(); return; }
    const body = await response.json().catch(() => ({}));
    error.textContent = body.error ?? 'Choose a listed status and save again.';
  });
  const documentForm = document.getElementById('document-form');
  const documentError = document.getElementById('document-error');
  const fileInput = documentForm.elements.file;
  const documentNameInput = documentForm.elements.documentName;
  const documentButton = documentForm.querySelector('button[type="submit"]');
  const syncDocumentButton = () => { documentButton.textContent = fileInput.files.length ? 'Upload document' : 'Add document'; };
  const extractionStatus = document.getElementById('extraction-status');
  const showExtractionStatus = (message, isError = false) => {
    extractionStatus.textContent = message;
    extractionStatus.className = isError ? 'status-message error' : 'status-message';
  };
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0] ?? null;
    documentError.textContent = '';
    if (file && (/\.(txt|md)$/i.test(file.name) || file.type.startsWith('text/'))) {
      documentForm.elements.text.value = await file.text();
      if (!documentNameInput.value.trim()) documentNameInput.value = file.name.replace(/\.[^.]+$/, '');
    }
    syncDocumentButton();
  });
  syncDocumentButton();
  const updateDetails = (title) => {
    const property = document.getElementById('order-property');
    if (property) property.textContent = title.property;
    const values = {
      county: title.county ? title.county + ' County' : '—',
      parcelId: title.parcelId ?? '—',
      legalDescription: title.legalDescription ?? '—',
      transactionType: title.transactionType ? title.transactionType.charAt(0).toUpperCase() + title.transactionType.slice(1) : '—',
      buyer: title.buyer ?? '—',
      seller: title.seller ?? '—',
      lender: title.lender ?? '—',
      loanAmount: title.loanAmount ?? '—',
      salesPrice: title.salesPrice ?? '—',
      closingDate: title.closingDate ?? '—',
    };
    for (const [name, text] of Object.entries(values)) {
      const element = document.querySelector('[data-detail="' + name + '"]');
      if (element) element.textContent = text;
    }
  };
  const renderActivity = (activity) => {
    const section = document.getElementById('activity');
    if (!section) return;
    const expanded = section.querySelector('#toggle-activity')?.getAttribute('aria-expanded') === 'true';
    const entries = (activity ?? []).slice().reverse();
    const makeRow = (entry) => {
      const item = document.createElement('li');
      item.className = 'activity-entry';
      const meta = document.createElement('div');
      meta.className = 'activity-meta';
      const heading = document.createElement('strong');
      heading.textContent = entry.action === 'extraction'
        ? 'AI extraction'
        : entry.action === 'acceptance'
          ? 'Fields accepted'
          : entry.action === 'rejection'
            ? 'Fields rejected'
            : entry.type === 'document-upload'
              ? 'Document uploaded'
              : entry.type === 'document-delete'
                ? 'Document deleted'
                : entry.status ? entry.status.charAt(0).toUpperCase() + entry.status.slice(1) : '';
      const time = document.createElement('time');
      time.dateTime = entry.at ?? '';
      time.textContent = entry.at ?? '';
      meta.append(heading, time);
      item.append(meta);
      if (entry.note) {
        const note = document.createElement('p');
        note.className = 'note';
        note.textContent = entry.note;
        item.append(note);
      }
      return item;
    };
    section.replaceChildren();
    const heading = document.createElement('h2');
    heading.textContent = 'Activity';
    section.append(heading);
    if (!entries.length) {
      const empty = document.createElement('p');
      empty.className = 'empty';
      empty.textContent = 'No activity yet.';
      section.append(empty);
      return;
    }
    const list = document.createElement('ul');
    list.className = 'activity';
    list.id = 'activity-list';
    for (const entry of (expanded ? entries : entries.slice(0, 5))) list.append(makeRow(entry));
    section.append(list);
    if (entries.length > 5) {
      const more = document.createElement('template');
      more.id = 'more-activity';
      for (const entry of entries.slice(5)) more.content.append(makeRow(entry));
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'text-button';
      toggle.id = 'toggle-activity';
      toggle.setAttribute('aria-expanded', String(expanded));
      toggle.textContent = expanded ? 'Show fewer' : 'Show ' + (entries.length - 5) + ' more';
      section.append(more, toggle);
    }
  };
  documentForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    documentError.textContent = '';
    const name = documentNameInput.value.trim();
    const text = documentForm.elements.text.value.trim();
    const file = fileInput.files[0] ?? null;
    const isTextFile = Boolean(file && (/\.(txt|md)$/i.test(file.name) || file.type.startsWith('text/')));
    const hasBinaryFile = Boolean(file && !isTextFile);
    if (!name && !file && !text) { documentError.textContent = 'Add a document name or choose a file.'; return; }
    documentButton.disabled = true;
    documentButton.textContent = hasBinaryFile ? 'Uploading…' : 'Adding…';
    const response = hasBinaryFile
      ? await fetch('/api/titles/${escape(title.id)}/documents/upload', { method: 'POST', body: new FormData(documentForm) })
      : await fetch('/api/titles/${escape(title.id)}/documents', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, text }) });
    if (response.ok) { location.reload(); return; }
    const body = await response.json().catch(() => ({}));
    documentError.textContent = body.error ?? 'Save the document and try again.';
    documentButton.disabled = false;
    syncDocumentButton();
  });
  document.addEventListener('click', (event) => {
    const choose = event.target.closest('button.upload-document');
    if (!choose) return;
    documentNameInput.value = choose.dataset.documentName;
    documentForm.scrollIntoView({ block: 'nearest' });
    fileInput.focus();
  });
  document.addEventListener('submit', async (event) => {
    const received = event.target.closest('form.receive-document');
    if (received) {
      event.preventDefault();
      await fetch('/api/titles/${escape(title.id)}/documents/' + received.dataset.index + '/received', { method: 'POST' });
      location.reload();
      return;
    }
    const extract = event.target.closest('form.extract-document');
    if (!extract) return;
    event.preventDefault();
    const button = extract.querySelector('button');
    button.disabled = true;
    button.textContent = 'Extracting…';
    showExtractionStatus('Extracting fields…');
    const response = await fetch('/api/titles/${escape(title.id)}/documents/' + extract.dataset.index + '/extract', { method: 'POST' });
    if (response.ok) { location.reload(); return; }
    const body = await response.json().catch(() => ({}));
    button.disabled = false;
    button.textContent = 'Extract with AI';
    showExtractionStatus(body.error ?? 'AI extraction failed. Try again, or ask an administrator to check the model connection.', true);
  });
  document.addEventListener('click', async (event) => {
    const extractionToggle = event.target.closest('button.toggle-extraction');
    if (extractionToggle) {
      const panel = extractionToggle.closest('.extraction-panel');
      const list = panel?.querySelector('.extraction-fields');
      const more = panel?.querySelector('.more-extraction-fields');
      if (!list || !more) return;
      if (extractionToggle.getAttribute('aria-expanded') === 'true') {
        const hidden = [];
        while (list.children.length > 5) {
          hidden.unshift(list.lastElementChild);
          list.lastElementChild.remove();
        }
        more.content.replaceChildren(...hidden);
        extractionToggle.textContent = 'Show ' + hidden.length + ' more';
        extractionToggle.setAttribute('aria-expanded', 'false');
        return;
      }
      list.append(more.content.cloneNode(true));
      more.content.replaceChildren();
      extractionToggle.textContent = 'Show fewer';
      extractionToggle.setAttribute('aria-expanded', 'true');
      return;
    }
    const activityToggle = event.target.closest('#toggle-activity');
    if (activityToggle) {
      const list = document.getElementById('activity-list');
      const more = document.getElementById('more-activity');
      if (!list || !more) return;
      if (activityToggle.getAttribute('aria-expanded') === 'true') {
        while (list.children.length > 5) list.lastElementChild.remove();
        activityToggle.textContent = 'Show ' + more.content.children.length + ' more';
        activityToggle.setAttribute('aria-expanded', 'false');
        return;
      }
      list.append(more.content.cloneNode(true));
      activityToggle.textContent = 'Show fewer';
      activityToggle.setAttribute('aria-expanded', 'true');
      return;
    }
    const reject = event.target.closest('button.reject-field');
    if (reject) {
      const row = reject.closest('.extraction-field');
      const field = reject.dataset.field;
      const label = row?.querySelector('.field-label')?.textContent ?? 'Field';
      reject.disabled = true;
      reject.textContent = 'Rejecting…';
      const response = await fetch('/api/titles/${escape(title.id)}/documents/' + reject.dataset.index + '/reject', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ fields: [field] }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        reject.disabled = false;
        reject.textContent = 'Reject';
        showExtractionStatus(body.error ?? 'That field could not be rejected. Try again.', true);
        return;
      }
      for (const button of row?.querySelectorAll('button') ?? []) button.hidden = true;
      const badge = document.createElement('span');
      badge.className = 'badge rejected';
      badge.textContent = 'Rejected';
      row?.querySelector('.field-side')?.append(badge);
      renderActivity(body.title.activity);
      showExtractionStatus('Rejected ' + label + '. The order is unchanged.');
      return;
    }
    const accept = event.target.closest('button.accept-field');
    if (!accept) return;
    const row = accept.closest('.extraction-field');
    const field = accept.dataset.field;
    const label = row?.querySelector('.field-label')?.textContent ?? 'Field';
    accept.disabled = true;
    accept.textContent = 'Adding…';
    showExtractionStatus('Adding ' + label + ' to the order…');
    const response = await fetch('/api/titles/${escape(title.id)}/documents/' + accept.dataset.index + '/accept', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ fields: [field] }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      accept.disabled = false;
      accept.textContent = 'Accept';
      showExtractionStatus(body.error ?? 'That field could not be added. Try again.', true);
      return;
    }
    for (const button of row?.querySelectorAll('button') ?? []) button.hidden = true;
    row?.querySelector('.field-value')?.remove();
    row?.querySelector('.citation')?.remove();
    const added = document.createElement('span');
    added.className = 'meta';
    added.textContent = 'Added to the order.';
    row?.querySelector('.field-main')?.append(added);
    const badge = document.createElement('span');
    badge.className = 'badge accepted';
    badge.textContent = 'Accepted';
    row?.querySelector('.field-side')?.append(badge);
    updateDetails(body.title);
    renderActivity(body.title.activity);
    showExtractionStatus('Added ' + label + ' to the order.');
  });
  document.addEventListener('submit', async (event) => {
    const deleted = event.target.closest('form.delete-document');
    if (!deleted) return;
    event.preventDefault();
    const rowError = deleted.querySelector('.row-error');
    if (rowError) rowError.textContent = '';
    const response = await fetch('/api/titles/${escape(title.id)}/documents/' + deleted.dataset.index, { method: 'DELETE' });
    if (response.ok) { location.reload(); return; }
    const body = await response.json().catch(() => ({}));
    if (rowError) rowError.textContent = body.error ?? 'The file was not deleted. Try again.';
  });
  const documentsList = document.getElementById('documents-list');
  const moreDocuments = document.getElementById('more-documents');
  const toggleDocuments = document.getElementById('toggle-documents');
  if (toggleDocuments) {
    toggleDocuments.addEventListener('click', () => {
      if (toggleDocuments.getAttribute('aria-expanded') === 'true') {
        while (documentsList.children.length > 5) documentsList.lastElementChild.remove();
        toggleDocuments.textContent = 'Show ' + moreDocuments.content.children.length + ' more';
        toggleDocuments.setAttribute('aria-expanded', 'false');
        return;
      }
      documentsList.append(moreDocuments.content.cloneNode(true));
      toggleDocuments.textContent = 'Show fewer';
      toggleDocuments.setAttribute('aria-expanded', 'true');
    });
  }
  const countySourceList = document.getElementById('county-source-list');
  const moreCountySources = document.getElementById('more-county-sources');
  const toggleCountySources = document.getElementById('toggle-county-sources');
  if (toggleCountySources) {
    toggleCountySources.addEventListener('click', () => {
      if (toggleCountySources.getAttribute('aria-expanded') === 'true') {
        while (countySourceList.children.length > 5) countySourceList.lastElementChild.remove();
        toggleCountySources.textContent = 'Show ' + moreCountySources.content.children.length + ' more';
        toggleCountySources.setAttribute('aria-expanded', 'false');
        return;
      }
      countySourceList.append(moreCountySources.content.cloneNode(true));
      toggleCountySources.textContent = 'Show fewer';
      toggleCountySources.setAttribute('aria-expanded', 'true');
    });
  }
</script>
</body>
</html>`;
};

const countySourceRow = (source) => `<li class="directory-source">
  <div class="source-main">
    <a href="${escape(source.url)}" target="_blank" rel="noopener noreferrer">${escape(source.name)}</a>
    <span>${escape(source.county)} County</span>
    ${source.coverageNote ? `<p>${escape(source.coverageNote)}</p>` : ''}
    ${source.retrievalGuidance ? `<p class="guidance">${escape(source.retrievalGuidance)}</p>` : ''}
  </div>
</li>`;

const countyPage = (county = '', savedName = '', orderId = '') => {
  const order = orderId ? store.get(orderId) : null;
  const clearHref = order ? `/counties?order=${encodeURIComponent(order.id)}` : '/counties';
  const matching = countySources.list(county);
  const saved = savedName
    ? matching.find((source) => source.name.toLowerCase() === savedName.trim().toLowerCase())
    : null;
  const sources = saved ? [saved, ...matching.filter((source) => source !== saved)] : matching;
  const rows = sources.slice(0, 5).map(countySourceRow).join('\n');
  const moreRows = sources.slice(5).map(countySourceRow).join('\n');
  const more = sources.length - 5;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>County records sources</title>
<style>
  :root { color-scheme: light; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #f6f7f9; color: #16181d; }
  main { max-width: 760px; margin: 0 auto; padding: 24px 16px 48px; }
  a { color: #1f5eff; }
  .back-links { display: flex; flex-wrap: wrap; gap: 8px 16px; margin-bottom: 20px; }
  h1 { font-size: 1.6rem; margin: 0 0 8px; }
  section { background: #fff; border: 1px solid #dde1e7; border-radius: 10px; padding: 16px; margin-bottom: 16px; }
  h2 { font-size: 1rem; margin: 0 0 12px; }
  form { display: grid; gap: 10px; }
  label { display: grid; gap: 4px; font-size: .85rem; color: #4a5160; }
  input { font: inherit; padding: 8px 10px; border: 1px solid #c6ccd6; border-radius: 6px; width: 100%; min-width: 0; background: #fff; color: inherit; }
  button { font: inherit; padding: 8px 12px; border: 0; border-radius: 6px; background: #1f5eff; color: #fff; cursor: pointer; }
  button.text-button { background: none; color: #1f5eff; padding: 8px 0; }
  form.filter { display: flex; flex-wrap: wrap; align-items: end; gap: 8px; margin-bottom: 12px; }
  form.filter label { flex: 1 1 180px; }
  form.filter button { width: auto; }
  .clear-filter { align-self: center; }
  .confirmation { margin: 0 0 12px; color: #17733a; font-weight: 600; }
  ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 12px; }
  .directory-source { border-top: 1px solid #e6e9ef; padding-top: 12px; }
  .directory-source:first-child { border-top: 0; padding-top: 0; }
  .source-main { display: grid; gap: 4px; min-width: 0; }
  .source-main a { overflow-wrap: anywhere; }
  .source-main span, .source-main p { color: #4a5160; margin: 0; font-size: .85rem; overflow-wrap: anywhere; }
  .source-main .guidance { color: #16181d; }
  .empty { margin: 0; color: #4a5160; }
  .error { min-height: 1.2em; margin: 8px 0 0; color: #b42318; }
  @media (min-width: 600px) { form { grid-template-columns: 1fr 1fr; align-items: end; } form .wide { grid-column: 1 / -1; } }
</style>
</head>
<body>
<main>
  <div class="back-links">${order ? `<a href="/titles/${escape(order.id)}">← Back to order</a>` : ''}<a href="/">All title orders</a></div>
  <h1>County records sources</h1>
  <section>
    <h2>Add or update a source</h2>
    <form id="source-form">
      <label>County<input name="county" required></label>
      <label>Source name<input name="name" required></label>
      <label class="wide">URL<input name="url" type="url" required></label>
      <label class="wide">Coverage note<input name="coverageNote"></label>
      <label class="wide">Retrieval guidance<input name="retrievalGuidance"></label>
      <button type="submit" class="wide">Save source</button>
      <p class="error" id="error" role="status"></p>
    </form>
  </section>
  <section>
    <h2>${county ? `${escape(county)} County sources` : 'All sources'}</h2>
    <form class="filter" method="get" action="/counties">
      ${order ? `<input type="hidden" name="order" value="${escape(order.id)}">` : ''}
      <label>County filter<input name="county" value="${escape(county)}" placeholder="Travis"></label>
      <button type="submit">Filter</button>
      ${county ? `<a class="clear-filter" href="${escape(clearHref)}">Clear</a>` : ''}
    </form>
    ${saved ? `<p class="confirmation" id="source-saved" role="status">Saved ${escape(saved.name)} for ${escape(saved.county)} County.</p>` : ''}
    ${rows ? `<ul class="sources" id="directory-source-list">${rows}</ul>${more > 0 ? `<template id="more-directory-sources">${moreRows}</template>
    <button type="button" class="text-button" id="toggle-directory-sources" aria-expanded="false">Show ${more} more</button>` : ''}` : `<p class="empty">${county ? 'No sources saved for this county yet.' : 'No county sources yet. Add the first source above.'}</p>`}
  </section>
</main>
<script>
  const orderId = new URLSearchParams(location.search).get('order');
  const form = document.getElementById('source-form');
  const error = document.getElementById('error');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    error.textContent = '';
    const response = await fetch('/api/county-sources', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(Object.fromEntries(new FormData(form))) });
    const body = await response.json().catch(() => ({}));
    if (response.ok && body.source) {
      const next = new URLSearchParams({ county: body.source.county, saved: body.source.name });
      if (orderId) next.set('order', orderId);
      location.href = '/counties?' + next.toString();
      return;
    }
    error.textContent = body.error ?? 'Check the source, then save again.';
  });
  const directoryList = document.getElementById('directory-source-list');
  const moreDirectorySources = document.getElementById('more-directory-sources');
  const toggleDirectorySources = document.getElementById('toggle-directory-sources');
  if (toggleDirectorySources) {
    toggleDirectorySources.addEventListener('click', () => {
      if (toggleDirectorySources.getAttribute('aria-expanded') === 'true') {
        while (directoryList.children.length > 5) directoryList.lastElementChild.remove();
        toggleDirectorySources.textContent = 'Show ' + moreDirectorySources.content.children.length + ' more';
        toggleDirectorySources.setAttribute('aria-expanded', 'false');
        return;
      }
      directoryList.append(moreDirectorySources.content.cloneNode(true));
      toggleDirectorySources.textContent = 'Show fewer';
      toggleDirectorySources.setAttribute('aria-expanded', 'true');
    });
  }
</script>
</body>
</html>`;
};

const homePage = () => {
  const titles = store.list();
  const open = titles.filter((title) => title.status === 'open').length;
  const complete = titles.filter((title) => title.status === 'complete').length;
  const rows = titles.slice(0, 5).map(orderRow).join('\n');
  const moreRows = titles.slice(5).map(orderRow).join('\n');
  const more = titles.length - 5;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Title Production</title>
<style>
  :root { color-scheme: light; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #f6f7f9; color: #16181d; }
  main { max-width: 760px; margin: 0 auto; padding: 24px 16px 48px; }
  h1 { font-size: 1.6rem; margin: 0 0 4px; }
  .lede { margin: 0 0 20px; color: #4a5160; }
  .counts { display: flex; gap: 24px; margin: 0 0 24px; font-variant-numeric: tabular-nums; }
  .counts strong { display: block; font-size: 1.4rem; }
  .counts span { color: #4a5160; font-size: .85rem; }
  section { background: #fff; border: 1px solid #dde1e7; border-radius: 10px; padding: 16px; margin-bottom: 16px; }
  h2 { font-size: 1rem; margin: 0 0 12px; }
  form.add { display: grid; gap: 10px; grid-template-columns: 1fr; }
  label { display: grid; gap: 4px; font-size: .85rem; color: #4a5160; min-width: 0; }
  input, select { font: inherit; padding: 8px 10px; border: 1px solid #c6ccd6; border-radius: 6px; width: 100%; min-width: 0; background: #fff; color: inherit; }
  button { font: inherit; padding: 8px 12px; border: 0; border-radius: 6px; background: #1f5eff; color: #fff; cursor: pointer; }
  button.text-button { background: none; color: #1f5eff; padding: 8px 0; }
  form.add button { width: 100%; }
  ul.orders { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
  li.order { display: flex; flex-wrap: wrap; gap: 8px 12px; justify-content: space-between; align-items: center; border: 1px solid #e6e9ef; border-radius: 8px; padding: 10px 12px; }
  .order-main { display: grid; gap: 2px; min-width: 0; }
  li.order strong { display: block; overflow-wrap: anywhere; }
  .file-number { color: #1f5eff; font-size: .8rem; font-variant-numeric: tabular-nums; }
  .meta { color: #4a5160; font-size: .85rem; overflow-wrap: anywhere; }
  .order-side { display: flex; align-items: center; gap: 8px; }
  .status { font-size: .85rem; }
  .status.open { color: #4a5160; }
  .status.done { color: #17733a; }
  .empty { margin: 0; color: #4a5160; }
  .error { min-height: 1.2em; margin: 8px 0 0; color: #b42318; }
  .duplicates { margin-top: 12px; overflow-wrap: anywhere; }
  .duplicates p { margin: 0 0 8px; font-weight: 600; }
  .duplicates ul { margin: 0 0 8px; padding-left: 20px; }
  @media (min-width: 600px) {
    form.add { grid-template-columns: 1fr 1fr; align-items: end; }
    form.add .wide { grid-column: 1 / -1; }
    form.add button { width: auto; justify-self: start; }
  }
</style>
</head>
<body>
<main>
  <h1>Title Production</h1>
  <p class="lede">Track every title order from intake to completion.</p>
  <div class="counts">
    <div><strong>${open}</strong><span>open</span></div>
    <div><strong>${complete}</strong><span>complete</span></div>
  </div>
  <section>
    <h2>Add a title order</h2>
    <form class="add" id="add-form">
      <label class="wide">Property address<input name="property" placeholder="120 Main St" required></label>
      <label>County<input name="county" placeholder="Travis" required></label>
      <label>Transaction type
        <select name="transactionType">
          <option value="purchase">Purchase</option>
          <option value="refinance">Refinance</option>
        </select>
      </label>
      <label>Buyer<input name="buyer" placeholder="Maya Chen"></label>
      <label>Seller<input name="seller" placeholder="Luis Ortega"></label>
      <label>Lender<input name="lender" placeholder="First Bank"></label>
      <label>Lender loan number<input name="loanNumber" placeholder="LN-001"></label>
      <label>Loan amount<input name="loanAmount" type="number" min="0" step="0.01" inputmode="decimal" placeholder="420000"></label>
      <label>Sales price<input name="salesPrice" type="number" min="0" step="0.01" inputmode="decimal" placeholder="525000"></label>
      <label>Closing date<input name="closingDate" type="date"></label>
      <button type="submit" class="wide">Add order</button>
    </form>
    <p class="error" id="error" role="status"></p>
    <div class="duplicates" id="duplicates" hidden></div>
  </section>
  <section>
    <h2>Title orders</h2>
    <p><a href="/counties">County records sources</a> · <a href="/import">Import orders from CSV</a></p>
    ${rows ? `<ul class="orders" id="orders-list">${rows}</ul>${more > 0 ? `<template id="more-orders">${moreRows}</template>
    <button type="button" class="text-button" id="toggle-orders" aria-expanded="false">Show ${more} more</button>` : ''}` : '<p class="empty">No title orders yet.</p>'}
  </section>
</main>
<script>
  const form = document.getElementById('add-form');
  const error = document.getElementById('error');
  const duplicates = document.getElementById('duplicates');
  const submitOrder = async (overrideDuplicates = false) => {
    error.textContent = '';
    duplicates.hidden = true;
    duplicates.replaceChildren();
    const data = Object.fromEntries(new FormData(form));
    if (overrideDuplicates) data.overrideDuplicates = true;
    const response = await fetch('/api/titles', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
    if (response.ok) { location.reload(); return; }
    const body = await response.json().catch(() => ({}));
    if (response.status === 409 && Array.isArray(body.duplicates)) {
      const heading = document.createElement('p');
      heading.textContent = 'Possible duplicate order';
      const list = document.createElement('ul');
      for (const match of body.duplicates) {
        const item = document.createElement('li');
        item.textContent = match.fileNumber + ' · ' + match.property + ' · Loan ' + match.loanNumber;
        list.append(item);
      }
      const addAnyway = document.createElement('button');
      addAnyway.type = 'button';
      addAnyway.textContent = 'Add anyway';
      addAnyway.addEventListener('click', () => submitOrder(true));
      duplicates.replaceChildren(heading, list, addAnyway);
      duplicates.hidden = false;
    }
    error.textContent = body.error ?? 'Check the order details, then add the order again.';
  };
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submitOrder();
  });
  const list = document.getElementById('orders-list');
  const moreOrders = document.getElementById('more-orders');
  const toggleOrders = document.getElementById('toggle-orders');
  if (toggleOrders) {
    toggleOrders.addEventListener('click', () => {
      if (toggleOrders.getAttribute('aria-expanded') === 'true') {
        while (list.children.length > 5) list.lastElementChild.remove();
        toggleOrders.textContent = 'Show ' + moreOrders.content.children.length + ' more';
        toggleOrders.setAttribute('aria-expanded', 'false');
        return;
      }
      list.append(moreOrders.content.cloneNode(true));
      toggleOrders.textContent = 'Show fewer';
      toggleOrders.setAttribute('aria-expanded', 'true');
    });
  }
  document.addEventListener('submit', async (event) => {
    const complete = event.target.closest('form.complete');
    if (!complete) return;
    event.preventDefault();
    await fetch('/api/titles/' + encodeURIComponent(complete.dataset.id) + '/complete', { method: 'POST' });
    location.reload();
  });
</script>
</body>
</html>`;
};

const importPage = () => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Import title orders</title>
<style>
  :root { color-scheme: light; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #f6f7f9; color: #16181d; }
  main { max-width: 760px; margin: 0 auto; padding: 24px 16px 48px; }
  h1 { font-size: 1.6rem; margin: 0 0 4px; }
  h2 { font-size: 1rem; margin: 0 0 12px; }
  p { line-height: 1.5; }
  .lede { margin: 0 0 20px; color: #4a5160; }
  section { background: #fff; border: 1px solid #dde1e7; border-radius: 10px; padding: 16px; margin-bottom: 16px; }
  pre { white-space: pre-wrap; overflow-wrap: anywhere; background: #f6f7f9; padding: 12px; border-radius: 6px; font-size: .8rem; }
  form { display: grid; gap: 12px; }
  label { display: grid; gap: 4px; font-size: .85rem; color: #4a5160; }
  textarea { font: inherit; padding: 10px; border: 1px solid #c6ccd6; border-radius: 6px; width: 100%; min-width: 0; resize: vertical; background: #fff; color: inherit; }
  button { font: inherit; padding: 8px 12px; border: 0; border-radius: 6px; background: #1f5eff; color: #fff; cursor: pointer; justify-self: start; }
  .error { min-height: 1.2em; margin: 0; color: #b42318; }
</style>
</head>
<body>
<main>
  <h1>Import title orders</h1>
  <p class="lede">Add every order in one CSV, or fix the row named in the error.</p>
  <section>
    <h2>CSV template</h2>
    <p>Use this header and one order per row.</p>
    <pre id="csv-template">${CSV_TEMPLATE}</pre>
    <p>Property and county are required. Transaction type is purchase or refinance. Amounts are numbers of 0 or more. Closing date uses YYYY-MM-DD. Leave optional fields blank.</p>
  </section>
  <section>
    <form id="import-form">
      <label for="csv">CSV orders</label>
      <textarea id="csv" name="csv" rows="10" required>${CSV_TEMPLATE}</textarea>
      <button type="submit">Import orders</button>
      <p class="error" id="error" role="status"></p>
    </form>
  </section>
  <p><a href="/">Back to title orders</a></p>
</main>
<script>
  const form = document.getElementById('import-form');
  const error = document.getElementById('error');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    error.textContent = '';
    const response = await fetch('/api/titles/import', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ csv: form.elements.csv.value }) });
    if (response.ok) { location.href = '/'; return; }
    const body = await response.json().catch(() => ({}));
    error.textContent = body.error ?? 'Check the CSV, then import again.';
  });
</script>
</body>
</html>`;

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? '/', 'http://127.0.0.1');
  const path = url.pathname;

  if (request.method === 'GET' && path === '/') {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end(homePage());
    return;
  }
  if (request.method === 'GET' && path === '/import') {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end(importPage());
    return;
  }
  if (request.method === 'GET' && path === '/counties') {
    const params = new URL(request.url ?? '/', 'http://127.0.0.1').searchParams;
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end(countyPage(params.get('county') ?? '', params.get('saved') ?? '', params.get('order') ?? ''));
    return;
  }
  if (request.method === 'GET' && path === '/healthz') return sendJson(response, 200, { ok: true, commit: process.env.MAINWORKS_SERVED_COMMIT });
  const detail = /^\/titles\/([^/]+)$/.exec(path);
  if (request.method === 'GET' && detail) {
    const title = store.get(detail[1]);
    if (!title) {
      response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      response.end('Not found\n');
      return;
    }
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end(detailPage(title, countySources.list(title.county)));
    return;
  }
  if (request.method === 'GET' && path === '/api/titles') {
    const titles = store.list();
    return sendJson(response, 200, { titles, open: titles.filter((title) => title.status === 'open').length });
  }
  if (request.method === 'POST' && path === '/api/titles') {
    const body = await readJson(request);
    if (body === null) return sendJson(response, 400, { error: 'Send a JSON body with a property and county.' });
    const created = store.create(body);
    if (created.duplicates) return sendJson(response, 409, { error: 'Review the matching order or choose Add anyway.', duplicates: created.duplicates });
    if (created.error) return sendJson(response, 400, { error: created.error });
    return sendJson(response, 201, { title: created.title });
  }
  if (request.method === 'POST' && path === '/api/titles/import') {
    const body = await readJson(request);
    const imported = importTitleOrders(store, body?.csv);
    if (imported.error) return sendJson(response, 400, { error: imported.error });
    return sendJson(response, 201, { titles: imported.titles });
  }
  if (request.method === 'POST' && path === '/api/model-config') {
    const body = await readJson(request);
    if (body === null) return sendJson(response, 400, { error: 'Send a JSON body with a model URL and model name.' });
    const saved = modelConfig.set(body);
    if (saved.error) return sendJson(response, 400, { error: saved.error });
    return sendJson(response, 200, { model: saved.config });
  }
  if (request.method === 'POST' && path === '/api/county-sources') {
    const body = await readJson(request);
    if (body === null) return sendJson(response, 400, { error: 'Send a JSON body with a county, source name and URL.' });
    const saved = countySources.save(body);
    if (saved.error) return sendJson(response, 400, { error: saved.error });
    return sendJson(response, 201, { source: saved.source });
  }
  const single = /^\/api\/titles\/([^/]+)$/.exec(path);
  if (request.method === 'GET' && single) {
    const title = store.get(single[1]);
    return title ? sendJson(response, 200, { title }) : sendJson(response, 404, { error: 'No title order with that id.' });
  }
  const documents = /^\/api\/titles\/([^/]+)\/documents$/.exec(path);
  if (request.method === 'GET' && documents) {
    const title = store.get(documents[1]);
    return title
      ? sendJson(response, 200, {
        documents: title.documents ?? [],
        checklist: buildDocumentChecklist(title),
        items: listDocumentItems(title),
        missing: missingDocumentCount(title),
      })
      : sendJson(response, 404, { error: 'No title order with that id.' });
  }
  if (request.method === 'POST' && documents) {
    const body = await readJson(request);
    const added = store.addDocument(documents[1], body?.name, body?.text);
    if (!added) return sendJson(response, 404, { error: 'No title order with that id.' });
    if (added.error) return sendJson(response, 400, { error: added.error });
    return sendJson(response, 201, { title: added.title });
  }
  const upload = /^\/api\/titles\/([^/]+)\/documents\/upload$/.exec(path);
  if (request.method === 'POST' && upload) {
    const input = await readUpload(request);
    if (input.error) return sendJson(response, 400, { error: input.error });
    const added = store.uploadDocument(upload[1], input);
    if (!added) return sendJson(response, 404, { error: 'No title order with that id.' });
    if (added.error) return sendJson(response, 400, { error: added.error });
    return sendJson(response, 201, { title: added.title, document: added.document });
  }
  const documentFile = /^\/api\/titles\/([^/]+)\/documents\/(\d+)\/file$/.exec(path);
  if (request.method === 'GET' && documentFile) {
    const stored = store.readDocumentFile(documentFile[1], Number(documentFile[2]));
    if (!stored) return sendJson(response, 404, { error: 'No uploaded file with that index.' });
    const fallback = stored.file.name.replace(/[^\x20-\x7e]|["\\]/g, '_');
    const disposition = url.searchParams.get('download') === '1' ? 'attachment' : 'inline';
    response.writeHead(200, {
      'content-type': stored.file.type,
      'content-length': stored.data.length,
      'content-disposition': `${disposition}; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(stored.file.name)}`,
      'x-content-type-options': 'nosniff',
    });
    response.end(stored.data);
    return;
  }
  const deleteDocument = /^\/api\/titles\/([^/]+)\/documents\/(\d+)$/.exec(path);
  if (request.method === 'DELETE' && deleteDocument) {
    const deleted = store.deleteDocumentFile(deleteDocument[1], Number(deleteDocument[2]));
    if (!deleted) return sendJson(response, 404, { error: 'No uploaded file with that index.' });
    return sendJson(response, 200, { title: deleted.title, document: deleted.document });
  }
  const extract = /^\/api\/titles\/([^/]+)\/documents\/(\d+)\/extract$/.exec(path);
  if (request.method === 'POST' && extract) {
    const extracted = await extractDocument({ store, modelConfigStore: modelConfig, titleId: extract[1], documentIndex: Number(extract[2]) });
    if (extracted.error) return sendJson(response, extracted.status, { error: extracted.error });
    return sendJson(response, 200, { extraction: extracted.extraction, title: extracted.title });
  }
  const accept = /^\/api\/titles\/([^/]+)\/documents\/(\d+)\/accept$/.exec(path);
  if (request.method === 'POST' && accept) {
    const body = await readJson(request);
    if (body === null) return sendJson(response, 400, { error: 'Send a JSON body with the fields to accept.' });
    const accepted = acceptExtraction({ store, titleId: accept[1], documentIndex: Number(accept[2]), fields: body.fields });
    if (accepted.error) return sendJson(response, accepted.status, { error: accepted.error });
    return sendJson(response, 200, { title: accepted.title, extraction: accepted.extraction });
  }
  const reject = /^\/api\/titles\/([^/]+)\/documents\/(\d+)\/reject$/.exec(path);
  if (request.method === 'POST' && reject) {
    const body = await readJson(request);
    if (body === null) return sendJson(response, 400, { error: 'Send a JSON body with the fields to reject.' });
    const rejected = rejectExtraction({ store, titleId: reject[1], documentIndex: Number(reject[2]), fields: body.fields });
    if (rejected.error) return sendJson(response, rejected.status, { error: rejected.error });
    return sendJson(response, 200, { title: rejected.title, extraction: rejected.extraction });
  }
  const received = /^\/api\/titles\/([^/]+)\/documents\/(\d+)\/received$/.exec(path);
  if (request.method === 'POST' && received) {
    const changed = store.receiveDocument(received[1], Number(received[2]));
    if (!changed) return sendJson(response, 404, { error: 'No document with that index.' });
    return sendJson(response, 200, { title: changed.title });
  }
  const status = /^\/api\/titles\/([^/]+)\/status$/.exec(path);
  if (request.method === 'POST' && status) {
    const body = await readJson(request);
    const changed = store.changeStatus(status[1], body?.status, body?.note);
    if (!changed) return sendJson(response, 404, { error: 'No title order with that id.' });
    if (changed.error) return sendJson(response, 400, { error: changed.error });
    return sendJson(response, 200, { title: changed.title });
  }
  const complete = /^\/api\/titles\/([^/]+)\/complete$/.exec(path);
  if (request.method === 'POST' && complete) {
    const title = store.complete(complete[1]);
    if (!title) return sendJson(response, 404, { error: 'No title order with that id.' });
    return sendJson(response, 200, { title });
  }
  if (path.startsWith('/api/')) return sendJson(response, 404, { error: 'Not found.' });
  response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
  response.end('Not found\n');
});

server.listen(port, '0.0.0.0', () => {
  console.log(`title-production serving on http://0.0.0.0:${port}/`);
});
