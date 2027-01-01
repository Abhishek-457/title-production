import { createServer } from 'node:http';
import { CSV_TEMPLATE, importTitleOrders } from './src/title-import.mjs';
import { openCountySourceStore } from './src/county-sources.mjs';
import { filterTitles, openTitleStore, titleStatuses, validateTitleFilters } from './src/titles.mjs';
import { appShell, escapeHtml as escape } from './src/ui.mjs';

const port = Number(process.env.PORT || process.env.MAINWORKS_E2E_SERVE_PORT || 43911);
const store = openTitleStore();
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

const detailRow = (label, value) => `<div><dt>${escape(label)}</dt><dd>${escape(value ?? '—')}</dd></div>`;
const activityRow = (entry) => `<li class="activity-entry"><div class="activity-meta"><strong>${escape(transactionLabel(entry.status))}</strong><time datetime="${escape(entry.at)}">${escape(entry.at)}</time></div>${entry.note ? `<p class="note">${escape(entry.note)}</p>` : ''}</li>`;
const documentRow = (document, index) => `<li class="document-entry"><div class="activity-meta"><strong>${escape(document.name)}</strong><span>${document.status === 'received' ? 'Received' : 'Missing'}</span></div>${document.receivedAt ? `<time datetime="${escape(document.receivedAt)}">${escape(document.receivedAt)}</time>` : `<form class="receive-document" data-index="${index}"><button type="submit" class="secondary">Mark received</button></form>`}</li>`;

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
  const content = `
  <a class="back" href="/">← All title orders</a>
  <section class="card">
    <div class="current"><h2>Current status</h2>${statusBadge(title.status)}</div>
    <form id="status-form" class="form-grid">
      <label>Move to
        <select name="status">${titleStatuses.map((status) => `<option value="${status}"${status === title.status ? ' selected' : ''}>${transactionLabel(status)}</option>`).join('')}</select>
      </label>
      <label>Note<input name="note" placeholder="What happened?"></label>
      <button type="submit">Save status</button>
      <p class="error" id="error" role="status" aria-live="polite"></p>
    </form>
  </section>
  <section id="documents">
    <h2>Documents</h2>
    <form id="add-document-form" class="form-grid">
      <label>Document name<input name="name" placeholder="Warranty deed" required></label>
      <button type="submit">Add document</button>
      <p class="error" id="document-error" role="status" aria-live="polite"></p>
    </form>
    ${documents.length ? `<ul class="documents" id="documents-list">${documentRows}</ul>${moreDocuments > 0 ? `<template id="more-documents">${moreDocumentRows}</template>
    <button type="button" class="text-button" id="toggle-documents" aria-expanded="false">Show ${moreDocuments} more</button>` : ''}` : '<p class="empty-state">No documents yet.</p>'}
  </section>
  <section class="card">
    <h2>Details</h2>
    <dl>
      ${detailRow('County', `${title.county} County`)}
      ${detailRow('Transaction type', transactionLabel(title.transactionType) || null)}
      ${detailRow('Buyer', title.buyer)}
      ${detailRow('Seller', title.seller)}
      ${detailRow('Lender', title.lender)}
      ${detailRow('Loan amount', title.loanAmount)}
      ${detailRow('Sales price', title.salesPrice)}
      ${detailRow('Closing date', title.closingDate)}
    </dl>
  </section>
  <section>
    <h2>County sources</h2>
    ${sources.length ? `<ul class="sources" id="county-source-list">${sourceRows}</ul>${moreSources > 0 ? `<template id="more-county-sources">${moreSourceRows}</template>
    <button type="button" class="text-button" id="toggle-county-sources" aria-expanded="false">Show ${moreSources} more</button>` : ''}<p class="source-manage"><a href="${escape(countyDirectoryHref)}">Manage ${escape(title.county)} County sources</a></p>` : `<p class="empty">No sources saved for ${escape(title.county)} County yet.</p>
    <a class="next-action" href="${escape(countyDirectoryHref)}">Add a source for ${escape(title.county)} County</a>`}
  </section>
  <section class="card">
    <h2>Activity</h2>
    ${activity.length ? `<ul class="activity" id="activity-list">${rows}</ul>${more > 0 ? `<template id="more-activity">${moreRows}</template>
    <button type="button" class="text-button" id="toggle-activity" aria-expanded="false">Show ${more} more</button>` : ''}` : '<p class="empty-state">No activity yet.</p>'}
  </section>
`;
  const script = `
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
  const documentForm = document.getElementById('add-document-form');
  const documentError = document.getElementById('document-error');
  documentForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    documentError.textContent = '';
    const data = Object.fromEntries(new FormData(documentForm));
    const response = await fetch('/api/titles/${escape(title.id)}/documents', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
    if (response.ok) { location.reload(); return; }
    const body = await response.json().catch(() => ({}));
    documentError.textContent = body.error ?? 'Add a document name and try again.';
  });
  document.addEventListener('submit', async (event) => {
    const received = event.target.closest('form.receive-document');
    if (!received) return;
    event.preventDefault();
    await fetch('/api/titles/${escape(title.id)}/documents/' + received.dataset.index + '/received', { method: 'POST' });
    location.reload();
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
  const activityList = document.getElementById('activity-list');
  const moreActivity = document.getElementById('more-activity');
  const toggleActivity = document.getElementById('toggle-activity');
  if (toggleActivity) {
    toggleActivity.addEventListener('click', () => {
      if (toggleActivity.getAttribute('aria-expanded') === 'true') {
        while (activityList.children.length > 5) activityList.lastElementChild.remove();
        toggleActivity.textContent = 'Show ' + moreActivity.content.children.length + ' more';
        toggleActivity.setAttribute('aria-expanded', 'false');
        return;
      }
      activityList.append(moreActivity.content.cloneNode(true));
      toggleActivity.textContent = 'Show fewer';
      toggleActivity.setAttribute('aria-expanded', 'true');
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
    description: `${title.fileNumber ?? ''} · Review the order, documents and production activity.`,
    active: 'worklist',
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
  <div class="home-layout">
    <section class="card" id="new-order">
      <h2>Add a title order</h2>
      <form class="form-grid add" id="add-form">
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
      <p class="import-action"><a href="/counties">County records sources</a> · <a href="/import">Import orders from CSV</a></p>
      ${rows ? `<ul class="orders" id="orders-list">${rows}</ul>${more > 0 ? `<template id="more-orders">${moreRows}</template>
      <button type="button" class="text-button" id="toggle-orders" aria-expanded="false">Show ${more} more</button>` : ''}` : `<div class="empty-state"><p>${hasFilters ? 'No title orders match these filters.' : 'No title orders yet. Add the first order to start the worklist.'}</p>${hasFilters ? '' : '<a class="button" href="#new-order">Add a title order</a>'}</div>`}
    </section>
  </div>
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
    title: 'Title workspace',
    heading: 'Title workspace',
    description: 'Track every title order from intake to completion.',
    active: 'worklist',
    content,
    script,
  });
};

const importPage = () => appShell({
  title: 'Import title orders',
  heading: 'Import title orders',
  description: 'Add every order in one CSV, or fix the row named in the error.',
  active: 'import',
  content: `
  <section class="card">
    <h2>CSV template</h2>
    <p>Use this header and one order per row.</p>
    <pre id="csv-template">${CSV_TEMPLATE}</pre>
    <p>Property and county are required. Transaction type is purchase or refinance. Amounts are numbers of 0 or more. Closing date uses YYYY-MM-DD. Leave optional fields blank.</p>
  </section>
  <section class="card">
    <form id="import-form" class="form-grid">
      <label class="wide" for="csv">CSV orders</label>
      <textarea class="wide" id="csv" name="csv" rows="10" required>${CSV_TEMPLATE}</textarea>
      <button type="submit">Import orders</button>
      <p class="error" id="error" role="status" aria-live="polite"></p>
    </form>
  </section>
  <a class="back" href="/">← All title orders</a>
