# Title Production — Product Requirements Document (PRD)

**Status:** Draft for build — v1.0 (2026-12-23)
**Owner:** Product (Abhishek Reddy)
**Repository:** Abhishek-457/title-production
**Product:** An AI-native title production system for title teams, in the category of Qualia, SoftPro and ResWare.

---

## 1. Executive summary

Title production — turning a real-estate purchase or refinance into a clean title commitment, curative plan and policy — is manual, document-heavy and slow. Title teams re-key the same order across systems, chase county records, assemble commitments by hand, and discover defects late.

Title Production is a single, fast, beautiful workspace where a title team runs every order end to end: intake, title search and examination, curative, commitment and policy drafting, closing and disbursement, recording, and post-closing — with AI doing the repetitive extraction, drafting, summarising and checking, while a human examiner reviews and signs off every material line.

The product must feel like a modern, AI-native SaaS tool — calm, clear, fast, and friendly to a busy examiner — not like a legacy forms-and-tabs system.

---

## 2. Goals and non-goals

### Goals
1. **One workspace for the whole title order** — from intake to issued policy, every document, status, party, deadline and communication in one place.
2. **AI where it compounds** — document extraction, search/exam summarisation, commitment drafting, curative suggestions, deadline risk prediction, and natural-language help; always reviewable and auditable.
3. **Exceptional UX** — one design system, responsive at 390 and 1280 px, keyboard-friendly, accessible, every state designed.
4. **Zero silent defects** — every AI suggestion is traceable to a source document; a human signs off; every change is audited.
5. **Fast to change** — built through the Mainworks software factory with high automated test coverage and small, frequent merges.

### Non-goals (v1)
- Replacing the title underwriter's policy-issuance systems of record; we integrate or export.
- Being a full escrow accounting / bank reconciliation system in the first release (we support closing statements and disbursement instructions first).
- Building a county-records crawler for every jurisdiction; start with integrations and manual/pasted search packages.

---

## 3. Users and jobs to be done

| Persona | Jobs to be done | Current pain |
|---|---|---|
| **Title examiner** | Search and examine title, identify requirements and exceptions, draft commitment and curative plan, clear requirements | Re-keys data, reads long deeds and mortgages, drafts repetitive Schedule A/B text, loses track of open requirements |
| **Production coordinator** | Open orders, collect missing documents, assign examiners, monitor deadlines, communicate with agents/lenders | Chasing documents by email, no single view of order health, surprises at closing |
| **Team lead / operations manager** | See backlog, turnaround, quality, examiner workload, revenue/fees | Spreadsheets and legacy reports, no real-time pipeline |
| **Closing agent / escrow officer** | Prepare closing documents, closing statement, schedule signing, track disbursement and recording | Duplicate data entry, fee mistakes, missing signatures |
| **Realtor / lender partner** | See order status, upload documents, get notifications | Phone/email status checks, no self-service portal |
| **Compliance / auditor** | Prove who did what, when, and from which source | Scattered audit trails |

---

## 4. Competitive landscape and AI capabilities

Research window: December 2026 (public product pages, press releases, ALTA/HousingWire coverage, vendor-reported claims). Confidence: vendor-confirmed unless marked claimed/estimated. Full source list in section 13.

### 4.1 Competitor snapshot

