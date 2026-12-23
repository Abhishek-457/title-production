const root = new URL(process.env.TARGET_URL);
const unique = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const county = `Proof${unique}`;

const post = async (path, body) => {
  const response = await fetch(new URL(path, root), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(`${response.status} ${JSON.stringify(data)}`);
  return data;
};

const order = await post('/api/titles', { property: '1 Proof Plaza', county });
await post('/api/county-sources', {
  county,
  name: 'County Clerk',
  url: `https://records.example.com/${unique}`,
  coverageNote: 'All deeds',
  retrievalGuidance: 'Search by name',
});
await post('/api/county-sources', {
  county: county.toUpperCase(),
  name: 'County Clerk',
  url: `https://updated.example.com/${unique}`,
  coverageNote: 'Deeds since 1840',
  retrievalGuidance: 'Search grantor first',
});
await post('/api/county-sources', {
  county: `Other${unique}`,
  name: 'Other Clerk',
  url: `https://other.example.com/${unique}`,
});

const directory = await (await fetch(new URL(`/counties?county=${encodeURIComponent(county.toLowerCase())}`, root))).text();
const orderDirectory = await (await fetch(new URL(`/counties?county=${encodeURIComponent(county)}&order=${encodeURIComponent(order.title.id)}`, root))).text();
const detail = await (await fetch(new URL(`/titles/${order.title.id}`, root))).text();
const link = `<a href="https://updated.example.com/${unique}" target="_blank" rel="noopener noreferrer">County Clerk</a>`;
const checks = [
  directory.includes('Deeds since 1840'),
  directory.includes('Search grantor first'),
  !directory.includes('Other Clerk'),
  directory.includes('<form class="filter" method="get" action="/counties">'),
  directory.split(link).length === 2,
  detail.includes(link),
  detail.includes('Deeds since 1840'),
  detail.includes(`href="/counties?county=${encodeURIComponent(county)}&amp;order=${order.title.id}"`),
  orderDirectory.includes(`<a href="/titles/${order.title.id}">← Back to order</a>`),
  orderDirectory.includes(`<input type="hidden" name="order" value="${order.title.id}">`),
];
if (!checks.every(Boolean)) process.exit(1);
