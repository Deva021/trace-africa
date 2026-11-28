# Commodities feature (T2.1): source lots, declared sources, lot evidence

Organizations record **source lots** of coffee or minerals with a declared origin, an exact quantity, category-specific details, optional declared sources and private supporting evidence. Everything here is the organization's **declaration**. Nothing is independently verified, and nothing is registered on-chain in T2.1.

Schema: `supabase/migrations/20261129090000_commodity_source_lots_evidence.sql` (summary in [`supabase/README.md`](../../../../../supabase/README.md) §5).

## Provenance states

| State | In T2.1? | Where |
|---|---|---|
| No source declared | yes | lot with zero `batch_source_declarations` rows; UI says "No source declared" |
| Source declared by an organization | yes | `batch_source_declarations` (declaring org = `organization_id`, declared at = `created_at`) |
| Supporting evidence uploaded | yes | `evidence_documents` + private `lot-evidence` file (optionally linked to one declared source) |
| Independent verification | no (later task) | must be a separate review record; never infer it from uploaded evidence |
| Blockchain commitment confirmed | no (T2.2) | chain state is T2.2's; T2.1 has no chain columns |

UI copy uses "declared" / "Declared by &lt;organization&gt;" and the draft badge "Draft · not registered on-chain". Never show "verified" for these fields.

## Routes (`/org/[orgId]/batches…`)

| Route | Permission | Purpose |
|---|---|---|
| `/batches` | `organization.read` (all members) | List with reference, commodity, exact quantity + unit, declared origin, status |
| `/batches/new` | `traceability.draft.create` (Owner, Editor) | Category choice, then the coffee or mineral form with optional declared sources |
| `/batches/[batchId]` | `organization.read` | Detail, declared sources, evidence list and download; upload/remove for Owner/Editor on drafts |
| `/batches/[batchId]/edit` | `traceability.draft.edit` | Edit a draft (commodity is fixed) |
| `/batches/[batchId]/evidence/[evidenceId]` | `organization.read` | Route handler: authorizes, then 303-redirects to a 60-second signed URL. 404 for everything else |

Viewers, non-members, suspended/removed members and unknown ids get the same 404.

## Data model

Common lot fields (`public.batches`):

| Field | Rule |
|---|---|
| `id` | UUID, global identity of the lot |
| `organization_id` | owning organization; set from the authorized workspace, never client-updatable |
| `batch_kind` | `source` (T2.3 adds `derived`) |
| `commodity_code` | `coffee` or `mineral` (FK to `commodities`); immutable |
| `reference` | org-scoped unique, `^[A-Za-z0-9][A-Za-z0-9._/-]{0,63}$`; generated as `LOT-XXXXXXXXXX` when empty |
| `name` | 2–200 chars |
| `origin_country_code` | required ISO 3166-1 alpha-2; `origin_region`, `origin_locality` optional |
| `quantity`, `quantity_unit` | `numeric(15,6)`, 0 &lt; q &lt; 10⁹; unit from the commodity's allowed list; never converted |
| `production_period_start/end` | optional harvest / extraction / collection dates, not in the future, ordered |
| `details` | category-specific JSON (below), `details_schema_version` = 1 |
| `notes` | ≤ 4000 chars |
| `lifecycle_status` | `draft` for everything T2.1 writes |
| `created_by`, `created_at`, `updated_at` | creator from `auth.uid()`; immutable |

Allowed units: coffee `kg`, `t`, `lb`. Mineral `kg`, `g`, `t`, `ct`.

**Coffee details** (`details`, unknown keys rejected):

| Key | Required | Values |
|---|---|---|
| `coffee_form` | yes | `fresh_cherry`, `dried_cherry`, `parchment`, `green`, `roasted` |
| `processing_method` | yes | `washed`, `natural`, `honey`, `semi_washed`, `wet_hulled`, `anaerobic`, `other` |
| `harvest_year` | yes | integer 1950 … next year |
| `species` | no | `arabica`, `robusta`, `liberica`, `excelsa`, `other` |
| `variety` (≤100), `quality_grade` (≤50), `processing_notes` (≤1000) | no | text |
| `altitude_min_m`, `altitude_max_m` | no | integers 0–6000, min ≤ max |
| `certifications` | no | 1–10 strings (claims; attach certificates as evidence) |

**Mineral details**:

| Key | Required | Values |
|---|---|---|
| `mineral_type` | yes | text 2–100 (e.g. gold, cassiterite, opal) |
| `physical_form` | yes | `ore`, `concentrate`, `alluvial`, `rough`, `cut_polished`, `dore`, `refined_metal`, `powder`, `other` |
| `grade_or_purity` (≤100), `license_reference` (≤100), `handling_notes` (≤2000) | no | text, declared, not validated |
| `assay` | no | object with any of `laboratory`, `report_reference`, `assay_date` (past date), `result_summary` |

