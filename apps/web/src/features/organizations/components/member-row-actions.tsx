"use client";

import * as React from "react";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Select } from "@/components/ui/form-fields";
import type { OrgRole } from "@/lib/types/domain";
import { updateMemberAction, type ActionResultState } from "../actions";
import { ORGANIZATION_ROLE_LABELS } from "../permissions";

const idle: ActionResultState = { status: "idle" };
const ROLES: readonly OrgRole[] = ["owner", "editor", "viewer"];

type MemberRowActionsProps = {
  organizationId: string;
  membershipId: string;
  memberLabel: string;
  role: OrgRole;
  status: "active" | "suspended";
  isSelf: boolean;
};

/**
 * Owner controls for one membership. Each control posts to updateMemberAction,
 * which re-authorizes the caller as an Owner of this organization; PostgreSQL
 * additionally enforces the last-active-Owner rule and immutable identities.
 */
export function MemberRowActions({ organizationId, membershipId, memberLabel, role, status, isSelf }: MemberRowActionsProps) {
  const [state, formAction, pending] = useActionState(updateMemberAction, idle);
  const [nextRole, setNextRole] = React.useState<OrgRole>(role);
  const [confirmRemove, setConfirmRemove] = React.useState(false);
  const roleSelectId = React.useId();

  const hidden = (
    <>
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="membershipId" value={membershipId} />
    </>
  );

  return (
    <div className="flex flex-col items-start gap-2 lg:items-end">
      <div className="flex flex-wrap items-center gap-2">
        {status === "active" ? (
          <form action={formAction} className="flex flex-wrap items-center gap-2">
            {hidden}
            <input type="hidden" name="intent" value="change_role" />
            <label htmlFor={roleSelectId} className="sr-only">
              Role for {memberLabel}
            </label>
            <Select
              id={roleSelectId}
              name="role"
              value={nextRole}
              onChange={(event) => setNextRole(event.target.value as OrgRole)}
              className="h-8 w-auto py-0 text-xs"
            >
              {ROLES.map((choice) => (
                <option key={choice} value={choice}>
                  {ORGANIZATION_ROLE_LABELS[choice]}
                </option>
              ))}
            </Select>
            {nextRole === "owner" && role !== "owner" ? (
              <label className="flex items-center gap-1.5 text-xs text-[#7a4a10]">
                <input type="checkbox" name="confirmOwner" required className="accent-[#b45309]" />
                Grant full Owner control
              </label>
            ) : null}
            <Button type="submit" variant="outline" size="sm" disabled={pending || nextRole === role} loading={pending}>
              Save role
            </Button>
          </form>
        ) : null}

        <form action={formAction}>
          {hidden}
          <input type="hidden" name="intent" value={status === "active" ? "suspend" : "reactivate"} />
          <Button type="submit" variant="ghost" size="sm" disabled={pending}>
            {status === "active" ? "Suspend" : "Reactivate"}
          </Button>
        </form>

        <Button variant="ghost" size="sm" className="text-[#b91c1c]" disabled={pending} onClick={() => setConfirmRemove(true)}>
          Remove
        </Button>
      </div>

      {isSelf && status === "active" ? (
        <p className="text-xs text-[#7a4a10]">This is you. Changing your own role or status can remove your access.</p>
      ) : null}
      <p aria-live="polite" className={state.status === "error" ? "text-xs text-[#b91c1c]" : "text-xs text-[#0b5a43]"}>
        {state.status !== "idle" ? state.message : ""}
      </p>

      <Dialog
        open={confirmRemove}
        onClose={() => setConfirmRemove(false)}
        title={isSelf ? "Leave this organization?" : `Remove ${memberLabel}?`}
        description={
          isSelf
            ? "You will lose access to this workspace immediately. You can only rejoin through a new invitation from an Owner."
            : "They will lose access immediately. They can only rejoin through a new invitation."
        }
      >
        <form action={formAction} className="flex justify-end gap-2" onSubmit={() => setConfirmRemove(false)}>
          {hidden}
          <input type="hidden" name="intent" value="remove" />
          <Button variant="outline" onClick={() => setConfirmRemove(false)}>
            Cancel
          </Button>
          <Button type="submit" variant="danger">
            {isSelf ? "Leave organization" : "Remove member"}
          </Button>
        </form>
      </Dialog>
    </div>
  );
}
