import { sharedStyles } from './styles.mjs';

export const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]
));

const navigation = [
  ['worklist', '/', 'Worklist'],
  ['new-order', '/#new-order', 'New order'],
  ['import', '/import', 'Import'],
];

export const appShell = ({ title, heading, headingId = '', description, active, content, script = '' }) => {
  const links = navigation
    .map(([key, href, label]) => `<a class="nav-link" href="${href}"${active === key ? ' aria-current="page"' : ''}>${label}</a>`)
    .join('\n      ');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} · Title Production</title>
<style>${sharedStyles}</style>
</head>
<body>
<a class="skip-link" href="#main-content">Skip to content</a>
<header class="app-header">
  <div class="app-header-inner">
    <a class="brand" href="/"><span class="brand-mark" aria-hidden="true">T</span><span>Title Production</span></a>
    <nav class="app-nav" aria-label="Primary navigation">
      ${links}
    </nav>
  </div>
</header>
<main class="app-main" id="main-content">
  <div class="page-heading">
    <h1${headingId ? ` id="${escapeHtml(headingId)}"` : ''}>${escapeHtml(heading)}</h1>
    <p class="lede">${escapeHtml(description)}</p>
  </div>
${content}
</main>
${script ? `<script>\n${script}\n</script>` : ''}
</body>
</html>`;
};
