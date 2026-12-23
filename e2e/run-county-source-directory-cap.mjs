const root = new URL(process.env.TARGET_URL);
const unique = `Cap${Date.now()}-${Math.random().toString(16).slice(2)}`;

const post = async (path, body) => {
  const response = await fetch(new URL(path, root), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response.json();
};

const order = await post('/api/titles', { property: '3 Proof Court', county: unique });
for (let index = 1; index <= 6; index += 1) {
  await post('/api/county-sources', {
    county: unique,
    name: `Source ${index}`,
    url: `https://source${index}.example.com/${unique}`,
  });
}

const detail = await (await fetch(new URL(`/titles/${order.title.id}`, root))).text();
const directory = await (await fetch(new URL(`/counties?county=${encodeURIComponent(unique)}`, root))).text();

const collapsed = (html, listId, templateId, toggleId) => {
  const list = new RegExp(`<ul class="sources" id="${listId}">([\\s\\S]*?)<\\/ul>`).exec(html);
  const hidden = new RegExp(`<template id="${templateId}">([\\s\\S]*?)<\\/template>`).exec(html);
  const rows = (part) => (part?.match(/<li class="(?:source|directory-source)">/g) || []).length;
  return Boolean(list && hidden
    && rows(list[1]) === 5
    && rows(hidden[1]) === 1
    && hidden[1].includes('Source 6')
    && html.includes('Show 1 more')
    && html.includes(`id="${toggleId}"`)
    && html.includes(`id="${toggleId}" aria-expanded="false"`));
};

if (!collapsed(detail, 'county-source-list', 'more-county-sources', 'toggle-county-sources')
  || !collapsed(directory, 'directory-source-list', 'more-directory-sources', 'toggle-directory-sources')) {
  process.exit(1);
}
if (!detail.includes(`href="/counties?county=${encodeURIComponent(unique)}&amp;order=${order.title.id}"`)) process.exit(1);

await post('/api/county-sources', {
  county: unique,
  name: 'Just Saved',
  url: `https://just-saved.example.com/${unique}`,
});
const savedPage = await (await fetch(new URL(`/counties?county=${encodeURIComponent(unique)}&saved=${encodeURIComponent('Just Saved')}&order=${order.title.id}`, root))).text();
const savedList = /<ul class="sources" id="directory-source-list">([\s\S]*?)<\/ul>/.exec(savedPage);
const savedHidden = /<template id="more-directory-sources">([\s\S]*?)<\/template>/.exec(savedPage);
if (!savedPage.includes(`Saved Just Saved for ${unique} County.`)
  || !savedList?.[1].includes('Just Saved')
  || savedHidden?.[1].includes('Just Saved')
  || !savedPage.includes('form class="filter"')
  || !savedPage.includes(`<a href="/titles/${order.title.id}">← Back to order</a>`)
  || !savedPage.includes(`<input type="hidden" name="order" value="${order.title.id}">`)
  || !savedPage.includes("if (orderId) next.set('order', orderId);")
  || !savedPage.includes("location.href = '/counties?' + next.toString();")) {
  process.exit(1);
}