`,
  script: `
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
`,
});

const notFoundPage = () => appShell({
  title: 'Page not found',
  heading: 'Page not found',
  description: 'That page does not exist. Return to the worklist to choose an order.',
  active: 'worklist',
  content: '<section class="empty-state"><p>No title order or page matches this address.</p><a class="button" href="/">Back to title orders</a></section>',
});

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
  <div class="back-links">${order ? `<a href="/titles/${escape(order.id)}">← Back to order</a>` : ''}<a href="/">All title orders</a></div>
  <section class="card">
    <h2>Add or update a source</h2>
    <form id="source-form" class="form-grid">
      <label>County<input name="county" required></label>
      <label>Source name<input name="name" required></label>
      <label class="wide">URL<input name="url" type="url" required></label>
      <label class="wide">Coverage note<input name="coverageNote"></label>
      <label class="wide">Retrieval guidance<input name="retrievalGuidance"></label>
      <button type="submit" class="wide">Save source</button>
      <p class="error" id="error" role="status" aria-live="polite"></p>
    </form>
  </section>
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
    <button type="button" class="text-button" id="toggle-directory-sources" aria-expanded="false">Show ${more} more</button>` : ''}` : `<p class="empty">${county ? 'No sources saved for this county yet.' : 'No county sources yet. Add the first source above.'}</p>`}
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
    description: 'Find and maintain the county records sources your team uses.',
    active: '',
    content,
    script,
  });
};

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? '/', 'http://127.0.0.1');
  const path = url.pathname;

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
  if (request.method === 'POST' && documents) {
    const body = await readJson(request);
    const added = store.addDocument(documents[1], body?.name);
    if (!added) return sendJson(response, 404, { error: 'No title order with that id.' });
    if (added.error) return sendJson(response, 400, { error: added.error });
    return sendJson(response, 201, { title: added.title });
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