| Product | Owner | Segment | Core strengths | AI capabilities (publicly described) | UX notes |
|---|---|---|---|---|---|
| **Qualia** (Core, Connect, Automation) | Qualia | Cloud title/escrow, all sizes | Order management, title production, escrow accounting (smart balancing, 2/3-way reconciliation), rate management, task workflows, closing scheduling, Simplifile eRecording, 1099-S filing, vendor Marketplace, underwriter integrations, reporting | **Qualia Clear** (agentic AI, launched Sep 2025): inbox triage and reply drafting, document download/rename/upload, **Exam Assistant** reads search packages including handwritten notes, flags issues, recommends curative, drafts preliminary commitment; web/phone curative agents; approval-gated writes; no training on customer data. AI order opening from PDF contract; Smart Tags data population. **Qualia Shield** wire-fraud detection. | Modern cloud UI; branded client portal (Connect); SOC 2 / ISO 27001 / ALTA Best Practices; complaints: pricing scales badly with file counts, less customizable than legacy, overkill for small firms (estimated) |
| **ResWare** | Qualia (acquired Adeptive, Dec 2020) | Enterprise, multi-state, high-volume | Action-based task engine, role/county-configurable home screens, auto document generation, conditional field logic, partner portals with real-time file activity, trust/escrow accounting, 2/3-way reconciliation, underwriter integrations, on-prem option | No AI marketed | Powerful but complex; needs a dedicated administrator (third-party consensus) |
| **SoftPro** (Select, Standard, Hosted, 360) | SoftPro Corp (FNF family) | Largest installed base, small to enterprise | Order production, search ordering, document prep, CD/HUD, trust accounting (SoftPro Banking), **SoftPro 360** vendor network, ClosingsLIVE portal, SoftPro Sign, eRecording, Encompass integration | No first-party AI found; AI arrives via vendor integrations (e.g., **MaestroX** AI search in SoftPro 360, 2025) | Dated desktop UI on non-cloud versions, steep learning curve, IT overhead (estimated) |
| **Encompass Title & Closing / ICE title stack** | ICE Mortgage Technology | Lender-centric title and closing | Encompass title order management via Partner Connect, Simplifile eRecording/eSign/RON, The Closing Exchange notary panel, ICE Fee Solutions, TitlePro247 data portal | No AI on public title pages | Lender-first UX; title production is secondary |
| **AgentNet** (Production, Knowledge, Assist) | First American | Independent agents | AgentNet production platform (reimagined Oct 2024), underwriting research, education | **AgentNet Assist** genAI (Jul 2025) searches and summarises underwriting standards, bulletins, fraud/compliance resources with linked sources; **Title Intelligence** AI document analysis announced 2026 | Web agent portal tied to First American underwriter relationship |
| **TitlePoint** | Property Insight / FNF family | Abstractors and title companies | Web search platform: geographic title plants, tax/title/image/starter packages, merged parcel searches, auto-run searches, automated date-down and fall-out, exam-ready output | None (auto-run is rules automation) | Utilitarian search tool, not full production |
| **DataTree / VeriTitle / LandVision** | First American Data & Analytics | Data and search | Property data, recorded document images, search redesign (2025), VeriTitle (Apr 2025) for faster mortgage/home-equity title search | VeriTitle marketed as automated title search solution (claimed) | Data layer |
| **Stewart Now / Connect Close** | Stewart Title | Agents and attorney agents | Stewart Now desktop+mobile agent app; Connect Close (Jan 2025, CT/MA/RI expanding): order entry, search orders, doc prep, premium/tax/recording fee calculator, CD/HUD support, web-based | None in Connect Close; enhanced Virtual Underwriter (Dec 2025) | Regional, underwriter-bundled, free setup |
| **Doma** (States Title) | Title Resources Group (private, Oct 2024) | Underwriter-owned technology | Title Data, Title Alternatives, Upfront Title; Encompass, ClosingCorp, TitlePort integrations; public API; Blend partnership (Jul 2025) | ML "instant underwriting": predicts defect likelihood instead of exhaustive search, automates commitments and ClearCoTs; claimed clear-to-close in minutes on ~80% of files (claimed) | Lender-facing, not an agency TPS |
| **Endpoint** | First American-backed | Proptech, iBuyers, investors | Guided closing app, Jot mobile notary, title/settlement ops platform | AI/ML identifies inquiries, extracts transaction data, assigns tasks by timeline (claimed ~20% time savings) | Consumer-app-style UX |
| **Flueid** (Decision, Pro, Agentic Title Production) | Flueid Software | Title companies and lenders | Patented **Flueid Decision** title-risk decisioning at order start, Flueid Pro property research, **Agentic Title Production (ATP)**: AI exam typing maps Schedule A, B-I, B-II, Exhibit A, outputs a Title Condition Report in commitment format into the customer's TPS | "Five levels of title autonomy"; explicit principle "AI supports the work. It does not make the title decision"; every step auditable with source recorded; claims commitment-ready in minutes (claimed) | Decisioning-first architecture, HousingWire Tech100 2025 |
| **PropLogix** | Independent | Search/curative services | Municipal lien, HOA/estoppel, tax certs, surveys, title reports, curative, payoff letters, release tracking, notary dispatch; TPS integrations | None marketed | Service bureau + order portal |
| **CertifID** | Independent | Fraud protection | Identity/business verification, payoff ordering/verification, wire insurance, stolen-fund recovery, secure payments/EMD/eSign | AI fraud detection not explicitly documented | Embedded in Settlor; trust-focused |
| **Closinglock** | Independent | Title payments and fraud | Escrow management, wire-fraud prevention, automated payoff retrieval/verification (acquired Viking Sasquatch tool, Sep 2025) | Payoff automation; AI depth not detailed | Tech100 2025 |
| **Snapdocs** | Independent | Lender/title eClosing | eClosing, RON/eSign/IPEN, Notary Connect scheduling, eVault/eNotes, TPS/LOS integrations | **AI Quality Control** (Mar 2025): flags missing signatures/dates/notary stamps (claimed 99% accuracy); Funding/Post-Close QC; trailing document management | Lender-centric |
| **Proof (Notarize)** | Proof | RON + digital close | RON network, Proof Close workflows, notary routing, spend tracking | None concrete publicly | Consumer-grade notary session UX |
| **Docutech** | First American | Lender document generation and eClose | Loan document generation across the loan lifecycle (expanded Oct 2025), Solex integrated eClose (docs + eSign + RON via Proof) | None marketed | Lender-side |
| **ATTOM / Cotality (ex-CoreLogic)** | Independent | Data providers | Property/mortgage data APIs; Cotality property intelligence, "Araya" AI assistant, title-company transaction reports | Cotality Araya AI assistant/analytics | Data layers, not TPS |

