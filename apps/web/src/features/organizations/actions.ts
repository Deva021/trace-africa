"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getAuthenticatedUser } from "@/features/auth/server/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { OrgRole } from "@/lib/types/domain";
import { organizationErrorMessage } from "./errors";
import { ORGANIZATION_ROLE_LABELS } from "./permissions";
import {
  fieldErrors,
  INVITATION_FIELDS,
  invitationSchema,
  invitationTokenSchema,
  memberActionSchema,
  ORGANIZATION_PROFILE_FIELDS,
  organizationProfileSchema,
  type InvitationField,
  type OrganizationProfileField,
} from "./schemas";
import { authorizeOrganizationAction } from "./server/memberships";

// Every action here is reachable by a direct POST, so each one re-checks the
// session and the caller's current role for the target organization, validates
// its input, and relies on RLS/RPC checks in PostgreSQL as the final authority.
// Nothing here logs request data: invitation tokens must never reach logs.

export type OrganizationFormState = {
  status: "idle" | "error" | "saved";
  message?: string;
  fieldErrors?: Partial<Record<OrganizationProfileField, string>>;
  values?: Partial<Record<OrganizationProfileField, string>>;
};

export type InvitationFormState = {
  status: "idle" | "error" | "created";
  message?: string;
  fieldErrors?: Partial<Record<InvitationField, string>>;
  values?: { email?: string; role?: string };
  invitation?: { id: string; token: string; email: string; role: OrgRole; expiresAt: string };
};

export type ActionResultState = { status: "idle" | "error" | "success"; message?: string };

export type InvitationPreviewStatus =
  | "signed_out"
  | "invalid"
  | "not_found"
  | "email_unverified"
  | "email_mismatch"
  | "revoked"
  | "accepted"
  | "expired"
  | "organization_unavailable"
  | "already_member"
  | "pending"
  | "error";

export type InvitationPreview = {
  status: InvitationPreviewStatus;
  organizationId?: string;
  organizationName?: string;
  role?: OrgRole;
  expiresAt?: string;
};

export type AcceptInvitationState = { status: "idle" | "error"; message?: string };

function text(formData: FormData, key: string): string | undefined {
  const value = formData.get(key);
  return typeof value === "string" ? value : undefined;
}

function profileValues(formData: FormData): Partial<Record<OrganizationProfileField, string>> {
  return Object.fromEntries(ORGANIZATION_PROFILE_FIELDS.map((field) => [field, text(formData, field) ?? ""]));
}

// ---------------------------------------------------------------------------
// Organization creation and profile
// ---------------------------------------------------------------------------

const requestIdSchema = z.uuid();

export async function createOrganizationAction(_previous: OrganizationFormState, formData: FormData): Promise<OrganizationFormState> {
  const user = await getAuthenticatedUser();
  if (!user) {
    redirect("/login?next=/onboarding");
  }

  const values = profileValues(formData);
  const requestId = requestIdSchema.safeParse(text(formData, "requestId"));
  if (!requestId.success) {
    return { status: "error", message: "This form has expired. Reload the page and try again.", values };
  }
  const parsed = organizationProfileSchema.safeParse(values);
  if (!parsed.success) {
    return { status: "error", fieldErrors: fieldErrors(parsed.error, ORGANIZATION_PROFILE_FIELDS), values };
  }

  // Creator identity, Owner role and "unverified" status are all decided by the
  // database from auth.uid(); the client cannot supply them. The request id makes
  // a double submission or retry return the organization created the first time.
  const supabase = await createSupabaseServerClient();
  const { data: organizationId, error } = await supabase.rpc("create_organization_idempotent", {
    p_request_id: requestId.data,
    p_name: parsed.data.name,
    p_legal_name: parsed.data.legalName,
    p_country_code: parsed.data.countryCode,
    p_registration_number: parsed.data.registrationNumber,
  });
  if (error || !organizationId) {
    return { status: "error", message: organizationErrorMessage(error), values };
  }

  revalidatePath("/", "layout");
  redirect(`/org/${organizationId}?created=1`);
}

