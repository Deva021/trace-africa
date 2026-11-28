// Unit tests for T1.4 organization permission guards, status mapping, validation,
// error mapping and invitation links. Pure modules are imported straight from the
// app source (Node strips TypeScript types natively).
import test from "node:test";
import assert from "node:assert/strict";
import {
  hasOrganizationPermission,
  isOrgRole,
  ORGANIZATION_PERMISSIONS,
  rolesWithPermission,
} from "../apps/web/src/features/organizations/permissions.ts";
import {
  ORGANIZATION_VERIFICATION_META,
  toOrganizationVerificationStatus,
} from "../apps/web/src/features/organizations/verification-status.ts";
import {
  invitationSchema,
  invitationTokenSchema,
  ISO_COUNTRY_CODES,
  memberActionSchema,
  organizationProfileSchema,
} from "../apps/web/src/features/organizations/schemas.ts";
import {
  GENERIC_ORGANIZATION_ERROR,
  LAST_OWNER_MESSAGE,
  organizationErrorMessage,
  REMOVED_MEMBER_MESSAGE,
} from "../apps/web/src/features/organizations/errors.ts";
import { buildInvitationUrl, parseInvitationFragment } from "../apps/web/src/features/organizations/invitation-link.ts";

const ORG_ID = "6f1c1f43-7e2f-4d8e-9f59-3f2b0b6f2a10";
const MEMBERSHIP_ID = "0b9f5f9e-58b7-4c5e-9a39-2f0c4bb0a6c1";
const TOKEN = "A".repeat(20) + "b-_" + "9".repeat(20);

test("permission matrix matches the T1.4 contract", () => {
  const expected = {
    "workspace.view": ["owner", "editor", "viewer"],
    "organization.read": ["owner", "editor", "viewer"],
    "traceability.draft.create": ["owner", "editor"],
    "traceability.draft.edit": ["owner", "editor"],
    "members.manage": ["owner"],
    "members.invite": ["owner"],
    "members.changeRole": ["owner"],
    "organization.editIdentity": ["owner"],
  };
  assert.deepEqual(JSON.parse(JSON.stringify(ORGANIZATION_PERMISSIONS)), expected);
});

test("Viewer cannot pass draft-write or member-management guards", () => {
  for (const permission of ["traceability.draft.create", "traceability.draft.edit", "members.manage", "members.invite", "members.changeRole", "organization.editIdentity"]) {
    assert.equal(hasOrganizationPermission("viewer", permission), false, permission);
  }
  assert.equal(hasOrganizationPermission("viewer", "workspace.view"), true);
});

test("Editor can write drafts but cannot manage members or identity", () => {
  assert.equal(hasOrganizationPermission("editor", "traceability.draft.create"), true);
  assert.equal(hasOrganizationPermission("editor", "traceability.draft.edit"), true);
  for (const permission of ["members.manage", "members.invite", "members.changeRole", "organization.editIdentity"]) {
    assert.equal(hasOrganizationPermission("editor", permission), false, permission);
  }
});

test("Owner holds every organization permission", () => {
  for (const permission of Object.keys(ORGANIZATION_PERMISSIONS)) {
    assert.equal(hasOrganizationPermission("owner", permission), true, permission);
  }
});

test("no organization role can verify the organization or override signing authority", () => {
  for (const permission of ["platform.verifyOrganization", "wallet.overrideSigningAuthority", "constructor", "__proto__", "toString"]) {
    for (const role of ["owner", "editor", "viewer"]) {
      assert.equal(hasOrganizationPermission(role, permission), false, `${role} ${permission}`);
    }
  }
});

test("unknown or forged roles are denied", () => {
  for (const role of ["OWNER", "admin", "platform_admin", "", null, undefined, 1, ["owner"], { role: "owner" }]) {
    assert.equal(isOrgRole(role), false);
    assert.equal(hasOrganizationPermission(role, "workspace.view"), false, String(role));
  }
  assert.deepEqual([...rolesWithPermission("members.invite")], ["owner"]);
});

test("database verification statuses map to one domain status each", () => {
  assert.equal(toOrganizationVerificationStatus("unverified"), "self_registered");
  assert.equal(toOrganizationVerificationStatus("pending"), "pending_review");
  assert.equal(toOrganizationVerificationStatus("verified"), "verified");
  assert.equal(toOrganizationVerificationStatus("rejected"), "rejected");
  assert.equal(toOrganizationVerificationStatus("revoked"), "revoked");
  for (const status of ["self_registered", "pending_review", "verified", "rejected", "revoked"]) {
    assert.ok(ORGANIZATION_VERIFICATION_META[status]?.label, `label for ${status}`);
  }
  assert.notEqual(ORGANIZATION_VERIFICATION_META.self_registered.variant, ORGANIZATION_VERIFICATION_META.verified.variant);
});

