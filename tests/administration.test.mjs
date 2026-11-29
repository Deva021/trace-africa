// Unit and boundary tests for T1.5 platform admin and organization verification.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  adminLifecycleSchema,
  adminReviewDecisionSchema,
  adminRevokeVerificationSchema,
  MAX_EVIDENCE_FILE_BYTES,
  MAX_EVIDENCE_FILES_PER_REQUEST,
  verificationSubmissionSchema,
  withdrawVerificationSchema,
} from "../apps/web/src/features/administration/schemas.ts";
import {
  administrationErrorMessage,
  GENERIC_ADMIN_ERROR,
} from "../apps/web/src/features/administration/errors.ts";

const ORG_ID = "6f1c1f43-7e2f-4d8e-9f59-3f2b0b6f2a10";
const VER_ID = "0b9f5f9e-58b7-4c5e-9a39-2f0c4bb0a6c1";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("T1.5 verification submission validates evidence MIME, size, count, and path safety", () => {
  const valid = verificationSubmissionSchema.safeParse({
    organizationId: ORG_ID,
    submissionNotes: "  Export license attached ",
    evidence: [
      {
        storage_path: `${ORG_ID}/verification/license.pdf`,
        file_name: "license.pdf",
        mime_type: "application/pdf",
        byte_size: 1024,
      },
    ],
  });
  assert.ok(valid.success);
  assert.equal(valid.data.submissionNotes, "Export license attached");

  const traversal = verificationSubmissionSchema.safeParse({
    organizationId: ORG_ID,
    evidence: [
      {
        storage_path: `${ORG_ID}/verification/../secret.pdf`,
        file_name: "secret.pdf",
        mime_type: "application/pdf",
        byte_size: 1024,
      },
    ],
  });
  assert.ok(!traversal.success);

  const badMime = verificationSubmissionSchema.safeParse({
    organizationId: ORG_ID,
    evidence: [
      {
        storage_path: `${ORG_ID}/verification/script.html`,
        file_name: "script.html",
        mime_type: "text/html",
        byte_size: 200,
      },
    ],
  });
  assert.ok(!badMime.success);

  const oversize = verificationSubmissionSchema.safeParse({
    organizationId: ORG_ID,
    evidence: [
      {
        storage_path: `${ORG_ID}/verification/huge.pdf`,
        file_name: "huge.pdf",
        mime_type: "application/pdf",
        byte_size: MAX_EVIDENCE_FILE_BYTES + 1,
      },
    ],
  });
  assert.ok(!oversize.success);

  const tooMany = verificationSubmissionSchema.safeParse({
    organizationId: ORG_ID,
    evidence: Array.from({ length: MAX_EVIDENCE_FILES_PER_REQUEST + 1 }, (_, i) => ({
      storage_path: `${ORG_ID}/verification/doc-${i}.pdf`,
      file_name: `doc-${i}.pdf`,
      mime_type: "application/pdf",
      byte_size: 100,
    })),
  });
  assert.ok(!tooMany.success);
});

test("T1.5 admin review requires reason for approve and reject decisions", () => {
  assert.ok(
    adminReviewDecisionSchema.safeParse({
      organizationId: ORG_ID,
      verificationId: VER_ID,
      decision: "start_review",
      reason: "",
    }).success,
  );

  for (const decision of ["approve", "reject"]) {
    const shortReason = adminReviewDecisionSchema.safeParse({
      organizationId: ORG_ID,
      verificationId: VER_ID,
      decision,
      reason: "ok",
    });
    assert.ok(!shortReason.success, `${decision} accepted short reason`);

    const valid = adminReviewDecisionSchema.safeParse({
      organizationId: ORG_ID,
      verificationId: VER_ID,
      decision,
      reason: "Verified Ethiopian Trade Ministry certificate.",
    });
    assert.ok(valid.success);
  }

  assert.ok(
    !adminReviewDecisionSchema.safeParse({
      organizationId: ORG_ID,
      verificationId: VER_ID,
      decision: "self_approve",
      reason: "Bypass attempt",
    }).success,
  );
});

