"use client";

import * as React from "react";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/form-fields";
import { FormAlert } from "@/features/auth/components/auth-field";
import {
  createOrganizationAction,
  updateOrganizationProfileAction,
  type OrganizationFormState,
} from "../actions";
import type { CountryOptions } from "../countries";
import {
  fieldErrors,
  ORGANIZATION_PROFILE_FIELDS,
  organizationProfileSchema,
  type OrganizationProfileField,
} from "../schemas";

type ProfileValues = Partial<Record<OrganizationProfileField, string>>;

type OrganizationProfileFormProps =
  | { mode: "create"; requestId: string; countryOptions: CountryOptions; initialValues?: ProfileValues }
  | { mode: "edit"; organizationId: string; countryOptions: CountryOptions; initialValues: ProfileValues };

function describedBy(id: string, error?: string, hint?: boolean) {
  return error ? `${id}-error` : hint ? `${id}-hint` : undefined;
}

/**
 * Organization identity form used for onboarding (create) and the Owner-only
 * profile page (edit). Validation runs here for instant feedback and again in the
 * Server Action; the database CHECK constraints are the final authority.
 */
export function OrganizationProfileForm(props: OrganizationProfileFormProps) {
  const action = props.mode === "create" ? createOrganizationAction : updateOrganizationProfileAction;
  const initialState: OrganizationFormState = { status: "idle", values: props.initialValues };
  const [state, formAction, pending] = useActionState(action, initialState);
  const [clientErrors, setClientErrors] = React.useState<Partial<Record<OrganizationProfileField, string>> | null>(null);

  const errors = clientErrors ?? state.fieldErrors ?? {};
  const values = state.values ?? props.initialValues ?? {};
  const { africa, other } = props.countryOptions;

  return (
    <form
      action={formAction}
      noValidate
      className="space-y-5"
      onSubmit={(event) => {
        const data = Object.fromEntries(new FormData(event.currentTarget));
        const parsed = organizationProfileSchema.safeParse(data);
        if (!parsed.success) {
          event.preventDefault();
          setClientErrors(fieldErrors(parsed.error, ORGANIZATION_PROFILE_FIELDS));
        } else {
          setClientErrors(null);
        }
      }}
    >
      {props.mode === "create" ? (
        <input type="hidden" name="requestId" value={props.requestId} />
      ) : (
        <input type="hidden" name="organizationId" value={props.organizationId} />
      )}

      {state.status === "error" && state.message ? <FormAlert tone="error">{state.message}</FormAlert> : null}
      {state.status === "saved" && state.message ? <FormAlert tone="success">{state.message}</FormAlert> : null}

      <Field id="org-name" label="Organization name" required error={errors.name} hint="The name members and trading partners will see.">
        <Input
          id="org-name"
          name="name"
          defaultValue={values.name}
          required
          minLength={2}
          maxLength={200}
          autoComplete="organization"
          hasError={Boolean(errors.name)}
          aria-describedby={describedBy("org-name", errors.name, true)}
        />
      </Field>

      <Field id="org-legal-name" label="Legal name" error={errors.legalName} hint="Optional. The registered legal entity name, if different.">
        <Input
          id="org-legal-name"
          name="legalName"
          defaultValue={values.legalName}
          maxLength={300}
          hasError={Boolean(errors.legalName)}
          aria-describedby={describedBy("org-legal-name", errors.legalName, true)}
        />
      </Field>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="org-country" label="Country of registration" error={errors.countryCode} hint="Optional for now.">
          <Select
            id="org-country"
            name="countryCode"
            defaultValue={values.countryCode ?? ""}
            hasError={Boolean(errors.countryCode)}
            aria-describedby={describedBy("org-country", errors.countryCode, true)}
          >
            <option value="">Not specified</option>
            <optgroup label="Africa">
              {africa.map((country) => (
                <option key={country.code} value={country.code}>
                  {country.name}
                </option>
              ))}
            </optgroup>
            <optgroup label="Other countries">
              {other.map((country) => (
                <option key={country.code} value={country.code}>
                  {country.name}
                </option>
              ))}
            </optgroup>
          </Select>
        </Field>

        <Field
          id="org-registration"
          label="Business registration number"
          error={errors.registrationNumber}
          hint="Optional. Used later for platform verification."
        >
          <Input
            id="org-registration"
            name="registrationNumber"
            defaultValue={values.registrationNumber}
            maxLength={100}
            hasError={Boolean(errors.registrationNumber)}
            aria-describedby={describedBy("org-registration", errors.registrationNumber, true)}
          />
        </Field>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" loading={pending} disabled={pending}>
          {props.mode === "create"
            ? pending
              ? "Creating organization…"
              : "Create organization"
            : pending
              ? "Saving…"
              : "Save profile"}
        </Button>
        {props.mode === "create" ? (
          <p className="text-xs text-[#4F5A56]">You will become this organization&apos;s first Owner.</p>
        ) : null}
      </div>
    </form>
  );
}
