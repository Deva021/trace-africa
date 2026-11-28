# TraceAfrica — Shared team execution board

> Source of truth: GitHub Issues and Projects. This document is the initial task catalog, not live task status.

## Team claim and dependency rules

1. Open the GitHub issue and review its **Blocked by** relationships. Do not claim or start a blocked task.
2. If no prerequisites remain and no assignee exists, assign **yourself** and comment: `Claiming T1.2 — @your-handle`.
3. Set the Project status to **In progress** when beginning. Use one primary assignee; helpers comment or join the PR.
4. Link your feature branch and PR to the issue. Keep comments updated when blocked.
5. Mark **Done** / close the issue only when the PR is merged and acceptance tests pass. The dependency indicator then clears for downstream work.
6. If two people attempt to claim at once, the first recorded assignee remains primary. The other selects a different Ready task.
7. The built-in issue dependency display is informative; assignment is not technically prevented by an unfinished blocker. The team must enforce this policy.

## Board configuration

- Repository: **public** GitHub repo with 22 issues and native blocked-by links.
- Project views: **Board** grouped by Status, **By phase** grouped by phase labels, **My tasks** filtered `assignee:@me`.
- Suggested statuses: `Backlog`, `Ready`, `In progress`, `In review`, `Done`; represent dependency blockers with GitHub’s native **Blocked** icon (or an optional `Blocked` status).
- Phase labels: `phase:1`, `phase:2`, `phase:3`. Suggested skill labels: `discipline:blockchain`, `discipline:frontend`, `discipline:backend`, etc.
- Assignments start **empty**. The suggested lead is a skill-fit suggestion, not an existing claim.

## Phase 1 — Foundation, Identity & Administration (7 tasks)

| ID | Task | Suggested lead | Blocked by |
|---|---|---|---|
| T1.1 | Public repository, monorepo, MIT license, CI and setup | Dev 4 | — |
| T1.2 | Next.js foundation, feature structure and shared layouts | Dev 2 | T1.1 |
| T1.3 | Supabase authentication, migrations, storage and RLS | Dev 3 | T1.1 |
| T1.4 | Organization onboarding, memberships and role switching | Dev 3 | T1.2, T1.3 |
| T1.5 | Platform admin and organization verification | Dev 3 | T1.4 |
| T1.6 | Anchor program foundation and Devnet deployment | Dev 1 | T1.1 |
| T1.7 | End-to-end auth, wallet authority and organization smoke tests | Dev 4 | T1.4, T1.5, T1.6 |

## Phase 2 — Traceability, Lineage & Commercial Agreements (7 tasks)

| ID | Task | Suggested lead | Blocked by |
|---|---|---|---|
| T2.1 | Commodities, source-lot schema, metadata and evidence | Dev 3 | T1.3, T1.4 |
| T2.2 | Drafts, finalization, hashes and on-chain batch registration | Dev 1 (Dev 2 UI) | T1.7, T2.1 |
| T2.3 | Two-input transformation and preserved ancestry | Dev 1 | T2.2 |
| T2.4 | Lifecycle, append-only corrections and descendant flags | Dev 1 + Dev 3 | T2.3 |
| T2.5 | Two-party custody transfers and non-sale handoffs | Dev 1 | T2.4, T1.7 |
| T2.6 | Commercial sale agreements and payment-gated custody | Dev 3 + Dev 1 | T2.5, T1.5 |
| T2.7 | Batch, lineage, transfer and sales frontend integration | Dev 2 + Dev 4 | T2.1, T2.3, T2.5, T2.6 |

## Phase 3 — Payments, Verification & Submission (8 tasks)

| ID | Task | Suggested lead | Blocked by |
|---|---|---|---|
| T3.1 | Atomic SOL payment inside the Anchor program | Dev 1 + Dev 4 | T2.6 |
| T3.2 | Buyer-paid bank verification fees and evidence tracking | Dev 3 | T2.6, T1.5 |
| T3.3 | Bank review and on-chain platform attestation | Dev 3 + Dev 1 | T3.2, T2.6 |
| T3.4 | Payment-to-custody integration and replay/recovery tests | Dev 4 + Dev 1 | T3.1, T3.3, T2.5 |
| T3.5 | Public QR passports and cryptographic verification | Dev 2 | T2.2, T2.3, T2.4 |
| T3.6 | Automatic and manual AI supply-chain audits | Dev 4 | T2.3, T2.4, T1.3 |
| T3.7 | Security, e2e testing and live deployment | All (Dev 4 coordination) | T3.4, T3.5, T2.7 |
| T3.8 | Submission: README, setup, demo video and GitHub release | All (Dev 4 coordination) | T3.7 |

## Acceptance requirements by task

### T1.1 — Public repository, monorepo, MIT license, CI and setup

