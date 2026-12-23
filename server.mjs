import { createServer } from 'node:http';

const port = Number(process.env.MAINWORKS_E2E_SERVE_PORT || process.env.PORT || 43911);
const titles = [];
let nextId = 1;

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

const orderRow = (title) => `<li class="order">
  <div><strong>${escape(title.property)}</strong><span class="county">${escape(title.county)} County</span></div>
  ${title.status === 'open'
    ? `<form class="complete" data-id="${escape(title.id)}"><button type="submit">Mark complete</button></form>`
    : '<span class="done">Complete</span>'}
</li>`;

const homePage = () => {
  const open = titles.filter((title) => title.status === 'open').length;
  const complete = titles.length - open;
  const rows = titles.map(orderRow).join('\n');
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
  main { max-width: 720px; margin: 0 auto; padding: 24px 16px 48px; }
  h1 { font-size: 1.6rem; margin: 0 0 4px; }
  .lede { margin: 0 0 20px; color: #4a5160; }
  .counts { display: flex; gap: 24px; margin: 0 0 24px; font-variant-numeric: tabular-nums; }
  .counts strong { display: block; font-size: 1.4rem; }
  .counts span { color: #4a5160; font-size: .85rem; }
  section { background: #fff; border: 1px solid #dde1e7; border-radius: 10px; padding: 16px; margin-bottom: 16px; }
  h2 { font-size: 1rem; margin: 0 0 12px; }
  form.add { display: grid; gap: 10px; grid-template-columns: 1fr; }
  label { display: grid; gap: 4px; font-size: .85rem; color: #4a5160; }
  input { font: inherit; padding: 8px 10px; border: 1px solid #c6ccd6; border-radius: 6px; width: 100%; }
  button { font: inherit; padding: 8px 12px; border: 0; border-radius: 6px; background: #1f5eff; color: #fff; cursor: pointer; }
  ul.orders { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
  li.order { display: flex; flex-wrap: wrap; gap: 8px; justify-content: space-between; align-items: center; border: 1px solid #e6e9ef; border-radius: 8px; padding: 10px 12px; }
  li.order strong { display: block; overflow-wrap: anywhere; }
  .county { color: #4a5160; font-size: .85rem; }
  .done { color: #17733a; font-size: .85rem; }
  .empty { margin: 0; color: #4a5160; }
  .error { min-height: 1.2em; margin: 8px 0 0; color: #b42318; }
  @media (min-width: 600px) { form.add { grid-template-columns: 2fr 1fr auto; align-items: end; } }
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
      <label>Property address<input name="property" placeholder="120 Main St" required></label>
      <label>County<input name="county" placeholder="Travis" required></label>
      <button type="submit">Add order</button>
    </form>
    <p class="error" id="error" role="status"></p>
  </section>
  <section>
    <h2>Title orders</h2>
    ${rows ? `<ul class="orders">${rows}</ul>` : '<p class="empty">No title orders yet.</p>'}
  </section>
</main>
<script>
  const form = document.getElementById('add-form');
  const error = document.getElementById('error');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    error.textContent = '';
    const data = Object.fromEntries(new FormData(form));
    const response = await fetch('/api/titles', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
    if (response.ok) { location.reload(); return; }
    const body = await response.json().catch(() => ({}));
    error.textContent = body.error ?? 'Check the property and county, then add the order again.';
  });
  for (const complete of document.querySelectorAll('form.complete')) {
    complete.addEventListener('submit', async (event) => {
      event.preventDefault();
      await fetch('/api/titles/' + encodeURIComponent(complete.dataset.id) + '/complete', { method: 'POST' });
      location.reload();
    });
  }
</script>
</body>
</html>`;
};

const server = createServer(async (request, response) => {
  const path = new URL(request.url ?? '/', 'http://127.0.0.1').pathname;

  if (request.method === 'GET' && path === '/') {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end(homePage());
    return;
  }
  if (request.method === 'GET' && path === '/healthz') return sendJson(response, 200, { ok: true });
  if (request.method === 'GET' && path === '/api/titles') {
    return sendJson(response, 200, { titles, open: titles.filter((title) => title.status === 'open').length });
  }
  if (request.method === 'POST' && path === '/api/titles') {
    const body = await readJson(request);
    if (body === null) return sendJson(response, 400, { error: 'Send a JSON body with a property and county.' });
    const property = typeof body.property === 'string' ? body.property.trim() : '';
    const county = typeof body.county === 'string' ? body.county.trim() : '';
    if (!property || !county) return sendJson(response, 400, { error: 'Add a property and county.' });
    const title = { id: `T-${nextId++}`, property, county, status: 'open' };
    titles.push(title);
    return sendJson(response, 201, { title });
  }
  const single = /^\/api\/titles\/([^/]+)$/.exec(path);
  if (request.method === 'GET' && single) {
    const title = titles.find((entry) => entry.id === decodeURIComponent(single[1]));
    return title ? sendJson(response, 200, { title }) : sendJson(response, 404, { error: 'No title order with that id.' });
  }
  const complete = /^\/api\/titles\/([^/]+)\/complete$/.exec(path);
  if (request.method === 'POST' && complete) {
    const title = titles.find((entry) => entry.id === decodeURIComponent(complete[1]));
    if (!title) return sendJson(response, 404, { error: 'No title order with that id.' });
    title.status = 'complete';
    return sendJson(response, 200, { title });
  }
  if (path.startsWith('/api/')) return sendJson(response, 404, { error: 'Not found.' });
  response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
  response.end('Not found\n');
});

server.listen(port, '127.0.0.1', () => {
  console.log(`title-production serving on http://127.0.0.1:${port}/`);
});
