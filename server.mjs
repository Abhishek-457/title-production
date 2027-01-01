import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { CSV_TEMPLATE, importTitleOrders } from './src/title-import.mjs';
import { acceptExtraction, extractDocument, extractionFieldLabels, openModelConfig, rejectExtraction } from './src/title-extraction.mjs';
import { openCountySourceStore } from './src/county-sources.mjs';
import { filterTitles, openTitleStore, titleStatuses, validateTitleFilters } from './src/titles.mjs';
import { appShell, escapeHtml as escape } from './src/ui.mjs';

const port = Number(process.env.PORT || process.env.MAINWORKS_E2E_SERVE_PORT || 43911);
const store = openTitleStore();
const modelConfig = openModelConfig();
const countySources = openCountySourceStore();
const styles = readFileSync(new URL('./public/styles.css', import.meta.url));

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

const transactionLabel = (type) => (type ? `${type.charAt(0).toUpperCase()}${type.slice(1)}` : '');
const statusBadge = (status) => `<span class="badge status-${escape(status)}">${escape(transactionLabel(status))}</span>`;

const orderRow = (title) => {
  const missing = (title.documents ?? []).filter((document) => document.status === 'missing').length;
  return `<li class="order">
  <div class="order-main">
    <a class="file-number" href="/titles/${escape(title.id)}">${escape(title.fileNumber ?? '')}</a>
    <strong>${escape(title.property)}</strong>
    <span class="meta">${escape(title.county)} County${title.transactionType ? ` · ${escape(transactionLabel(title.transactionType))}` : ''}</span>
    <span class="meta">${missing} missing document${missing === 1 ? '' : 's'}</span>
  </div>
  ${title.status === 'open'
    ? `<div class="order-side">${statusBadge(title.status)}<form class="complete" data-id="${escape(title.id)}"><button type="submit" class="secondary">Mark complete</button></form></div>`
    : `<div class="order-side">${statusBadge(title.status)}</div>`}
</li>`;
};

const editInput = (label, name, value, type = 'text', required = false) => `<label>${escape(label)}<input type="${type}" name="${name}" value="${escape(value ?? '')}"${type === 'number' ? ' min="0" step="any"' : ''}${required ? ' required' : ''}></label>`;
const detailRow = (label, value, field) => `<div><dt>${escape(label)}</dt><dd${field ? ` data-detail="${escape(field)}"` : ''}>${escape(value ?? '—')}</dd></div>`;
const activityTitle = (entry) => {
  if (entry.action === 'extraction') return 'AI extraction';
  if (entry.action === 'acceptance') return 'Fields accepted';
  if (entry.action === 'rejection') return 'Fields rejected';
  return transactionLabel(entry.status);
};
const activityRow = (entry) => `<li class="activity-entry"><div class="activity-meta"><strong>${escape(activityTitle(entry))}</strong><time datetime="${escape(entry.at)}">${escape(entry.at)}</time></div>${entry.note ? `<p class="note">${escape(entry.note)}</p>` : ''}</li>`;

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