export async function updateOrganizationProfileAction(_previous: OrganizationFormState, formData: FormData): Promise<OrganizationFormState> {
  const values = profileValues(formData);
  const auth = await authorizeOrganizationAction(text(formData, "organizationId"), "organization.editIdentity");
  if (!auth.ok) {
    return { status: "error", message: auth.error.message, values };
  }
  const parsed = organizationProfileSchema.safeParse(values);
  if (!parsed.success) {
    return { status: "error", fieldErrors: fieldErrors(parsed.error, ORGANIZATION_PROFILE_FIELDS), values };
  }

  // Column grants limit this to the four identity fields; the RLS policy limits it
  // to active Owners of this organization.
  const { data, error } = await auth.supabase
    .from("organizations")
    .update({
      name: parsed.data.name,
      legal_name: parsed.data.legalName ?? null,
      country_code: parsed.data.countryCode ?? null,
      registration_number: parsed.data.registrationNumber ?? null,
    })
    .eq("id", auth.organizationId)
    .select("id");
  if (error) {
    return { status: "error", message: organizationErrorMessage(error), values };
  }
  if (!data || data.length === 0) {
    return { status: "error", message: "The organization profile was not saved: you no longer have permission to edit it.", values };
  }

  revalidatePath("/", "layout");
  return { status: "saved", message: "Organization profile saved.", values };
}

// ---------------------------------------------------------------------------
// Invitations (Owner side)
// ---------------------------------------------------------------------------

export async function createInvitationAction(_previous: InvitationFormState, formData: FormData): Promise<InvitationFormState> {
  const values = { email: text(formData, "email") ?? "", role: text(formData, "role") ?? "" };
  const auth = await authorizeOrganizationAction(text(formData, "organizationId"), "members.invite");
  if (!auth.ok) {
    return { status: "error", message: auth.error.message, values };
  }
  const parsed = invitationSchema.safeParse({
    organizationId: auth.organizationId,
    email: values.email,
    role: values.role,
    confirmOwner: text(formData, "confirmOwner") === "on",
  });
  if (!parsed.success) {
    return { status: "error", fieldErrors: fieldErrors(parsed.error, INVITATION_FIELDS), values };
  }

  const { data, error } = await auth.supabase.rpc("create_organization_invitation", {
    p_organization_id: auth.organizationId,
    p_email: parsed.data.email,
    p_role: parsed.data.role,
    p_confirm_owner: parsed.data.confirmOwner,
  });
  const created = data?.[0];
  if (error || !created) {
    return { status: "error", message: organizationErrorMessage(error), values };
  }

  revalidatePath(`/org/${auth.organizationId}/members`);
  return {
    status: "created",
    values: { email: "", role: parsed.data.role },
    invitation: {
      id: created.invitation_id,
      token: created.invitation_token,
      email: parsed.data.email,
      role: parsed.data.role,
      expiresAt: created.invitation_expires_at,
    },
  };
}

export async function revokeInvitationAction(_previous: ActionResultState, formData: FormData): Promise<ActionResultState> {
  const auth = await authorizeOrganizationAction(text(formData, "organizationId"), "members.invite");
  if (!auth.ok) {
    return { status: "error", message: auth.error.message };
  }
  const invitationId = z.uuid().safeParse(text(formData, "invitationId"));
  if (!invitationId.success) {
    return { status: "error", message: "Invitation not found." };
  }
  const { error } = await auth.supabase.rpc("revoke_organization_invitation", { p_invitation_id: invitationId.data });
  if (error) {
    return { status: "error", message: organizationErrorMessage(error) };
  }
  revalidatePath(`/org/${auth.organizationId}/members`);
  return { status: "success", message: "Invitation revoked. Its link no longer works." };
}

// ---------------------------------------------------------------------------
// Membership administration (Owner side)
// ---------------------------------------------------------------------------