**Suggested lead:** Dev 4. **Prerequisites:** None.

**Deliverable:** Public MIT-licensed repository with apps/web, programs, supabase, tests and scripts structure; standard package manager; reproducible setup.

**Done when:**
- Repo is public and contains no secrets or generated wallet keys.
- Fresh clone can install and run initial checks; CI executes build, lint and typecheck.

### T1.2 — Next.js foundation, feature structure and shared layouts

**Suggested lead:** Dev 2. **Prerequisites:** T1.1.

**Deliverable:** Responsive public, organization and platform-admin shells; feature folders and reusable design primitives.

**Done when:**
- All three route areas render with appropriate navigation.
- UI has functional loading, error and empty states; lint/typecheck pass.

### T1.3 — Supabase authentication, migrations, storage and RLS

**Suggested lead:** Dev 3. **Prerequisites:** T1.1.

**Deliverable:** Auth setup; typed migrations for identity/tenant foundation; private storage with Row Level Security.

**Done when:**
- Test account can register and sign in.
- Cross-tenant access and unauthenticated access are denied by policy tests.

### T1.4 — Organization onboarding, memberships and role switching

**Suggested lead:** Dev 3. **Prerequisites:** T1.2, T1.3.

**Deliverable:** Create organization; Owner/Editor/Viewer membership; invitation and organization switcher with server-side authorization.

**Done when:**
- User can create/select owned organization and sees only permitted membership data.
- Viewer cannot mutate drafts or membership; owner can invite a member.

### T1.5 — Platform admin and organization verification

**Suggested lead:** Dev 3. **Prerequisites:** T1.4.

**Deliverable:** Admin-only organization verification request, evidence review, approve/reject and audited decision history.

**Done when:**
- Ordinary users cannot access admin decisions.
- Approvals/rejections store reviewer, reason and time; unverified status is clearly labeled.

### T1.6 — Anchor program foundation and Devnet deployment

**Suggested lead:** Dev 1. **Prerequisites:** T1.1.

**Deliverable:** Rust+Anchor workspace, platform initialization, organization authority account/instructions, compiled IDL and test deployment.

**Done when:**
- Program builds and tests locally.
- Devnet program ID and a successful initialize/register transaction are documented.

### T1.7 — End-to-end auth, wallet authority and organization smoke tests

**Suggested lead:** Dev 4. **Prerequisites:** T1.4, T1.5, T1.6.

**Deliverable:** Wallet ownership proof, organization wallet binding, platform-verified on-chain organization state and integration smoke tests.

**Done when:**
- A linked authorized wallet can sign permitted actions, arbitrary wallets cannot.
- Admin-reviewed organization status is reconciled on-chain; tenant/security tests pass.

### T2.1 — Commodities, source-lot schema, metadata and evidence

**Suggested lead:** Dev 3. **Prerequisites:** T1.3, T1.4.

**Deliverable:** Supabase tables, typed APIs and secure evidence storage for coffee/mineral lot details and optional declared sources.

**Done when:**
- Two commodity categories can be created with required fields and private evidence.
- No unrelated organization can read private attachments.

### T2.2 — Drafts, finalization, hashes and on-chain batch registration

**Suggested lead:** Dev 1 (Dev 2 UI). **Prerequisites:** T1.7, T2.1.

**Deliverable:** Draft workflow, deterministic record hashing, authorized Anchor register_batch, finalized chain operation.

**Done when:**
- Save editable draft; only signer publishes it on Devnet.
- Published record hash matches independently computed canonical record; failures do not show success.

### T2.3 — Two-input transformation and preserved ancestry

**Suggested lead:** Dev 1. **Prerequisites:** T2.2.

**Deliverable:** Atomic consumption of exactly two available complete input lots to create one output lot and transformation commitment.

**Done when:**
- Output links both inputs; both inputs are consumed in same successful transaction.
- Duplicate/foreign/locked inputs and invalid quantity calculations are rejected.

### T2.4 — Lifecycle, append-only corrections and descendant flags

**Suggested lead:** Dev 1 + Dev 3. **Prerequisites:** T2.3.

**Deliverable:** Available/pending/consumed states, versioned metadata correction commitments, protected quantities and descendant review flags.

**Done when:**
- Published history cannot be deleted or silently rewritten.
- Changes after consumption retain original quantities and mark affected descendants for review.

### T2.5 — Two-party custody transfers and non-sale handoffs

**Suggested lead:** Dev 1. **Prerequisites:** T2.4, T1.7.

**Deliverable:** Initiate/accept/reject/cancel custody transfer; signer and lock enforcement; non-sale transfer supports no payment.

**Done when:**
- Receiver acceptance alone changes custodian; rejection leaves original custodian.
- Wrong signer, duplicate pending transfer and consumed batch operations are rejected.

### T2.6 — Commercial sale agreements and payment-gated custody

