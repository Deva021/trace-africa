"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/form-fields";
import { FormAlert } from "@/features/auth/components/auth-field";
import { appendCorrection } from "./actions";

export function CorrectionForm({ organizationId, batchId }: { organizationId: string; batchId: string }) {
  const [state, action, pending] = React.useActionState(appendCorrection, null);
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="batchId" value={batchId} />
      <Field id="c-name" label="Corrected name"><Input id="c-name" name="name" maxLength={200} /></Field>
      <Field id="c-region" label="Corrected origin region"><Input id="c-region" name="origin_region" maxLength={200} /></Field>
      <Field id="c-locality" label="Corrected origin locality"><Input id="c-locality" name="origin_locality" maxLength={200} /></Field>
      <Field id="c-notes" label="Corrected notes"><Input id="c-notes" name="notes" maxLength={4000} /></Field>
      <Field id="c-reason" label="Reason for correction" required className="sm:col-span-2">
        <Textarea id="c-reason" name="reason" required minLength={5} maxLength={2000} rows={2} />
      </Field>
      <p className="text-xs text-[#546869] sm:col-span-2">Quantities, units and identity can never be corrected; they are part of the permanent on-chain commitment.</p>
      <div className="sm:col-span-2"><Button type="submit" disabled={pending}>{pending ? "Saving…" : "Append correction"}</Button></div>
      {state ? <div className="sm:col-span-2"><FormAlert tone={state.ok ? "success" : "error"}>{state.message}</FormAlert></div> : null}
    </form>
  );
}