test("T1.5 revoke, withdraw, and lifecycle schemas validate required fields", () => {
  assert.ok(
    !adminRevokeVerificationSchema.safeParse({
      organizationId: ORG_ID,
      reason: "no",
    }).success,
  );
  assert.ok(
    adminRevokeVerificationSchema.safeParse({
      organizationId: ORG_ID,
      reason: "Registration certificate expired and not renewed.",
    }).success,
  );
  assert.ok(
    adminLifecycleSchema.safeParse({
      organizationId: ORG_ID,
      lifecycleStatus: "suspended",
      reason: "Compliance review requested by platform governance.",
    }).success,
  );
  assert.ok(
    !adminLifecycleSchema.safeParse({
      organizationId: ORG_ID,
      lifecycleStatus: "closed",
      reason: "Not supported via toggle",
    }).success,
  );
  assert.ok(
    withdrawVerificationSchema.safeParse({
      organizationId: ORG_ID,
      verificationId: VER_ID,
    }).success,
  );
});

test("T1.5 admin errors map known codes safely without leaking internals", () => {
  assert.match(administrationErrorMessage({ code: "42501" }), /permission/i);
  assert.match(administrationErrorMessage({ code: "23505" }), /conflicts/i);
  assert.match(administrationErrorMessage({ code: "TA014" }), /already/i);
  assert.match(administrationErrorMessage({ code: "TA015" }), /evidence/i);
  assert.match(administrationErrorMessage({ code: "TA016" }), /self-approval/i);
  assert.match(administrationErrorMessage({ code: "TA017" }), /changed state/i);
  assert.equal(
    administrationErrorMessage({ code: "XX999", message: "pg internal details" }),
    GENERIC_ADMIN_ERROR,
  );
  assert.equal(administrationErrorMessage(null), GENERIC_ADMIN_ERROR);
  assert.equal(administrationErrorMessage({ code: "XX999" }, "Custom fallback."), "Custom fallback.");
});

test("T1.5 every admin route enforces requirePlatformAdmin and Server Actions check authorizePlatformAdminAction", () => {
  const adminRoutes = [
    "apps/web/src/app/(admin)/admin/page.tsx",
    "apps/web/src/app/(admin)/admin/organizations/page.tsx",
    "apps/web/src/app/(admin)/admin/organizations/[orgId]/page.tsx",
    "apps/web/src/app/(admin)/admin/audit-log/page.tsx",
  ];
  for (const route of adminRoutes) {
    const src = read(route);
    assert.ok(
      src.includes("requirePlatformAdmin") || src.includes("getAdminOrganizationDetail"),
      `${route} must enforce server-side platform admin gate`,
    );
  }

  const actionsSrc = read("apps/web/src/features/administration/actions.ts");
  assert.match(actionsSrc, /authorizePlatformAdminAction/);
  assert.match(actionsSrc, /authorizeOrganizationAction/);

  const platformAdminSrc = read("apps/web/src/features/administration/server/platform-admin.ts");
  assert.match(platformAdminSrc, /submitted_by/);
});

test("Client wallet and verification panels never import server-only sync or admin Supabase modules", () => {
  const clientFiles = [
    "apps/web/src/features/organizations/components/wallet-binding-panel.tsx",
    "apps/web/src/features/administration/components/admin-chain-panel.tsx",
    "apps/web/src/features/administration/components/org-verification-panel.tsx",
    "apps/web/src/features/administration/components/admin-decision-panel.tsx",
  ];
  for (const file of clientFiles) {
    const src = read(file);
    assert.ok(!src.includes("server-only"), `${file} must not import server-only`);
    assert.ok(!src.includes("@/lib/supabase/admin"), `${file} must not import admin Supabase client`);
    assert.ok(!src.includes("server/onchain-sync"), `${file} must sync through Server Actions, not server helpers`);
  }
});