export async function updateMemberAction(_previous: ActionResultState, formData: FormData): Promise<ActionResultState> {
  const auth = await authorizeOrganizationAction(text(formData, "organizationId"), "members.manage");
  if (!auth.ok) {
    return { status: "error", message: auth.error.message };
  }
  const parsed = memberActionSchema.safeParse({
    intent: text(formData, "intent"),
    organizationId: auth.organizationId,
    membershipId: text(formData, "membershipId"),
    role: text(formData, "role"),
    confirmOwner: text(formData, "confirmOwner") === "on",
  });
  if (!parsed.success) {
    const message = parsed.error.issues.find((issue) => issue.path[0] === "confirmOwner")?.message;
    return { status: "error", message: message ?? "That change is not valid. Refresh the page and try again." };
  }
  const action = parsed.data;

  const { data: target, error: targetError } = await auth.supabase
    .from("organization_members")
    .select("user_id")
    .eq("id", action.membershipId)
    .eq("organization_id", auth.organizationId)
    .maybeSingle();
  if (targetError) {
    return { status: "error", message: organizationErrorMessage(targetError) };
  }
  if (!target) {
    return { status: "error", message: "Member not found in this organization." };
  }

  // Each change applies only from the state the Owner saw, so a stale page cannot
  // (for example) reactivate someone who was removed in the meantime.
  type MembershipStatus = "active" | "suspended" | "removed";
  let patch: { role?: OrgRole; status?: MembershipStatus };
  let from: MembershipStatus[];
  let done: string;
  switch (action.intent) {
    case "change_role":
      patch = { role: action.role };
      from = ["active"];
      done = `Role changed to ${ORGANIZATION_ROLE_LABELS[action.role]}.`;
      break;
    case "suspend":
      patch = { status: "suspended" };
      from = ["active"];
      done = "Member suspended. They can no longer open this workspace.";
      break;
    case "reactivate":
      patch = { status: "active" };
      from = ["suspended"];
      done = "Member reactivated.";
      break;
    case "remove":
      patch = { status: "removed" };
      from = ["active", "suspended"];
      done = "Member removed. They can rejoin only through a new invitation.";
      break;
  }

  const { data: updated, error } = await auth.supabase
    .from("organization_members")
    .update(patch)
    .eq("id", action.membershipId)
    .eq("organization_id", auth.organizationId)
    .in("status", from)
    .select("id");
  if (error) {
    return { status: "error", message: organizationErrorMessage(error) };
  }
  if (!updated || updated.length === 0) {
    return { status: "error", message: "This member changed since the page loaded. Refresh the page and try again." };
  }

  if (target.user_id === auth.user.id) {
    // The Owner changed their own membership; their access may have changed too.
    revalidatePath("/", "layout");
    redirect(action.intent === "change_role" ? `/org/${auth.organizationId}` : "/account");
  }

  revalidatePath(`/org/${auth.organizationId}`, "layout");
  return { status: "success", message: done };
}

// ---------------------------------------------------------------------------
// Invitations (invitee side)
// ---------------------------------------------------------------------------

export async function previewInvitationAction(token: string): Promise<InvitationPreview> {
  const user = await getAuthenticatedUser();
  if (!user) {
    return { status: "signed_out" };
  }
  const parsed = invitationTokenSchema.safeParse(token);
  if (!parsed.success) {
    return { status: "invalid" };
  }
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("preview_organization_invitation", { p_token: parsed.data });
  const row = data?.[0];
  if (error || !row) {
    return { status: "error" };
  }
  const known: InvitationPreviewStatus[] = [
    "not_found",
    "email_unverified",
    "email_mismatch",
    "revoked",
    "accepted",
    "expired",
    "organization_unavailable",
    "already_member",
    "pending",
  ];
  const status = known.find((value) => value === row.invitation_status) ?? "error";
  return {
    status,
    organizationId: row.organization_id ?? undefined,
    organizationName: row.organization_name ?? undefined,
    role: row.invited_role ?? undefined,
    expiresAt: row.invitation_expires_at ?? undefined,
  };
}

export async function acceptInvitationAction(_previous: AcceptInvitationState, formData: FormData): Promise<AcceptInvitationState> {
  const user = await getAuthenticatedUser();
  if (!user) {
    return { status: "error", message: "Your session has ended. Sign in again, then reopen the invitation link." };
  }
  const token = invitationTokenSchema.safeParse(text(formData, "token"));
  if (!token.success) {
    return { status: "error", message: organizationErrorMessage({ code: "TA001" }) };
  }

  // The database derives the user from the session and checks the verified email
  // stored by Supabase Auth; nothing about the user is taken from the request.
  const supabase = await createSupabaseServerClient();
  const { data: organizationId, error } = await supabase.rpc("accept_organization_invitation", { p_token: token.data });
  if (error || !organizationId) {
    return { status: "error", message: organizationErrorMessage(error) };
  }

  revalidatePath("/", "layout");
  redirect(`/org/${organizationId}?joined=1`);
}
