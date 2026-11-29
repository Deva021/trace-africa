"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form-fields";
import { FormAlert } from "@/features/auth/components/auth-field";
import { submitBankPayment } from "@/features/payments/actions";

export function BankPaymentForm(props: { organizationId: string; saleId: string; fee: { amountMinor: number; currency: string; beneficiary: string } }) {
  const [state, action, pending] = React.useActionState(submitBankPayment, null);
  return (
    <form action={action} className="grid gap-3 rounded-lg border border-[#DDD5C3] bg-[#F7F3E9] p-3 sm:grid-cols-2">
      <input type="hidden" name="organizationId" value={props.organizationId} />
      <input type="hidden" name="saleId" value={props.saleId} />
      <p className="text-xs text-[#4F5A56] sm:col-span-2">
        <strong>Two separate payments.</strong> (1) Pay the seller by bank transfer and upload the receipt. (2) Pay the
        platform verification fee of{" "}
        <strong>{(props.fee.amountMinor / 100).toFixed(2)} {props.fee.currency}</strong> to {props.fee.beneficiary} using the fee
        reference shown after submission. Admin review starts only after the fee is confirmed.
      </p>
      <Field id={`ben-${props.saleId}`} label="Seller beneficiary (as on receipt)" required>
        <Input id={`ben-${props.saleId}`} name="sellerBeneficiary" required maxLength={200} />
      </Field>
      <Field id={`ref-${props.saleId}`} label="Your bank payment reference" required>
        <Input id={`ref-${props.saleId}`} name="sellerPaymentReference" required maxLength={120} />
      </Field>
      <Field id={`rcpt-${props.saleId}`} label="Receipt (PDF/PNG/JPEG, private)" required className="sm:col-span-2">
        <Input id={`rcpt-${props.saleId}`} name="receipt" type="file" accept="application/pdf,image/png,image/jpeg" required />
      </Field>
      <div className="sm:col-span-2">
        <Button type="submit" size="sm" disabled={pending}>{pending ? "Uploading…" : "Submit bank payment evidence"}</Button>
      </div>
      {state ? <div className="sm:col-span-2"><FormAlert tone={state.ok ? "success" : "error"}>{state.message}</FormAlert></div> : null}
    </form>
  );
}
