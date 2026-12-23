# Title Production — product brief

An AI-native title production system for title teams, in the category of Qualia, SoftPro and ResWare. The full PRD is in `docs/PRD.md`; this brief is the short steering summary for the Lead and agents.

## Problem

Title production — turning a purchase or refinance into a clean title commitment, curative plan and policy — is manual, document-heavy and slow. Teams re-key the same order across systems, chase county records and missing documents, assemble commitments by hand, and find defects late.

## Users

- Title examiners: search, examine, draft commitments and clear requirements.
- Production coordinators: intake, documents, assignments, deadlines, communication.
- Team leads / operations: pipeline, turnaround, quality, workload.
- Later: realtors, lenders and closing agents through a status portal.

## Product promise

One fast, beautiful workspace for the whole order — intake, search & exam, curative, commitment & policy, closing and post-closing — where AI extracts, summarises and drafts with citations, and a human examiner approves every material line.

## Success signals

- Median intake-to-commitment-ready time: same day for clean residential orders.
- Share of AI-drafted commitment lines accepted without edit.
- Orders per examiner per day; days to clear curative requirements.
- Zero defects reaching issuance uncaught; every AI action audited.
- Fast, high-coverage delivery through the Mainworks factory.

## Current bets and priority

1. **Beautiful workbench (now):** a shared design system and polished, responsive UI for worklist, order detail, intake, import and order tabs; every state designed and visually proven.
2. **Documents & AI intake:** document checklist/upload, AI extraction with source citations and human review.
3. **Search, exam & curative:** county source directory, search packages, examiner worksheet, requirements/exceptions, curative queue and AI exam summary.
4. **Commitment & policy:** templates, AI commitment drafting with per-line sign-off, export, fee calculator and policy record.
5. **Closing & disbursement:** closing statement, disbursements, e-signature and recording export.
6. **Portals, analytics & integrations:** partner status portal, notifications, reports, roles/audit and integrations.

Every work item must follow the UI/UX standard in `AGENTS.md`: shared tokens/components, 390 and 1280 px layouts with no horizontal scroll, designed empty/loading/error states, accessible controls, plain title-team copy, and browser screenshot proof.

## Open questions

- First state/county and underwriter template set?
- Approved AI provider and data handling for real customer documents?
- Which incumbent system must we coexist with (export/import)?