**Suggested lead:** Dev 3 + Dev 1. **Prerequisites:** T2.5, T1.5.

**Deliverable:** Sale creation, buyer acceptance, immutable terms and on-chain unpaid sale gating and batch reservation.

**Done when:**
- Seller and buyer must be verified to transact.
- Program blocks commercial custody completion before sale payment authorization.

### T2.7 — Batch, lineage, transfer and sales frontend integration

**Suggested lead:** Dev 2 + Dev 4. **Prerequisites:** T2.1, T2.3, T2.5, T2.6.

**Deliverable:** Usable organization dashboard flows for creation, transformation, non-sale custody and prepared commercial sale.

**Done when:**
- Two organizations complete source -> transformed batch -> non-sale transfer.
- UI blocks impossible states but independently tested on-chain program also rejects them.

### T3.1 — Atomic SOL payment inside the Anchor program

**Suggested lead:** Dev 1 + Dev 4. **Prerequisites:** T2.6.

**Deliverable:** Anchor pay_sale checks accepted fixed terms, exact lamports and seller wallet, transfers SOL and marks paid atomically.

**Done when:**
- Buyer executes real Devnet SOL payment; paid state is confirmed on-chain.
- Second payment, wrong signer, wrong wallet or wrong amount are rejected.

### T3.2 — Buyer-paid bank verification fees and evidence tracking

**Suggested lead:** Dev 3. **Prerequisites:** T2.6, T1.5.

**Deliverable:** Configurable, pre-disclosed non-refundable fee; separate receipt and fee review state; bank evidence workflow with sample-data labeling.

**Done when:**
- Fee and seller purchase payment have distinct references and beneficiaries.
- Admin review remains blocked until trustworthy fee confirmation (simulated explicitly for demo).

### T3.3 — Bank review and on-chain platform attestation

**Suggested lead:** Dev 3 + Dev 1. **Prerequisites:** T3.2, T2.6.

**Deliverable:** Admin review flow plus platform-authorized sale-specific bank-payment attestation in Anchor.

**Done when:**
- Fake administrator wallet cannot mark sale paid; wrong sale ID/terms fail.
- Demo bank confirmation is visibly simulated and every review decision audited.

### T3.4 — Payment-to-custody integration and replay/recovery tests

**Suggested lead:** Dev 4 + Dev 1. **Prerequisites:** T3.1, T3.3, T2.5.

**Deliverable:** Complete paid commercial handoff for both methods; reconcile uncertain transactions and prevent duplicate execution.

**Done when:**
- Paid sale can transfer custody only after receiving organization signs.
- Successful on-chain payment remains recognized if Supabase update is interrupted.

### T3.5 — Public QR passports and cryptographic verification

**Suggested lead:** Dev 2. **Prerequisites:** T2.2, T2.3, T2.4.

**Deliverable:** Mobile-friendly public product passport, lineage tree, QR generation, sanitized published fields and tamper detection.

**Done when:**
- Anonymous consumer can scan batch QR and trace back to both origins.
- Altered Supabase metadata fails verification; private documents remain inaccessible.

### T3.6 — Automatic and manual AI supply-chain audits

**Suggested lead:** Dev 4. **Prerequisites:** T2.3, T2.4, T1.3.

**Deliverable:** Read-only audit tools for lineage and Solana; tracked automatic jobs after finalization and authorized manual runs.

**Done when:**
- Auditor detects a known inconsistent sample and cites supporting records.
- AI cannot change on-chain data; jobs are idempotent and reports private.

### T3.7 — Security, e2e testing and live deployment

**Suggested lead:** All (Dev 4 coordination). **Prerequisites:** T3.4, T3.5, T2.7.

**Deliverable:** Run critical auth/contract/e2e checks and deploy Next.js application with working Devnet program.

**Done when:**
- Live URL works with two independent organizations and wallets.
- Critical tests pass; no mocked blockchain success or exposed keys.

### T3.8 — Submission: README, setup, demo video and GitHub release

**Suggested lead:** All (Dev 4 coordination). **Prerequisites:** T3.7.

**Deliverable:** Open-source README, actual Devnet address, setup instructions, live demo and video under 3 minutes.

**Done when:**
- Fresh setup follows README and reproduces the MVP.
- Submission includes links to public repo, running app and accurate demo.

## Optional work

T3.6 (AI auditing) remains a targeted enhancement but is **not** a dependency of T3.7/T3.8, so an unfinished AI module cannot block the core hackathon submission.

## GitHub publishing

Once the public repository exists, use `python3 publish_to_github.py OWNER/REPO` from this directory. It creates or reuses task issues and links native GitHub issue dependencies. Requires authenticated GitHub CLI (`gh`) version 2.94.0 or later. Afterward create a GitHub Project and import these issues from the repository.
