import { createServer } from 'node:http';
import { CSV_TEMPLATE, importTitleOrders } from './src/title-import.mjs';
import { openCountySourceStore } from './src/county-sources.mjs';
import { openTitleStore, titleStatuses } from './src/titles.mjs';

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

const escape = (value) => String(value).replace(/[&<>"']/g, (character) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]
));

const transactionLabel = (type) => (type ? `${type.charAt(0).toUpperCase()}${type.slice(1)}` : '');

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
    ? `<div class="order-side"><span class="status open">Open</span><form class="complete" data-id="${escape(title.id)}"><button type="submit">Mark complete</button></form></div>`
    : `<div class="order-side"><span class="status ${title.status === 'complete' ? 'done' : 'open'}">${escape(transactionLabel(title.status))}</span></div>`}
</li>`;
};

const detailRow = (label, value) => `<div><dt>${escape(label)}</dt><dd>${escape(value ?? '—')}</dd></div>`;
const activityRow = (entry) => `<li class="activity-entry"><div class="activity-meta"><strong>${escape(transactionLabel(entry.status))}</strong><time datetime="${escape(entry.at)}">${escape(entry.at)}</time></div>${entry.note ? `<p class="note">${escape(entry.note)}</p>` : ''}</li>`;
const documentRow = (document, index) => `<li class="document-entry"><div class="activity-meta"><strong>${escape(document.name)}</strong><span>${document.status === 'received' ? 'Received' : 'Missing'}</span></div>${document.receivedAt ? `<time datetime="${escape(document.receivedAt)}">${escape(document.receivedAt)}</time>` : `<form class="receive-document" data-index="${index}"><button type="submit">Mark received</button></form>`}</li>`;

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
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title.fileNumber ?? title.property)} · Title Production</title>
<style>
  :root { color-scheme: light; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #f6f7f9; color: #16181d; }
  main { max-width: 760px; margin: 0 auto; padding: 24px 16px 48px; }
  a { color: #1f5eff; }
  .back { display: inline-block; margin-bottom: 20px; }
  h1 { font-size: 1.6rem; margin: 0 0 4px; overflow-wrap: anywhere; }
  .file-number { margin: 0 0 20px; color: #4a5160; }
  section { background: #fff; border: 1px solid #dde1e7; border-radius: 10px; padding: 16px; margin-bottom: 16px; }
  h2 { font-size: 1rem; margin: 0 0 12px; }
  .current { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 16px; }
  .status { font-weight: 600; color: #17733a; }
  form { display: grid; gap: 10px; }
  label { display: grid; gap: 4px; font-size: .85rem; color: #4a5160; }
  input, select { font: inherit; padding: 8px 10px; border: 1px solid #c6ccd6; border-radius: 6px; width: 100%; min-width: 0; background: #fff; color: inherit; }
  button { font: inherit; padding: 8px 12px; border: 0; border-radius: 6px; background: #1f5eff; color: #fff; cursor: pointer; justify-self: start; }
  button.text-button { background: none; color: #1f5eff; padding: 8px 0; }
  dl { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 16px; margin: 0; }
  dl div { min-width: 0; }
  dt { color: #4a5160; font-size: .85rem; margin-bottom: 4px; }
  dd { margin: 0; overflow-wrap: anywhere; }
  ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 12px; }
  li { border-top: 1px solid #e6e9ef; padding-top: 12px; }
  li:first-child { border-top: 0; padding-top: 0; }
  .document-entry { overflow-wrap: anywhere; }
  .document-entry time { display: block; margin-top: 4px; color: #4a5160; font-size: .85rem; }
  .receive-document { margin-top: 8px; }
  .activity-meta { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 12px; }
  time { color: #4a5160; font-size: .85rem; overflow-wrap: anywhere; }
  .note { margin: 4px 0 0; overflow-wrap: anywhere; }
  .empty { margin: 0; color: #4a5160; }
  .error { min-height: 1.2em; margin: 0; color: #b42318; }
  ul.sources { list-style: none; margin: 0; padding: 0; display: grid; gap: 12px; }
  li.source { border-top: 1px solid #e6e9ef; padding-top: 12px; min-width: 0; }
  li.source:first-child { border-top: 0; padding-top: 0; }
  li.source p { margin: 4px 0 0; color: #4a5160; overflow-wrap: anywhere; }
  li.source .guidance { color: #16181d; }
  .source-manage { margin: 12px 0 0; }
  .next-action { display: inline-block; margin-top: 8px; }
  @media (min-width: 600px) { form { grid-template-columns: 1fr 1fr auto; align-items: end; } .error { grid-column: 1 / -1; } }
</style>
</head>
<body>
<main>
  <a class="back" href="/">← All title orders</a>
  <h1>${escape(title.property)}</h1>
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
    <h2>Documents</h2>
    <form id="add-document-form">
      <label>Document name<input name="name" placeholder="Warranty deed" required></label>
      <button type="submit">Add document</button>
      <p class="error" id="document-error" role="status"></p>
    </form>
    ${documents.length ? `<ul class="documents" id="documents-list">${documentRows}</ul>${moreDocuments > 0 ? `<template id="more-documents">${moreDocumentRows}</template>
    <button type="button" class="text-button" id="toggle-documents" aria-expanded="false">Show ${moreDocuments} more</button>` : ''}` : '<p class="empty">No documents yet.</p>'}
  </section>
  <section>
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
  <section>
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
  const path = new URL(request.url ?? '/', 'http://127.0.0.1').pathname;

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
  response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
  response.end('Not found\n');
});

server.listen(port, '0.0.0.0', () => {
  console.log(`title-production serving on http://0.0.0.0:${port}/`);
});