const documentRow = (document, index) => {
  const hasText = typeof document.text === 'string' && document.text.trim().length > 0;
  return `<li class="document-entry">
    <div class="activity-meta"><strong>${escape(document.name)}</strong><span>${document.status === 'received' ? 'Received' : 'Missing'}</span></div>
    ${document.receivedAt ? `<time datetime="${escape(document.receivedAt)}">${escape(document.receivedAt)}</time>` : `<form class="receive-document" data-index="${index}"><button type="submit" class="secondary">Mark received</button></form>`}
    ${hasText ? `<div class="document-extract"><span class="meta">Document text ready</span><form class="extract-document" data-index="${index}"><button type="submit">Extract with AI</button></form></div>` : ''}
    ${extractionPanel(document, index)}
  </li>`;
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
  const documents = title.documents ?? [];
  const documentRows = documents.slice(0, 5).map(documentRow).join('\n');
  const moreDocumentRows = documents.slice(5).map((document, index) => documentRow(document, index + 5)).join('\n');
  const moreDocuments = documents.length - 5;
  const initialDetails = JSON.stringify({
    property: title.property ?? '',
    county: title.county ?? '',
    transactionType: title.transactionType ?? '',
    buyer: title.buyer ?? '',
    seller: title.seller ?? '',
    lender: title.lender ?? '',
    loanAmount: title.loanAmount ?? '',
    salesPrice: title.salesPrice ?? '',
    closingDate: title.closingDate ?? '',
  }).replace(/</g, '\\u003c');
  const content = `
  <section class="card" id="details">
    <div class="current">
      <h2>Details</h2>
      <button type="button" class="secondary" id="edit-details">Edit details</button>
    </div>
    <dl id="details-list">
      ${detailRow('File number', title.fileNumber)}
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
    <form id="edit-form" class="form-grid" hidden>
      ${editInput('Property', 'property', title.property, 'text', true)}
      ${editInput('County', 'county', title.county, 'text', true)}
      <label>Transaction type<select name="transactionType"><option value="">Not specified</option>${['purchase', 'refinance'].map((type) => `<option value="${type}"${type === title.transactionType ? ' selected' : ''}>${transactionLabel(type)}</option>`).join('')}</select></label>
      ${editInput('Buyer', 'buyer', title.buyer)}
      ${editInput('Seller', 'seller', title.seller)}
      ${editInput('Lender', 'lender', title.lender)}
      ${editInput('Loan amount', 'loanAmount', title.loanAmount, 'number')}
      ${editInput('Sales price', 'salesPrice', title.salesPrice, 'number')}
      ${editInput('Closing date', 'closingDate', title.closingDate, 'date')}
      <div class="filter-actions wide">
        <button type="submit">Save details</button>
        <button type="button" class="secondary" id="cancel-edit">Cancel</button>
      </div>
      <p class="error" id="edit-error" role="status"></p>
    </form>
  </section>
  <section class="card">
    <div class="current"><h2>Current status</h2>${statusBadge(title.status)}</div>
    <form id="status-form" class="form-grid">
      <label>Move to
        <select name="status">${titleStatuses.map((status) => `<option value="${status}"${status === title.status ? ' selected' : ''}>${transactionLabel(status)}</option>`).join('')}</select>
      </label>
      <label>Note<input name="note" placeholder="What happened?"></label>
      <button type="submit">Save status</button>
      <p class="error" id="error" role="status"></p>
    </form>
  </section>
  <section id="documents">
    <h2>Documents</h2>
    ${documents.length ? `<ul class="documents" id="documents-list">${documentRows}</ul>${moreDocuments > 0 ? `<template id="more-documents">${moreDocumentRows}</template>
    <button type="button" class="text-button" id="toggle-documents" aria-expanded="false">Show ${moreDocuments} more</button>` : ''}` : '<p class="empty-state">No documents yet.</p>'}
    <p class="status-message" id="extraction-status" role="status" aria-live="polite"></p>
    <h3 class="subsection-title">Add a document</h3>
    <form id="add-document-form" class="form-grid">
      <label>Document name<input name="name" placeholder="Warranty deed" required></label>
      <label class="wide">Document text<textarea name="text" rows="4" placeholder="Paste the document text to extract fields"></textarea></label>
      <label class="wide">Upload a text file<input type="file" name="file" id="document-file" accept=".txt,.md,text/plain"></label>
      <button type="submit">Add document</button>
      <p class="error" id="document-error" role="status"></p>
    </form>
  </section>
  <section>
    <h2>County sources</h2>
    ${sources.length ? `<ul class="sources" id="county-source-list">${sourceRows}</ul>${moreSources > 0 ? `<template id="more-county-sources">${moreSourceRows}</template>
    <button type="button" class="text-button" id="toggle-county-sources" aria-expanded="false">Show ${moreSources} more</button>` : ''}<p class="source-manage"><a href="${escape(countyDirectoryHref)}">Manage ${escape(title.county)} County sources</a></p>` : `<p class="empty-state">No sources saved for ${escape(title.county)} County yet.</p>
    <a class="next-action" href="${escape(countyDirectoryHref)}">Add a source for ${escape(title.county)} County</a>`}
  </section>
  <section class="card" id="activity">
    <h2>Activity</h2>
    ${activity.length ? `<ul class="activity" id="activity-list">${rows}</ul>${more > 0 ? `<template id="more-activity">${moreRows}</template>
    <button type="button" class="text-button" id="toggle-activity" aria-expanded="false">Show ${more} more</button>` : ''}` : '<p class="empty-state">No activity yet.</p>'}
  </section>
`;
  const script = `
  const statusForm = document.getElementById('status-form');
  const statusError = document.getElementById('error');
  statusForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    statusError.textContent = '';
    const data = Object.fromEntries(new FormData(statusForm));
    const response = await fetch('/api/titles/${escape(title.id)}/status', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
    if (response.ok) { location.reload(); return; }
    const body = await response.json().catch(() => ({}));
    statusError.textContent = body.error ?? 'Choose a listed status and save again.';
  });
  const editForm = document.getElementById('edit-form');
  const editError = document.getElementById('edit-error');
  const detailsList = document.getElementById('details-list');
  const editButton = document.getElementById('edit-details');
  const cancelEdit = document.getElementById('cancel-edit');
  const orderHeading = document.getElementById('order-property');
  let orderProperty = orderHeading ? orderHeading.textContent : '';
  let savedDetails = ${initialDetails};
  const resetEditForm = () => {
    for (const [name, value] of Object.entries(savedDetails)) {
      const input = editForm.elements[name];
      if (input) input.value = value ?? '';
    }
    editError.textContent = '';
  };
  const setEditing = (editing) => {
    resetEditForm();
    detailsList.hidden = editing;
    editForm.hidden = !editing;
    editButton.hidden = editing;
    if (orderHeading) orderHeading.textContent = editing ? 'Edit order details' : orderProperty;
    if (editing) editForm.elements.property.focus();
  };
  editButton.addEventListener('click', () => setEditing(true));
  cancelEdit.addEventListener('click', () => {
    setEditing(false);
    editButton.focus();
  });
  editForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    editError.textContent = '';
    const data = Object.fromEntries(new FormData(editForm));
    const response = await fetch('/api/titles/${escape(title.id)}', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
    if (response.ok) { location.reload(); return; }
    const body = await response.json().catch(() => ({}));
    editError.textContent = body.error ?? 'Check the details and save again.';
  });
  const documentForm = document.getElementById('add-document-form');
  const documentError = document.getElementById('document-error');
  const extractionStatus = document.getElementById('extraction-status');
  const showExtractionStatus = (message, isError = false) => {
    extractionStatus.textContent = message;
    extractionStatus.className = isError ? 'status-message error' : 'status-message';
  };
  const updateDetails = (title) => {
    orderProperty = title.property;
    const property = document.getElementById('order-property');
    if (property && editForm.hidden) property.textContent = title.property;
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
    for (const name of ['property', 'county', 'transactionType', 'buyer', 'seller', 'lender', 'loanAmount', 'salesPrice', 'closingDate']) {
      savedDetails[name] = title[name] ?? '';
      const input = editForm.elements[name];
      if (input) input.value = title[name] ?? '';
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
    const data = { name: documentForm.elements.name.value, text: documentForm.elements.text.value };
    const response = await fetch('/api/titles/${escape(title.id)}/documents', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
    if (response.ok) { location.reload(); return; }
    const body = await response.json().catch(() => ({}));
    documentError.textContent = body.error ?? 'Add a document name and try again.';
  });
  const documentFile = document.getElementById('document-file');
  if (documentFile) {
    documentFile.addEventListener('change', async () => {
      const file = documentFile.files?.[0];
      if (!file) return;
      if (!/\.(txt|md)$/i.test(file.name) && !file.type.startsWith('text/')) {
        documentError.textContent = 'Choose a text file.';
        documentFile.value = '';
        return;
      }
      documentError.textContent = '';
      documentForm.elements.text.value = await file.text();
      if (!documentForm.elements.name.value.trim()) documentForm.elements.name.value = file.name.replace(/\.[^.]+$/, '');
    });
  }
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
`;
  return appShell({
    title: title.fileNumber ?? title.property,
    heading: title.property,
    headingId: 'order-property',
    description: 'Review the order status, documents and activity.',
    active: 'worklist',
    content,
    script,
  });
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
  const content = `
  ${order ? `<p class="back-link"><a href="/titles/${escape(order.id)}">← Back to order</a></p>` : ''}
  <section class="card">
    <h2>${county ? `${escape(county)} County sources` : 'All sources'}</h2>
    <form class="filter" method="get" action="/counties">
      ${order ? `<input type="hidden" name="order" value="${escape(order.id)}">` : ''}
      <label>County filter<input name="county" value="${escape(county)}" placeholder="Travis"></label>
      <button type="submit">Filter</button>
      ${county ? `<a class="clear-filter" href="${escape(clearHref)}">Clear</a>` : ''}
    </form>
    ${saved ? `<p class="confirmation" id="source-saved" role="status">Saved ${escape(saved.name)} for ${escape(saved.county)} County.</p>` : ''}
    ${rows ? `<ul class="sources" id="directory-source-list">${rows}</ul>${more > 0 ? `<template id="more-directory-sources">${moreRows}</template>
    <button type="button" class="text-button" id="toggle-directory-sources" aria-expanded="false">Show ${more} more</button>` : ''}` : `<p class="empty-state">${county ? 'No sources saved for this county yet.' : 'No county sources yet.'}</p>`}
  </section>
  <section class="card">
    <h2>Add or update a source</h2>
    <form id="source-form" class="form-grid">
      <label>County<input name="county" required></label>
      <label>Source name<input name="name" required></label>
      <label class="wide">URL<input name="url" type="url" required></label>
      <label class="wide">Coverage note<input name="coverageNote"></label>
      <label class="wide">Retrieval guidance<input name="retrievalGuidance"></label>
      <button type="submit" class="wide">Save source</button>
      <p class="error" id="error" role="status"></p>
    </form>
  </section>
`;
  const script = `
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
`;
  return appShell({
    title: 'County records sources',
    heading: 'County records sources',
    description: 'Keep county offices and records sites in one shared directory.',
    content,
    script,
  });
};

