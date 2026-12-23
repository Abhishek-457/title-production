
## Product UI and UX standard

Every user-facing change must look and feel like one polished product, not a functional demo.

- **One design system.** Define shared CSS custom properties in `public/styles.css` (or `src/styles.mjs`): colors (surface, raised, border, text, muted, accent, success, warning, danger), typography scale, spacing scale (4/8/12/16/24/32), radii (8/12/16px) and shadows. Pages use these tokens only; no inline colors or one-off fonts.
- **App shell.** Every page shares a top bar (brand, primary navigation: Worklist, New order, Import, and later Search/Exam/Commitments/Closing), a page heading with one plain sentence of context, and consistent content width (max 1280px, 16px side gutters on phones).
- **Components, not browser defaults.** Style every input, select, textarea, button, table, badge, card, dialog and empty state. Buttons: primary filled accent, secondary outlined, ghost/text. Inputs: visible labels above, 40px min height, clear focus ring, inline validation messages. Tables: sticky header, zebra-free clean rows, hover state, right-aligned numbers, readable 14px body. Statuses use colored badges (Open, Search, Exam, Curative, Clear, Complete).
- **Layout and responsiveness.** Works at 390px and 1280px with no horizontal scroll. Forms use a responsive two-column grid that collapses to one column on phones. Touch targets at least 40px.
- **Every state is designed.** Loading (skeletons or a short status line), empty (one sentence + primary next action), error (plain language, says what to do), and success (clear confirmation). Never show raw JSON, raw ids, stack traces or unlabelled controls.
- **Accessibility.** Semantic landmarks (`header`, `nav`, `main`), one `h1` per page, labelled controls, keyboard focus visible, `aria-live` for async status, sufficient contrast (4.5:1 body text).
- **Visual proof.** Any UI change adds or updates an e2e browser case that captures the page at 390 and 1280px; the reviewer checks the screenshots and rejects unstyled or broken layouts.
- **Copy.** Plain, concise, title-team language: file number, property, county, order, search, exam, commitment, requirement, exception, curative, closing, policy. No developer jargon.

<!-- mainworks -->
## Mainworks coordination

This repository uses Mainworks for ownership and delivery gates; ignored
`.mainworks/connection.json` names the control plane and the machine-specific
CLI and connection settings. Never put credentials in AGENTS.md or Git.

Before editing, claim an authorized work item and use its assigned worktree.
Never weaken requirements, and never use an operator/producer token for
implementation or proof. Act without asking, and record blockers with the CLI.
Submit with `complete GY-N EPOCH --head SHA`; make `complete` your last action.
For any procedure, run `node $MAINWORKS_CLI guide TOPIC`
(worker: claim, sync, complete, park, blocked; reviewer: review; producer: proof; `guide` alone lists the rest).
<!-- /mainworks -->
