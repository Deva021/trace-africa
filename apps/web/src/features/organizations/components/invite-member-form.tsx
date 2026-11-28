"use client";

import * as React from "react";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form-fields";
import { FormAlert } from "@/features/auth/components/auth-field";
import type { OrgRole } from "@/lib/types/domain";
import { createInvitationAction, type InvitationFormState } from "../actions";
import { ORGANIZATION_ROLE_DESCRIPTIONS, ORGANIZATION_ROLE_LABELS } from "../permissions";
import { fieldErrors, INVITATION_FIELDS, invitationSchema, type InvitationField } from "../schemas";
import { InvitationLinkPanel } from "./invitation-link-panel";

const ROLE_CHOICES: readonly OrgRole[] = ["viewer", "editor", "owner"];
const initialState: InvitationFormState = { status: "idle" };

export function InviteMemberForm({ organizationId }: { organizationId: string }) {
  const [state, formAction, pending] = useActionState(createInvitationAction, initialState);
  const [role, setRole] = React.useState<OrgRole>("viewer");
  const [clientErrors, setClientErrors] = React.useState<Partial<Record<InvitationField, string>> | null>(null);
  const errors = clientErrors ?? state.fieldErrors ?? {};

  return (
    <div className="space-y-4">
      {state.status === "created" && state.invitation ? <InvitationLinkPanel invitation={state.invitation} /> : null}
      {state.status === "error" && state.message ? <FormAlert tone="error">{state.message}</FormAlert> : null}

      <form
        action={formAction}
        noValidate
        className="space-y-4"
        onSubmit={(event) => {
          const data = new FormData(event.currentTarget);
          const parsed = invitationSchema.safeParse({
            organizationId,
            email: data.get("email"),
            role: data.get("role"),
            confirmOwner: data.get("confirmOwner") === "on",
          });
          if (!parsed.success) {
            event.preventDefault();
            setClientErrors(fieldErrors(parsed.error, INVITATION_FIELDS));
          } else {
            setClientErrors(null);
          }
        }}
      >
        <input type="hidden" name="organizationId" value={organizationId} />
        <Field id="invite-email" label="Email address" required error={errors.email} hint="They must sign in with this exact address to accept.">
          <Input
            id="invite-email"
            name="email"
            type="email"
            autoComplete="off"
            defaultValue={state.values?.email}
            maxLength={254}
            required
            hasError={Boolean(errors.email)}
            aria-describedby={errors.email ? "invite-email-error" : "invite-email-hint"}
          />
        </Field>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-[#102325]">Role</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {ROLE_CHOICES.map((choice) => (
              <label
                key={choice}
                className="flex cursor-pointer gap-2 rounded-lg border border-[#dce4e0] bg-white p-3 text-sm has-[:checked]:border-[#0d6e52] has-[:checked]:bg-[#ebf7f2]"
              >
                <input
                  type="radio"
                  name="role"
                  value={choice}
                  checked={role === choice}
                  onChange={() => setRole(choice)}
                  className="mt-0.5 accent-[#0d6e52]"
                />
                <span>
                  <span className="block font-semibold text-[#102325]">{ORGANIZATION_ROLE_LABELS[choice]}</span>
                  <span className="block text-xs text-[#4a5d5e]">{ORGANIZATION_ROLE_DESCRIPTIONS[choice]}</span>
                </span>
              </label>
            ))}
          </div>
          {errors.role ? (
            <p role="alert" className="text-xs font-medium text-[#dc2626]">
              {errors.role}
            </p>
          ) : null}
        </fieldset>

        {role === "owner" ? (
          <div className="rounded-lg border border-[#f3d9a4] bg-[#fef7e6] p-3 text-sm text-[#7a4a10]">
            <label className="flex gap-2">
              <input type="checkbox" name="confirmOwner" className="mt-0.5 accent-[#b45309]" aria-describedby="invite-owner-warning" />
              <span id="invite-owner-warning">
                I confirm this person should get <strong>full Owner control</strong>: they will be able to manage members,
                invitations, roles and the organization profile, including other Owners.
              </span>
            </label>
            {errors.confirmOwner ? (
              <p role="alert" className="mt-2 text-xs font-medium text-[#dc2626]">
                {errors.confirmOwner}
              </p>
            ) : null}
          </div>
        ) : null}

        <Button type="submit" loading={pending} disabled={pending}>
          {pending ? "Creating invitation…" : "Create invitation link"}
        </Button>
      </form>
    </div>
  );
}