const homePage = (query = {}) => {
  const allTitles = store.list();
  const validated = validateTitleFilters(query);
  const titles = validated.error ? allTitles : filterTitles(allTitles, validated.filters);
  const submitted = (key) => (typeof query[key] === 'string' ? query[key] : '');
  const hasFilters = ['status', 'county', 'closingBefore', 'q'].some((key) => submitted(key).trim());
  const selectedStatus = validated.filters?.status ?? submitted('status').trim();
  const statusOptions = titleStatuses.map((status) => `<option value="${status}"${status === selectedStatus ? ' selected' : ''}>${transactionLabel(status)}</option>`).join('');
  const invalidStatus = selectedStatus && !titleStatuses.includes(selectedStatus)
    ? `<option value="${escape(submitted('status'))}" selected>${escape(submitted('status'))}</option>` : '';
  const open = allTitles.filter((title) => title.status === 'open').length;
  const complete = allTitles.filter((title) => title.status === 'complete').length;
  const rows = titles.slice(0, 5).map(orderRow).join('\n');
  const moreRows = titles.slice(5).map(orderRow).join('\n');
  const more = titles.length - 5;
  const content = `
  <div class="counts">
    <div><strong>${open}</strong><span>open</span></div>
    <div><strong>${complete}</strong><span>complete</span></div>
  </div>
  <section class="card" id="title-orders">
    <h2>Title orders</h2>
    <details class="filter-panel"${hasFilters || validated.error ? ' open' : ''}>
      <summary>Filter title orders</summary>
      <form class="form-grid filters" method="get" action="/">
        <label>Status<select name="status"><option value="">All statuses</option>${statusOptions}${invalidStatus}</select></label>
        <label>County<input name="county" value="${escape(submitted('county'))}"></label>
        <label>Closing before<input name="closingBefore" type="date" value="${escape(submitted('closingBefore'))}"></label>
        <label>File number or property<input name="q" value="${escape(submitted('q'))}"></label>
        <div class="filter-actions wide"><button type="submit">Apply filters</button>${hasFilters ? '<a class="button secondary" href="/">Clear filters</a>' : ''}</div>
      </form>
      ${validated.error ? `<p class="error" id="filter-error" role="alert">${escape(validated.error)}</p>` : ''}
    </details>
    <p class="section-links"><a href="/counties">County records sources</a> · <a href="/import">Import orders from CSV</a></p>
    ${rows ? `<ul class="orders" id="orders-list">${rows}</ul>${more > 0 ? `<template id="more-orders">${moreRows}</template>
    <button type="button" class="text-button" id="toggle-orders" aria-expanded="false">Show ${more} more</button>` : ''}` : `<div class="empty-state"><p>${hasFilters ? 'No title orders match these filters.' : 'No title orders yet.'}</p>${hasFilters ? '' : '<a class="button secondary" href="#new-order">Add the first order</a>'}</div>`}
  </section>
  <section class="card" id="new-order">
    <h2>Add a title order</h2>
    <form class="form-grid" id="add-form">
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
    <p class="error" id="error" role="status" aria-live="polite"></p>
    <div class="duplicates" id="duplicates" hidden></div>
  </section>
`;
  const script = `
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
      addAnyway.className = 'secondary';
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
`;
  return appShell({
    title: 'Title orders',
    heading: 'Title workspace',
    description: 'Track every title order from intake to completion.',
    active: 'worklist',
    content,
    script,
  });
};