### 4.2 AI-native entrants

- **dono.ai** — "title production operating system": AI search/exam/reports with vetted human verification (claimed 100% accuracy); builds title plants; "Ask Dono" natural-language exam/underwriting queries; extracts and indexes unstructured county document images; delivers into customer TPS (SoftPro, Qualia, Settlor integrations); live in 14 states; claimed 4-hour full search and 45% cost reduction; HousingWire Tech100 2026.
- **TalosTitle** — agentic AI workspace: drag-and-drop document ingestion, AI extraction/summarisation/organisation, discrepancy flagging, search-package assembly, draft commitment support; "examiners keep the call" human-in-the-loop.
- **Pippin Title** — AI-assisted title search services (2023).
- **Paraito** — AI title search for Canadian notaries (pre-seed).
- **Settlor** — cloud title production with embedded CertifID fraud prevention.
- **MaestroX** — AI title search vendor integrated into SoftPro 360.
- **LandVision AI** — AI land due-diligence/entitlements (distinct from First American's LandVision parcel product).

### 4.3 Feature coverage by workflow stage

| Stage | Market expectation | Whitespace / differentiation |
|---|---|---|
| Intake | Order forms, lender/realtor channels, CSV/API import, duplicate checks, AI order opening from PDF/email | One-click smart intake from any PDF/email with citation review; zero-friction UI |
| Search | Title plants, vendor ordering (360/Marketplace), county data APIs, date-down automation | AI exam directly on raw search packages and county images; transparent citations |
| Exam / curative | Human exam worksheets, requirement/exception capture, curative service bureaus | AI exam summary + requirement/exception suggestions; in-app curative queue and evidence |
| Commitment / policy | Templates, Schedule A/B-I/B-II drafting, rate/premium calculators, underwriter export | AI drafting with per-line sign-off and citations; instant fee/premium calculator |
| Closing / disbursement | Closing statements, escrow/trust accounting, disbursement, eSign/RON, wire-fraud protection | Modern closing workspace integrated with the order; disbursement and fraud warnings |
| Recording / post-closing | eRecording (Simplifile), eVault/eNotes, policy issuance, 1099-S, release tracking | Policy record and export; AI post-closing QA checks |
| Portals / communication | Branded client portals, real-time status, notifications | Shareable read-only status link + notifications; later full portal |
| Admin / analytics | Reporting, turn-time dashboards, roles, audit, pricing | Plain-language pipeline/turnaround/workload reports and exportable audit |
| AI / automation | Agentic exam and commitment drafting, inbox/document agents, QA checks, ML risk decisioning, natural-language Q&A | Source-linked AI everywhere, autonomy ladder with human approval, auditable model actions |

### 4.4 Top AI capabilities to match or beat

1. **Agentic exam → commitment drafting** from raw search packages (including handwritten notes), flagging defects, recommending curative, producing a preliminary commitment.
2. **Autonomy ladder with auditable AI** — each step's autonomy level, source recorded, human approval for material changes.
3. **Human-in-the-loop verification** — AI does the work, a title professional verifies; approval-gated writes with the same permissions as a user.
4. **Agentic curative research** — web/county-site research and even phone follow-ups.
5. **Inbox/document agent** — triage, reply drafting, download/rename/upload, field updates.
6. **AI document QA** — missing signatures/dates/notary stamps, file audit before issuance.
7. **ML risk-based title decisioning** — predict defect likelihood to route no-touch vs review files.
8. **Extraction from unstructured county images** — reduce dependence on county indexes and build searchable title plants.
9. **Natural-language underwriting/exam Q&A** grounded in underwriter knowledge with source links.
10. **Embedded fraud/payoff automation** — wire instruction verification, payoff retrieval/verification.
11. **AI order intake** from PDFs/emails straight to an opened file.
12. **Plain-language AI analytics** — turnaround, quality, workload, revenue.

### 4.5 UX patterns to adopt and legacy pain points to avoid

**Adopt:** modern cloud UI (Qualia's core review strength); branded client portals with real-time file activity; consumer-grade closing apps; role/county-configurable home screens without requiring an administrator; vendor network with one-time data entry; generous onboarding; mobile companion support; plain-language AI reporting.

**Avoid:** dated desktop UIs and steep learning curves (SoftPro non-cloud, RamQuest); heavy IT/setup overhead and per-module pricing ($2k–15k/yr plus modules, estimated); ResWare-style setups needing a dedicated admin; opaque pricing that scales badly with file counts; over-customizable configuration walls; black-box AI with no citations or approval trail.

### 4.6 Positioning for Title Production

We will compete as the **AI-native, fast, beautiful, transparent** title workspace for small and mid-size title teams: every core production workflow in one modern UI, AI doing extraction/exam/commitment/curative work with visible citations and human sign-off, and a self-serve setup that an agency can run without an administrator. We will not try to out-configure ResWare or out-integrate Qualia on day one; we will make the core order-to-policy flow dramatically simpler, faster and more trustworthy.

## 5. Product principles

1. **The order is the unit of work.** One order page with a clear header (file number, property, county, status, owner, closing date) and a left navigation of the order’s stages.
2. **Show state, numbers and the one next action.** Every screen answers: where is this order, what is blocking it, who does what next.
3. **AI proposes, humans approve.** Every AI output has a source, confidence, edit and approve/reject action, and an audit record.
4. **One design system.** No browser-default controls, no unstyled pages, no inconsistent colors or spacing.
5. **Fast by default.** Server-rendered pages, minimal JavaScript, sub-second interactions, no heavy frameworks.
6. **Boring, reliable data.** JSON/SQLite/Postgres store with migrations, backups, optimistic concurrency and a full audit trail.

---

## 6. Information architecture and navigation

Top-level navigation (left sidebar on desktop, bottom bar on mobile):
1. **Worklist** — all orders with pipeline counts, filters, search, saved views.
2. **New order** — guided intake (form + upload + CSV import).
3. **Search & Exam** — search packages, findings, requirements/exceptions queue (later).
4. **Commitments** — drafts, issued commitments, policies (later).
5. **Closings** — closing statements, signing and disbursement (later).
6. **Reports** — pipeline, turnaround, quality, workload (later).
7. **Settings** — team, fees, templates, integrations, audit log.

Order page tabs: Overview, Documents, Search & Exam, Requirements, Commitment, Closing, Activity.

---

## 7. UI/UX specification

### 7.1 Design language
- **Mood:** calm, trustworthy, modern; generous whitespace; clear hierarchy; soft neutral background with a single confident accent (deep blue/teal), semantic success/warning/danger.
- **Typography:** system UI stack; 14px body, 13px secondary, 20–28px page titles; clear weight contrast.
- **Tokens:** CSS custom properties for colors, spacing (4/8/12/16/24/32), radii (8/12/16), shadows, transitions.
- **Components:** app shell, page header, cards/panels, tables, forms, buttons, badges, tabs, toast, modal, empty state, skeleton.
- **Responsive:** 390px and 1280px are first-class; no horizontal scroll; forms collapse to one column.
- **Accessibility:** semantic landmarks, labels, focus rings, keyboard navigation, 4.5:1 contrast, aria-live status.

### 7.2 Key screens
- **Worklist**: summary counts by stage; filter chips; search; table with file number, property, county, status badge, owner, closing date, age; quick “New order” button.
- **Order detail**: header with status badge and next action; tabs; activity timeline; document list with upload and extracted data.
- **New order**: grouped form (Property, Parties, Transaction, Dates) with inline validation and duplicate warning; CSV import with preview and error report.
- **Search & Exam**: paste/upload search package; extracted findings with source citations; one-click add to requirements/exceptions.
- **Commitment**: Schedule A/B-I/B-II editor; AI draft with per-line accept/reject; template selector; export/print.
- **Curative**: requirements queue with owner, due date, evidence and status.
- **Closing**: fee sheet, closing statement, disbursement instructions, signing status.
- **Reports**: pipeline, turnaround, examiner workload, quality metrics.

### 7.3 UX acceptance criteria for every UI change
- Uses shared tokens/components; no raw HTML default styling.
- Works at 390 and 1280 px, no horizontal scroll.
- Loading, empty, error and success states designed.
- Plain title-team copy; no internal IDs/jargon in primary view.
- Browser e2e proof with screenshots at both widths.

---

## 8. Feature requirements

Priorities: **P0** must-have for first usable release; **P1** next; **P2** later.

### 8.1 Order intake and management
| ID | Requirement | Priority |
|---|---|---|
| INT-1 | Create title order with property, county, state, parcel/legal, transaction type, buyer/seller, lender, loan/sales amounts, closing date | P0 (done, extend state/parcel) |
| INT-2 | Duplicate detection on property + county (+ file number) with clear warning | P0 (done) |
| INT-3 | CSV import with preview, validation and all-or-nothing errors | P0 (done) |
| INT-4 | Guided intake with sections, progress, inline validation, save draft | P1 |
| INT-5 | Upload lender/realtor order documents (PDF) and AI-extract fields with confirmation | P1 |
| INT-6 | Order editing after intake with audit trail | P0 (in progress) |
| INT-7 | Order timeline/activity log of all changes and AI actions | P0 (extend) |
| INT-8 | File number scheme configurable; search by file number/address/party | P1 |

### 8.2 Worklist and pipeline
| ID | Requirement | Priority |
|---|---|---|
| WKL-1 | Worklist with pipeline counts per stage | P0 |
| WKL-2 | Filters by stage, county, closing window, owner; saved views | P0 |
| WKL-3 | Age/time in stage with overdue highlighting | P1 |
| WKL-4 | Assign examiner; workload view per examiner | P1 |
| WKL-5 | Bulk actions (assign, change stage, export) | P2 |
| WKL-6 | Keyboard-friendly command palette for search and actions | P2 |

### 8.3 Documents and AI extraction
| ID | Requirement | Priority |
|---|---|---|
| DOC-1 | Document checklist per order (order package, search, commitment, closing) with received/missing states | P1 |
| DOC-2 | Upload, preview, download, delete documents; version history | P1 |
| DOC-3 | AI extraction from deeds, mortgages, liens, tax records with source citations and confidence | P1 |
| DOC-4 | AI document classification (deed, mortgage, lien, judgment, HOA, tax) | P1 |
| DOC-5 | Human review/accept/reject of extracted fields into the order | P1 |

### 8.4 Search and examination
| ID | Requirement | Priority |
|---|---|---|
| SRCH-1 | County records source directory with links and notes | P1 |
| SRCH-2 | Search ordered/received dates and status | P1 |
| SRCH-3 | Store/paste search package; parse results into findings | P1 |
| SRCH-4 | Examiner worksheet: vesting, legal description, mortgages, liens, judgments, taxes, HOA, easements | P1 |
| SRCH-5 | Turn findings into requirements (B-I) and exceptions (B-II) | P1 |
| SRCH-6 | AI exam summary with citations and suggested requirements/exceptions | P1 |
| SRCH-7 | Automated county-record fetch integrations (per jurisdiction) | P2 |

### 8.5 Curative and requirements
| ID | Requirement | Priority |
|---|---|---|
| CUR-1 | Cross-order curative queue with owner, due date, priority | P1 |
| CUR-2 | Requirement detail with defect, curative steps, evidence upload | P1 |
| CUR-3 | AI curative suggestions and letter/document draft | P2 |
| CUR-4 | Clear requirement with evidence and audit trail | P1 |

### 8.6 Commitment and policy
| ID | Requirement | Priority |
|---|---|---|
| COM-1 | Commitment draft: Schedule A, B-I requirements, B-II exceptions, save/version | P0 (in progress) |
| COM-2 | AI drafts commitment from order + search findings, per-line citations, accept/reject | P0 (planned) |
| COM-3 | Templates by state/underwriter; variables and conditional sections | P1 |
| COM-4 | Export/print commitment PDF; email to parties | P1 |
| COM-5 | Policy issuance record and export after closing | P1 |
| COM-6 | Fee/rate calculator (premium, endorsements, recording, search) per state rules | P1 |

### 8.7 Closing and disbursement
| ID | Requirement | Priority |
|---|---|---|
| CLS-1 | Closing statement / settlement statement with buyer/seller debits and credits | P2 |
| CLS-2 | Disbursement instructions and check/wire list | P2 |
| CLS-3 | E-signature packet and signing status | P2 |
| CLS-4 | Recording package and e-recording export | P2 |
| CLS-5 | Wire fraud / bank detail change warning | P2 |

### 8.8 Communication, portals and notifications
| ID | Requirement | Priority |
|---|---|---|
| PORT-1 | Shareable read-only order status link for realtors/lenders | P2 |
| PORT-2 | Email/SMS notifications for stage changes, missing docs, closing reminders | P2 |
| PORT-3 | Internal notes/mentions per order | P1 |
| PORT-4 | Message templates | P2 |

### 8.9 AI assistant and automation
| ID | Requirement | Priority |
|---|---|---|
| AI-1 | Natural-language order assistant with permission-scoped answers and citations | P1 |
| AI-2 | Smart intake extraction from uploaded order documents | P1 |
| AI-3 | AI commitment drafting + examiner sign-off per line | P0 |
| AI-4 | AI exam summary and requirement suggestions | P1 |
| AI-5 | Risk/deadline prediction (missing docs, closing risk) | P2 |
| AI-6 | QA checks before issuance (missing fields, fee mismatch, stale search) | P1 |
| AI-7 | Every AI action logged with model, prompt version, inputs, output, approver | P0 |

### 8.10 Admin, analytics, integrations and compliance
| ID | Requirement | Priority |
|---|---|---|
| ADM-1 | Team/users/roles (admin, examiner, coordinator, viewer) with permissions | P1 |
| ADM-2 | Audit log of all order, document and AI events, exportable | P0 |
| ADM-3 | Reports: pipeline, turnaround, examiner workload, quality, fees | P1 |
| ADM-4 | Configurable stages, fee schedules, templates | P2 |
| INTG-1 | Underwriter integration / export | P2 |
| INTG-2 | County records data providers | P2 |
| INTG-3 | E-signature, e-recording, email/SMS providers | P2 |
| SEC-1 | Role-based access, secure document storage, retention policy | P0 |
| SEC-2 | Encryption in transit and at rest; secret management | P0 |

---

## 9. Milestones and roadmap

| Milestone | Scope | Mainworks goal | Work items |
|---|---|---|---|
| **M0 — Foundation** (done) | Order intake, worklist, detail/pipeline, CSV import, duplicate detection, publish/deploy | Title order workspace | GY-1, GY-3, GY-4, GY-13, GY-14, GY-15 |
| **M1 — Beautiful workbench** | Design system + app shell; polished worklist, order detail, intake, import; mobile; empty/error states; screenshots proof | Polished title workbench | **GY-26**, **GY-27** (plus GY-9, GY-17, GY-19, GY-24, GY-25) |
| **M2 — Documents & AI intake** | Document checklist/upload, AI extraction with citations, smart intake | AI document intake | **GY-28**, **GY-29** (plus GY-18) |
| **M3 — Search, exam & curative** | County directory, search package, examiner worksheet, requirements/exceptions, curative queue, AI exam summary | Search, exam & curative | **GY-30**, **GY-31** (plus GY-10, GY-16, GY-23) |
| **M4 — Commitment & policy AI** | Templates, AI commitment draft with per-line sign-off, export/print, fee calculator, policy issuance | AI commitment & policy | **GY-32** (plus GY-5, GY-6, GY-11, GY-21) |
| **M5 — Closing & disbursement** | Closing statement, disbursements, e-sign, recording export, wire-fraud warning | Closing & disbursement | **GY-33** |
| **M6 — Portals, analytics & integrations** | Partner portal, notifications, reports, roles/audit, integrations | Portals, analytics & integrations | **GY-34**, **GY-35** |

Each milestone is broken into Mainworks work items with explicit acceptance criteria and automated proof (unit tests + e2e cases with browser screenshots at 390 and 1280 px).

---

## 10. Success metrics

- **Speed**: median intake-to-commitment-ready time; % orders with commitment drafted same day.
- **Quality**: % AI-drafted commitment lines accepted without edit; rework rate; defects found post-issuance.
- **Productivity**: orders per examiner per day; minutes saved per order on document extraction and drafting.
- **UX**: task completion time for intake and commitment; mobile usability; error rate.
- **Factory**: merges per hour; test coverage; first-pass yield.

---

## 11. Non-functional requirements

- **Performance**: page loads < 500 ms locally; worklist 10,000 orders paginated.
- **Reliability**: JSON/SQLite data persisted atomically with backups; no data loss on restart.
- **Security**: least-privilege roles, audit trail, secrets outside repo, no PII in logs.
- **Accessibility**: WCAG 2.1 AA basics; keyboard and screen-reader friendly.
- **Portability**: zero external runtime dependencies for the core app; optional integrations behind config.

---

## 12. Risks and open questions

- Which state/county and underwriter templates are first? (Affects search, fees, commitment forms.)
- Which AI provider and data-handling agreement is allowed for real customer documents?
- How much escrow accounting is needed in v1 vs integrating with existing accounting?
- Which incumbent system must the product coexist with (SoftPro/ResWare/Qualia) and via what export/import?
- Pricing and packaging for title agencies.

---

## 13. Appendix: competitor sources

- **Qualia Clear:** https://www.qualia.com/qualia-clear/ · https://blog.qualia.com/introducing-qualia-clear-transforming-title-escrow-with-agentic-ai/ · https://www.alta.org/news-and-publications/news/20250909-Qualia-Launches-New-Agentic-AI-System · https://www.housingwire.com/articles/qualia-launches-agentic-ai-tool-qualia-clear-title-insurance/
- **Qualia platform / ResWare:** https://www.qualia.com/title-and-escrow/ · https://www.qualia.com/resware/ · https://www.alta.org/news-and-publications/news/20201222-Qualia-Acquires-Developer-of-ResWare
- **SoftPro / MaestroX:** https://www.softprocorp.com/ · https://www.softprocorp.com/real-estate-software-solutions/softpro-360-data-integration/ · https://blog.softprocorp.com/introducing-maestrox-integration-in-softpro-360
- **ICE title:** https://mortgagetech.ice.com/solutions/title
- **First American AgentNet / TitlePoint / DataTree:** https://www.firstam.com/news/2025/agentnet-assist-gen-ai-tool-20250728.html · https://www.firstam.com/news/2026/first-am-agentnet-assist-title-intelligence-20260429.html · https://www.titlepoint.com/titlepoint/About.aspx · https://dna.firstam.com/ · https://www.firstam.com/news/2025/dna-verititle-first-of-its-kind-solution-20250418.html
- **Stewart:** https://www.stewart.com/en/news/press-releases/2025/stewart-title-launches-connect-close-a-premier-title-production-system-for-attorney-agents · https://www.stewart.com/en/landing-pages/stewart-now
- **Doma / Blend:** https://doma.com/tech/technology/ · https://blend.com/company/newsroom/blend-and-doma-expand-partnership-to-bring-ai-powered-instant-title-decisioning-to-more-lenders/
- **Endpoint:** https://www.housingwire.com/company-profile/2025-tech100-winner-endpoint/
- **Flueid:** https://flueid.com/title-decisioning-production · https://www.housingwire.com/company-profile/2025-tech100-winner-flueid/
- **PropLogix / CertifID / Closinglock:** https://www.proplogix.com/integrations/ · https://www.certifid.com/roles/title-agent · https://www.closinglock.com/title-companies/ · https://www.closinglock.com/automated-payoff-retrieval/
- **Snapdocs / Proof / Docutech:** https://www.snapdocs.com/resource-center/press-release/snapdocs-introduces-ai-powered-quality-control-to-improve-efficiency-and-accuracy-in-mortgage-closings · https://www.proof.com/product/notarize · https://www.docutech.com/solutions/eclosing
- **Data providers:** https://www.attomdata.com/news/company-news/data-solutions/top-property-data-providers-for-ai-applications-in-2026/ · https://www.cotality.com/press-releases/meet-cotality
- **AI-native entrants:** https://www.dono.ai/ · https://talostitle.com/ · https://www.prnewswire.com/news-releases/talostitle-announces-early-customer-adoption-of-ai-platform-for-title-search-and-review-workflows-302716280.html · https://techcrunch.com/2023/11/18/ai-real-estate-pippin-title/ · https://paraito.ca/en · https://www.housingwire.com/articles/settlor-adds-certifid-fraud-prevention-to-title-production-software/
- **UX / pricing comparisons (directional, estimated):** https://wp.brenden.com/comparing-title-settlement-software/ · https://www.g2.com/discussions/qualia-anyone-else-love-the-ui-but-struggle-with-pricing-when-file-counts-grow · https://www.trustradius.com/products/certifid/pricing

Caveats: G2/Capterra full review pages were bot-blocked; specific UX complaints are directional from public comparison posts and a G2 discussion. Speed/accuracy figures (Doma 80%, Snapdocs 99%, dono 4-hour/45%, CertifID 97%) are vendor-reported and not independently validated. TitlePoint is FNF-family (Property Insight), not First American.*
