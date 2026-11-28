"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import type { OrgRole } from "@/lib/types/domain";
import {
  createInvitationAction,
  revokeInvitationAction,
  type ActionResultState,
  type InvitationFormState,
} from "../actions";
import { InvitationLinkPanel } from "./invitation-link-panel";

const idle: ActionResultState = { status: "idle" };
const idleInvite: InvitationFormState = { status: "idle" };

export function RevokeInvitationButton({ organizationId, invitationId }: { organizationId: string; invitationId: string }) {
  const [state, formAction, pending] = useActionState(revokeInvitationAction, idle);
  return (
    <form action={formAction} className="inline-flex flex-col items-end gap-1">
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="invitationId" value={invitationId} />
      <Button type="submit" variant="outline" size="sm" loading={pending} disabled={pending}>
        Revoke
      </Button>
      {state.status === "error" ? (
        <span role="alert" className="text-xs text-[#b91c1c]">
          {state.message}
        </span>
      ) : null}
    </form>
  );
}

/**
 * Issues a fresh invitation for the same email and role (superseding any open
 * one). Owner invitations are not renewed here because they need the explicit
 * confirmation in the main invite form.
 */
export function RenewInvitationButton({ organizationId, email, role }: { organizationId: string; email: string; role: OrgRole }) {
  const [state, formAction, pending] = useActionState(createInvitationAction, idleInvite);
  if (state.status === "created" && state.invitation) {
    return <InvitationLinkPanel invitation={state.invitation} />;
  }
  return (
    <form action={formAction} className="inline-flex flex-col items-end gap-1">
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="email" value={email} />
      <input type="hidden" name="role" value={role} />
      <Button type="submit" variant="outline" size="sm" loading={pending} disabled={pending}>
        New link
      </Button>
      {state.status === "error" ? (
        <span role="alert" className="text-xs text-[#b91c1c]">
          {state.message ?? "Could not create a new invitation."}
        </span>
      ) : null}
    </form>
  );
}
