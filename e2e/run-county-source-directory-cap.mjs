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