test("organization profile validation normalizes optional fields", () => {
  const ok = organizationProfileSchema.safeParse({ name: "  Sidama Coffee Union ", legalName: "", countryCode: "et", registrationNumber: "  " });
  assert.ok(ok.success);
  assert.deepEqual(ok.data, { name: "Sidama Coffee Union", legalName: undefined, countryCode: "ET", registrationNumber: undefined });

  const missing = organizationProfileSchema.safeParse({ name: " " });
  assert.ok(!missing.success);
  const bad = organizationProfileSchema.safeParse({ name: "X", legalName: "Y", countryCode: "ETH", registrationNumber: "r".repeat(101) });
  assert.ok(!bad.success);
  const paths = bad.error.issues.map((issue) => issue.path[0]).sort();
  assert.deepEqual(paths, ["countryCode", "legalName", "name", "registrationNumber"]);
  assert.ok(!organizationProfileSchema.safeParse({ name: "Valid", countryCode: "XX" }).success, "unassigned ISO code accepted");
  assert.equal(ISO_COUNTRY_CODES.length, 249);
});

test("invitation validation requires explicit confirmation for Owners", () => {
  const viewer = invitationSchema.safeParse({ organizationId: ORG_ID, email: " Invitee@Example.COM ", role: "viewer", confirmOwner: false });
  assert.ok(viewer.success);
  assert.equal(viewer.data.email, "invitee@example.com");

  const owner = invitationSchema.safeParse({ organizationId: ORG_ID, email: "a@b.co", role: "owner", confirmOwner: false });
  assert.ok(!owner.success);
  assert.equal(owner.error.issues[0].path[0], "confirmOwner");
  assert.ok(invitationSchema.safeParse({ organizationId: ORG_ID, email: "a@b.co", role: "owner", confirmOwner: true }).success);

  assert.ok(!invitationSchema.safeParse({ organizationId: ORG_ID, email: "a@b.co", role: "admin", confirmOwner: true }).success);
  assert.ok(!invitationSchema.safeParse({ organizationId: "not-a-uuid", email: "a@b.co", role: "viewer", confirmOwner: false }).success);
  assert.ok(!invitationSchema.safeParse({ organizationId: ORG_ID, email: "nope", role: "viewer", confirmOwner: false }).success);
});

test("member actions are a closed set with validated targets", () => {
  assert.ok(memberActionSchema.safeParse({ intent: "suspend", organizationId: ORG_ID, membershipId: MEMBERSHIP_ID }).success);
  assert.ok(!memberActionSchema.safeParse({ intent: "delete_everything", organizationId: ORG_ID, membershipId: MEMBERSHIP_ID }).success);
  assert.ok(!memberActionSchema.safeParse({ intent: "change_role", organizationId: ORG_ID, membershipId: MEMBERSHIP_ID, role: "owner", confirmOwner: false }).success);
  assert.ok(memberActionSchema.safeParse({ intent: "change_role", organizationId: ORG_ID, membershipId: MEMBERSHIP_ID, role: "owner", confirmOwner: true }).success);
  assert.ok(!memberActionSchema.safeParse({ intent: "remove", organizationId: ORG_ID, membershipId: "1 or 1=1" }).success);
});

test("invitation tokens: format, fragment links and parsing", () => {
  assert.equal(TOKEN.length, 43);
  assert.ok(invitationTokenSchema.safeParse(TOKEN).success);
  for (const bad of ["", "short", TOKEN + "x", TOKEN.slice(0, 42) + "=", TOKEN.slice(0, 42) + "/"]) {
    assert.ok(!invitationTokenSchema.safeParse(bad).success, bad);
  }
  const url = buildInvitationUrl("https://app.traceafrica.test/", TOKEN);
  assert.equal(url, `https://app.traceafrica.test/invite#token=${TOKEN}`);
  assert.equal(new URL(url).search, "", "token must not be in the query string");
  assert.equal(parseInvitationFragment(new URL(url).hash), TOKEN);
  assert.equal(parseInvitationFragment("#token=bad"), null);
  assert.equal(parseInvitationFragment(""), null);
  assert.throws(() => buildInvitationUrl("https://x.test", "../../etc"));
});

test("database errors map to safe messages", () => {
  assert.match(organizationErrorMessage({ code: "TA002" }), /expired/);
  assert.match(organizationErrorMessage({ code: "TA004" }), /already been accepted/);
  assert.match(organizationErrorMessage({ code: "TA005" }), /different email/);
  assert.match(organizationErrorMessage({ code: "42501" }), /permission/);
  assert.equal(organizationErrorMessage({ code: "P0001", message: "An organization must keep at least one active owner" }), LAST_OWNER_MESSAGE);
  assert.equal(organizationErrorMessage({ code: "P0001", message: "A removed membership cannot be changed" }), REMOVED_MEMBER_MESSAGE);
  assert.equal(organizationErrorMessage({ code: "XX000", message: "internal stack trace" }), GENERIC_ORGANIZATION_ERROR);
  assert.equal(organizationErrorMessage(null), GENERIC_ORGANIZATION_ERROR);
});