**Declared sources** (`batch_source_declarations`, 0–20 per lot): `source_type` (coffee: farm, producer, cooperative, washing_station, collector, supplier, other; mineral: mine, mining_site, collector, supplier, trader, other), `name` (required), optional `country_code`, `region`, `locality`, `external_reference`, `notes`. Linking a declaration to another TraceAfrica organization is deliberately not supported yet. It needs an explicit cross-organization grant model so private data stays private.

**Evidence** (`evidence_documents`): `id`, `organization_id`, `batch_id`, optional `source_declaration_id` (same lot only), `document_type`, `storage_bucket` = `lot-evidence`, `storage_path` = `<org>/<lot>/<id>.<ext>`, sanitized `original_filename`, `mime_type`, `size_bytes` (≤ 10 MiB), `content_sha256`, `description`, `uploaded_by`, `created_at`. Rows are immutable.

**Extending:**
- A new commodity needs a migration that inserts a `commodities` row and extends `private.commodity_details_error`, plus matching entries in `catalog.ts` and `schemas.ts`.
- A new controlled value needs both the SQL list and the TS array.
- `tests/commodities.test.mjs` fails if catalog, enums or seeds drift.

## Server API

Reads (`server/lots.ts`, RLS-scoped): `listCommodities()`, `listSourceLots(orgId)`, `getSourceLot(orgId, batchId)` → `{ lot, sources, evidence }` or `null`. Quantities are read as `quantity_text` (`quantity::text`) so they stay exact.

Server Actions (`actions.ts`). Each calls `authorizeOrganizationAction(orgId, permission)` first, then validates with `schemas.ts` and writes with the caller's own client:

| Action | Permission | Notes |
|---|---|---|
| `createSourceLotAction` | `traceability.draft.create` | `create_source_lot` RPC; idempotent via a per-form `requestId` |
| `updateSourceLotAction` | `traceability.draft.edit` | `update_source_lot` RPC with `expectedUpdatedAt` (TA111 on conflict), then deletes removed sources |
| `uploadEvidenceAction` | `traceability.draft.edit` | type from file bytes; random object name; upload → insert metadata → remove the file if the insert fails |
| `deleteEvidenceAction` | `traceability.draft.edit` | deletes the metadata row, then the file |

Error codes (`errors.ts`): `TA101` immutable field, `TA102` commodity not enabled, `TA103` unit, `TA104` date, `TA105` details, `TA106` not draft, `TA107` file missing, `TA108` file mismatch, `TA109` declared source, `TA110` not found/not editable, `TA111` concurrent change, `TA112` quantity, plus `42501`, `23505` (duplicate reference), `23514`.

## Contract for T2.2

T2.2 finalizes drafts and registers them with Anchor `register_batch`. It should build on this data, not copy it.

- **Identity:** `batches.id` (UUID → `batch_id: [u8; 16]`) and `batches.organization_id` (→ `originating_org: [u8; 16]`, which matches `organizations.id` like `OrganizationAccount.org_id`).
- **Quantity:** `batches.quantity` is exact with at most 6 decimals and below 10⁹. A fixed scale of 10⁶ (`quantity * 1_000_000`) fits `u64`. `quantity_unit` is an ASCII code of at most 2 bytes (`kg`, `g`, `t`, `lb`, `ct`) for `unit: [u8; 8]`. Read the value as text (`quantity::text`), never as a JS float.
- **Record content to hash:**
  - `commodity_code`, `details_schema_version` and `details` (already validated; key order is not guaranteed by JSONB, so canonicalize, e.g. with sorted keys);
  - `reference`, `name`, the origin fields, quantity and unit, the production period and `notes`;
  - the declared sources ordered by `(created_at, id)`;
  - evidence `content_sha256` values ordered by `(created_at, id)`.
- **Lifecycle:** `batch_lifecycle_status` already contains `available`, `transfer_pending` and `consumed`, mirroring the domain `BatchLifecycleStatus`.
  - Add transitions through a new SECURITY DEFINER or INVOKER RPC that checks the role (and the wallet, per the blueprint), and audit it. If a distinct state such as `finalized` is needed, add it with `alter type … add value` in a new migration.
  - Do **not** grant clients column access to `lifecycle_status`.
  - Once a lot leaves `draft`, its content, declared sources and evidence are locked by trigger and RLS (`TA106`), for every role. Corrections are T2.4's.
- **Chain state:** add chain-operation records and columns in T2.2's own migration. T2.1 has none.
- **Evidence integrity:** `content_sha256` is computed server-side from the uploaded bytes, so a T2.2 hash can commit to evidence without downloading files.