const importPage = () => {
  const content = `
  <section class="card">
    <h2>Import CSV</h2>
    <form id="import-form" class="form-grid">
      <label class="wide" for="csv">CSV orders</label>
      <textarea class="wide" id="csv" name="csv" rows="6" required>${CSV_TEMPLATE}</textarea>
      <button type="submit">Import orders</button>
      <p class="error" id="error" role="status"></p>
    </form>
  </section>
  <section class="card">
    <h2>CSV template</h2>
    <p>Use this header and one order per row.</p>
    <pre id="csv-template">${CSV_TEMPLATE}</pre>
    <p>Property and county are required. Transaction type is purchase or refinance. Amounts are numbers of 0 or more. Closing date uses YYYY-MM-DD. Leave optional fields blank.</p>
  </section>

`;
  const script = `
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
`;
  return appShell({
    title: 'Import title orders',
    heading: 'Import title orders',
    description: 'Add every order in one CSV, or fix the row named in the error.',
    active: 'import',
    content,
    script,
  });
};

const notFoundPage = () => appShell({
  title: 'Page not found',
  heading: 'Page not found',
  description: 'The page may have moved, or the title order may no longer be available.',
  active: 'worklist',
  content: '<section class="card empty-state"><p>Return to the worklist to choose a title order.</p><a class="button secondary" href="/">Open worklist</a></section>',
});

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? '/', 'http://127.0.0.1');
  const path = url.pathname;

  if (request.method === 'GET' && path === '/styles.css') {
    response.writeHead(200, { 'content-type': 'text/css; charset=utf-8' });
    response.end(styles);
    return;
  }

  if (request.method === 'GET' && path === '/') {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end(homePage(Object.fromEntries(url.searchParams)));
    return;
  }
  if (request.method === 'GET' && path === '/import') {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end(importPage());
    return;
  }
  if (request.method === 'GET' && path === '/counties') {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end(countyPage(url.searchParams.get('county') ?? '', url.searchParams.get('saved') ?? '', url.searchParams.get('order') ?? ''));
    return;
  }
  if (request.method === 'GET' && path === '/healthz') return sendJson(response, 200, { ok: true, commit: process.env.MAINWORKS_SERVED_COMMIT });
  const detail = /^\/titles\/([^/]+)$/.exec(path);
  if (request.method === 'GET' && detail) {
    const title = store.get(detail[1]);
    if (!title) {
      response.writeHead(404, { 'content-type': 'text/html; charset=utf-8' });
      response.end(notFoundPage());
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
  if (request.method === 'POST' && single) {
    const body = await readJson(request);
    const updated = store.update(single[1], body);
    if (!updated) return sendJson(response, 404, { error: 'No title order with that id.' });
    if (updated.error) return sendJson(response, 400, { error: updated.error });
    return sendJson(response, 200, { title: updated.title });
  }
  const documents = /^\/api\/titles\/([^/]+)\/documents$/.exec(path);
  if (request.method === 'POST' && documents) {
    const body = await readJson(request);
    const added = store.addDocument(documents[1], body?.name, body?.text);
    if (!added) return sendJson(response, 404, { error: 'No title order with that id.' });
    if (added.error) return sendJson(response, 400, { error: added.error });
    return sendJson(response, 201, { title: added.title });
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
  response.writeHead(404, { 'content-type': 'text/html; charset=utf-8' });
  response.end(notFoundPage());
});

server.listen(port, '0.0.0.0', () => {
  console.log(`title-production serving on http://0.0.0.0:${port}/`);
});
