export const sharedStyles = `
:root {
  color-scheme: light;
  --color-surface: #f4f7fb;
  --color-raised: #ffffff;
  --color-border: #d5dde8;
  --color-text: #172033;
  --color-muted: #526075;
  --color-accent: #175cd3;
  --color-accent-hover: #124ea8;
  --color-accent-soft: #eaf1ff;
  --color-success: #067647;
  --color-success-soft: #e9f7ef;
  --color-warning: #92400e;
  --color-warning-soft: #fff4df;
  --color-danger: #b42318;
  --color-danger-soft: #feeceb;
  --color-focus: #175cd3;
  --color-backdrop: rgb(23 32 51 / 45%);
  --font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  --font-family-mono: ui-monospace, SFMono-Regular, Consolas, "Liberation Mono", monospace;
  --font-size-sm: 0.875rem;
  --font-size-body: 1rem;
  --font-size-lg: 1.25rem;
  --font-size-xl: 1.75rem;
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-6: 24px;
  --space-8: 32px;
  --sticky-header-offset: 96px;
  --radius-sm: 8px;
  --radius-md: 12px;
  --radius-lg: 16px;
  --shadow-sm: 0 1px 3px rgb(23 32 51 / 8%);
  --shadow-md: 0 8px 24px rgb(23 32 51 / 10%);
}

*, *::before, *::after { box-sizing: border-box; }
html { background: var(--color-surface); scroll-behavior: smooth; }
body {
  margin: 0;
  min-width: 0;
  background: var(--color-surface);
  color: var(--color-text);
  font-family: var(--font-family);
  font-size: var(--font-size-body);
  line-height: 1.5;
}
[hidden] { display: none !important; }
a { color: var(--color-accent); text-underline-offset: var(--space-1); }
a:hover { color: var(--color-accent-hover); }
:focus-visible {
  outline: 3px solid var(--color-focus);
  outline-offset: 3px;
}
h1, h2, h3, p { overflow-wrap: anywhere; }
h1 { margin: 0; font-size: var(--font-size-xl); line-height: 1.25; letter-spacing: -0.02em; }
h2 { margin: 0 0 var(--space-4); font-size: var(--font-size-lg); line-height: 1.35; }
h3 { font-size: var(--font-size-body); }

.skip-link {
  position: fixed;
  top: var(--space-2);
  left: var(--space-2);
  z-index: 30;
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-sm);
  background: var(--color-text);
  color: var(--color-raised);
  transform: translateY(-200%);
}
.skip-link:focus { transform: translateY(0); }

.app-header {
  position: sticky;
  top: 0;
  z-index: 20;
  border-bottom: 1px solid var(--color-border);
  background: var(--color-raised);
  box-shadow: var(--shadow-sm);
}
.app-header-inner {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  max-width: 1280px;
  min-height: 64px;
  margin: 0 auto;
  padding: var(--space-2) var(--space-6);
}
.brand {
  display: inline-flex;
  align-items: center;
  gap: var(--space-3);
  min-height: 40px;
  color: var(--color-text);
  font-weight: 750;
  text-decoration: none;
  white-space: nowrap;
}
.brand:hover { color: var(--color-text); }
.brand-mark {
  display: inline-grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: var(--radius-sm);
  background: var(--color-accent);
  color: var(--color-raised);
  font-size: var(--font-size-lg);
  box-shadow: var(--shadow-sm);
}
.app-nav { display: flex; flex-wrap: wrap; gap: var(--space-1); margin-left: auto; }
.nav-link {
  display: inline-flex;
  align-items: center;
  min-height: 40px;
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-sm);
  color: var(--color-muted);
  font-size: var(--font-size-sm);
  font-weight: 650;
  text-decoration: none;
}
.nav-link:hover { background: var(--color-surface); color: var(--color-text); }
.nav-link[aria-current="page"] { background: var(--color-accent-soft); color: var(--color-accent); }

.app-main {
  width: 100%;
  max-width: 1280px;
  min-width: 0;
  margin: 0 auto;
  padding: var(--space-8) var(--space-6) calc(var(--space-6) * 2);
}
.page-heading { margin-bottom: var(--space-6); }
.lede { margin: var(--space-2) 0 0; color: var(--color-muted); }
#main-content, #new-order { scroll-margin-top: var(--sticky-header-offset); }

.home-layout { display: grid; align-items: start; gap: var(--space-6); }
.home-layout > .card { margin-bottom: 0; }
.home-layout > #title-orders { order: -1; }
.card, #documents, .app-main > section {
  min-width: 0;
  margin-bottom: var(--space-6);
  padding: var(--space-6);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-raised);
  box-shadow: var(--shadow-sm);
}
.counts {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 160px));
  gap: var(--space-4);
  margin: 0 0 var(--space-6);
  font-variant-numeric: tabular-nums;
}
.counts > div {
  padding: var(--space-4);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-raised);
}
.counts strong { display: block; font-size: var(--font-size-xl); line-height: 1.25; }
.counts span { color: var(--color-muted); font-size: var(--font-size-sm); text-transform: capitalize; }
.current { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-4); margin-bottom: var(--space-4); }
.current h2 { margin: 0; }
.file-number { color: var(--color-muted); font-size: var(--font-size-sm); font-variant-numeric: tabular-nums; }

.form-grid { display: grid; gap: var(--space-4); }
label { display: grid; gap: var(--space-2); min-width: 0; color: var(--color-text); font-size: var(--font-size-sm); font-weight: 650; }
input, select, textarea {
  width: 100%;
  min-width: 0;
  min-height: 40px;
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-raised);
  color: var(--color-text);
  font: inherit;
  font-size: var(--font-size-body);
  font-weight: 400;
}
textarea { min-height: 200px; resize: vertical; line-height: 1.5; }
input::placeholder, textarea::placeholder { color: var(--color-muted); opacity: 1; }
input:hover, select:hover, textarea:hover { border-color: var(--color-muted); }
input:focus, select:focus, textarea:focus { border-color: var(--color-accent); }
button, .button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 40px;
  padding: var(--space-2) var(--space-4);
  border: 1px solid var(--color-accent);
  border-radius: var(--radius-sm);
  background: var(--color-accent);
  color: var(--color-raised);
  font: inherit;
  font-size: var(--font-size-sm);
  font-weight: 700;
  line-height: 1.25;
  text-decoration: none;
  cursor: pointer;
}
button:hover, .button:hover { border-color: var(--color-accent-hover); background: var(--color-accent-hover); color: var(--color-raised); }
button:disabled, .button.disabled { cursor: wait; opacity: 0.7; }
button.secondary, .button.secondary { border-color: var(--color-border); background: var(--color-raised); color: var(--color-accent); }
button.secondary:hover, .button.secondary:hover { border-color: var(--color-accent); background: var(--color-accent-soft); }
button.text-button, .button.text-button { border-color: transparent; background: transparent; color: var(--color-accent); }
button.text-button:hover, .button.text-button:hover { background: var(--color-accent-soft); }
.form-grid > button { align-self: end; justify-self: start; }
.error { grid-column: 1 / -1; margin: 0; color: var(--color-danger); font-size: var(--font-size-sm); }
.error:empty { display: none; }
.duplicates {
  grid-column: 1 / -1;
  padding: var(--space-4);
  border: 1px solid var(--color-warning);
  border-radius: var(--radius-sm);
  background: var(--color-warning-soft);
  overflow-wrap: anywhere;
}
.duplicates p { margin: 0 0 var(--space-2); font-weight: 700; }
.duplicates ul { margin: 0 0 var(--space-4); padding-left: var(--space-6); }

.filter-panel { margin-bottom: var(--space-4); }
.filter-panel summary { display: flex; align-items: center; min-height: 40px; color: var(--color-accent); font-size: var(--font-size-sm); font-weight: 700; cursor: pointer; }
.filter-panel[open] summary { margin-bottom: var(--space-4); }
.filter-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-3); }
.import-action { margin: 0 0 var(--space-4); }

.orders, .activity, .documents, .sources { display: grid; margin: 0; padding: 0; list-style: none; }
.order {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3) var(--space-4);
  padding: var(--space-4) 0;
  border-top: 1px solid var(--color-border);
}
.order:first-child, .activity-entry:first-child, .document-entry:first-child { border-top: 0; padding-top: 0; }
.order:first-child { padding-top: var(--space-2); }
.order:last-child, .activity-entry:last-child, .document-entry:last-child { padding-bottom: 0; }
.order-main { display: grid; flex: 1 1 260px; gap: var(--space-1); min-width: 0; }
.order-main strong, .meta, .note, .document-entry { overflow-wrap: anywhere; }
.order-side { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); }
.meta { color: var(--color-muted); font-size: var(--font-size-sm); }

.badge {
  display: inline-flex;
  align-items: center;
  min-height: 28px;
  padding: var(--space-1) var(--space-3);
  border-radius: var(--radius-sm);
  font-size: var(--font-size-sm);
  font-weight: 700;
  white-space: nowrap;
}
.status-open { background: var(--color-surface); color: var(--color-muted); }
.status-search { background: var(--color-accent-soft); color: var(--color-accent); }
.status-exam { background: var(--color-warning-soft); color: var(--color-warning); }
.status-curative { background: var(--color-danger-soft); color: var(--color-danger); }
.status-clear, .status-complete { background: var(--color-success-soft); color: var(--color-success); }
.badge.model { background: var(--color-accent-soft); color: var(--color-accent); white-space: normal; overflow-wrap: anywhere; }
.badge.accepted { background: var(--color-success-soft); color: var(--color-success); }
.badge.rejected { background: var(--color-danger-soft); color: var(--color-danger); }

.activity-entry, .document-entry { padding: var(--space-4) 0; border-top: 1px solid var(--color-border); }
.activity-meta { display: flex; flex-wrap: wrap; justify-content: space-between; gap: var(--space-1) var(--space-3); }
.note { margin: var(--space-1) 0 0; }
time, .document-entry time { color: var(--color-muted); font-size: var(--font-size-sm); overflow-wrap: anywhere; }
.document-entry time { display: block; margin-top: var(--space-1); }
.receive-document { margin-top: var(--space-2); }
.document-extract { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-3); margin-top: var(--space-2); }
.document-extract form { display: block; }
.extraction-panel {
  display: grid;
  gap: var(--space-2);
  margin-top: var(--space-3);
  padding: var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-surface);
}
.extraction-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-2); }
.extraction-head h3 { margin: 0; }
.extraction-fields { display: grid; gap: var(--space-3); margin: 0; padding: 0; list-style: none; }
.extraction-field {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2) var(--space-3);
  padding: var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-raised);
}
.field-main { display: grid; flex: 1 1 220px; gap: var(--space-1); min-width: 0; }
.field-label { color: var(--color-muted); font-size: var(--font-size-sm); }
.field-value { overflow-wrap: anywhere; }
.citation {
  margin: var(--space-1) 0 0;
  padding-left: var(--space-2);
  border-left: 2px solid var(--color-border);
  color: var(--color-muted);
  font-size: var(--font-size-sm);
  overflow-wrap: anywhere;
}
.citation .page { color: var(--color-text); white-space: nowrap; }
.field-side { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); }
.confidence { color: var(--color-muted); font-size: var(--font-size-sm); font-variant-numeric: tabular-nums; }
.status-message { min-height: 1.5em; margin: var(--space-2) 0 0; color: var(--color-success); font-size: var(--font-size-sm); font-weight: 650; }
.status-message:empty { display: none; }
.status-message.error { color: var(--color-danger); }
.source, .directory-source { padding: var(--space-4) 0; border-top: 1px solid var(--color-border); }
.source:first-child, .directory-source:first-child { border-top: 0; padding-top: 0; }
.source:last-child, .directory-source:last-child { padding-bottom: 0; }
.source-main { display: grid; gap: var(--space-1); min-width: 0; }
.source-main a, .source a { overflow-wrap: anywhere; font-weight: 650; }
.source p, .source-main p, .source-main span { margin: 0; color: var(--color-muted); font-size: var(--font-size-sm); overflow-wrap: anywhere; }
.source-main .guidance, .source .guidance { color: var(--color-text); }
.source-manage { margin: var(--space-4) 0 var(--space-2); }
.next-action { display: inline-flex; align-items: center; justify-content: center; min-height: 40px; padding: var(--space-2) var(--space-4); border: 1px solid var(--color-accent); border-radius: var(--radius-sm); background: var(--color-accent); color: var(--color-raised); font-size: var(--font-size-sm); font-weight: 700; text-decoration: none; }
.next-action:hover { border-color: var(--color-accent-hover); background: var(--color-accent-hover); color: var(--color-raised); }
.back-links { display: flex; flex-wrap: wrap; gap: var(--space-2) var(--space-4); margin-bottom: var(--space-4); }
.back-links a { display: inline-flex; align-items: center; min-height: 40px; }
form.filter { display: flex; flex-wrap: wrap; align-items: end; gap: var(--space-2); margin-bottom: var(--space-4); }
form.filter label { flex: 1 1 180px; }
form.filter button { width: auto; }
.clear-filter { display: inline-flex; align-items: center; min-height: 40px; }
.confirmation { margin: 0 0 var(--space-4); color: var(--color-success); font-weight: 700; }
.empty { margin: 0; padding: var(--space-6); border: 1px dashed var(--color-border); border-radius: var(--radius-sm); background: var(--color-surface); color: var(--color-muted); text-align: center; }

dl { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(180px, 100%), 1fr)); gap: var(--space-4); margin: 0; }
dl div { min-width: 0; }
dt { margin-bottom: var(--space-1); color: var(--color-muted); font-size: var(--font-size-sm); }
dd { margin: 0; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }

.empty-state {
  margin: 0;
  padding: var(--space-6);
  border: 1px dashed var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-surface);
  color: var(--color-muted);
  text-align: center;
}
.empty-state p { margin: 0 0 var(--space-4); }
.empty-state p:last-child { margin-bottom: 0; }

pre {
  max-width: 100%;
  margin: var(--space-4) 0;
  padding: var(--space-4);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-surface);
  font-family: var(--font-family-mono);
  font-size: var(--font-size-sm);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.table-wrapper { max-width: 100%; overflow-x: auto; border: 1px solid var(--color-border); border-radius: var(--radius-md); }
table { width: 100%; border-collapse: collapse; background: var(--color-raised); font-size: var(--font-size-sm); }
th, td { padding: var(--space-3) var(--space-4); border-bottom: 1px solid var(--color-border); text-align: left; }
th { position: sticky; top: 0; background: var(--color-surface); color: var(--color-muted); font-weight: 700; }
tbody tr:hover { background: var(--color-accent-soft); }
tbody tr:last-child td { border-bottom: 0; }
.number { text-align: right; font-variant-numeric: tabular-nums; }

@media (min-width: 640px) {
  .form-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: end; }
  .form-grid .wide { grid-column: 1 / -1; }
}

@media (min-width: 960px) {
  .home-layout { grid-template-columns: minmax(0, 3fr) minmax(320px, 2fr); }
}

@media (max-width: 639px) {
  :root { --sticky-header-offset: 128px; }
  .app-header-inner { align-items: stretch; flex-direction: column; gap: var(--space-1); padding: var(--space-2) var(--space-4); }
  .brand { align-self: flex-start; }
  .app-nav { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); width: 100%; margin-left: 0; }
  .nav-link { justify-content: center; padding: var(--space-2); }
  .app-main { padding: var(--space-6) var(--space-4) calc(var(--space-6) * 2); }
  .card, #documents { padding: var(--space-4); border-radius: var(--radius-md); }
  .form-grid > button { width: 100%; }
  .filter-actions, .filter-actions .button { width: 100%; }
  .order-side { width: 100%; justify-content: space-between; }
}

@media (prefers-reduced-motion: reduce) {
  html { scroll-behavior: auto; }
}

#documents .form-grid { margin-bottom: var(--space-4); }

dialog {
  max-width: min(560px, calc(100vw - 32px));
  padding: var(--space-6);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-raised);
  color: var(--color-text);
  box-shadow: var(--shadow-md);
}
dialog::backdrop { background: var(--color-backdrop); }
`;

