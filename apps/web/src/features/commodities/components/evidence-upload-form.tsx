"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form-fields";
import { FormAlert } from "@/features/auth/components/auth-field";
import { uploadEvidenceAction, type EvidenceActionState } from "../actions";
import { EVIDENCE_DOCUMENT_TYPE_LABELS, EVIDENCE_DOCUMENT_TYPES } from "../catalog";
import { EVIDENCE_ACCEPT, EVIDENCE_EXTENSIONS, EVIDENCE_MAX_BYTES } from "../evidence";

type Props = {
  organizationId: string;
  batchId: string;
  sources: { id: string; name: string }[];
};

/**
 * Attaches one private file to a draft lot. Files go to the private lot-evidence
 * bucket through a Server Action; the result is shown only after the server has
 * both stored the file and recorded it.
 */
export function EvidenceUploadForm({ organizationId, batchId, sources }: Props) {
  const [state, setState] = React.useState<EvidenceActionState>({ status: "idle" });
  const [pending, startTransition] = React.useTransition();
  const formRef = React.useRef<HTMLFormElement>(null);

  return (
    <form
      ref={formRef}
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const file = data.get("file");
        if (!(file instanceof File) || file.size === 0) {
          setState({ status: "error", message: "Choose a file to upload." });
          return;
        }
        if (file.size > EVIDENCE_MAX_BYTES) {
          setState({ status: "error", message: "The file is larger than 10 MB." });
          return;
        }
        if (file.type && !(file.type in EVIDENCE_EXTENSIONS)) {
          setState({ status: "error", message: "Only PDF, JPEG, PNG and WebP files can be attached." });
          return;
        }
        setState({ status: "idle" });
        startTransition(async () => {
          try {
            const result = await uploadEvidenceAction(data);
            setState(result);
            if (result.status === "success") formRef.current?.reset();
          } catch {
            setState({ status: "error", message: "The upload was interrupted, so nothing was attached. Check your connection and try again." });
          }
        });
      }}
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="batchId" value={batchId} />

      {state.status === "error" && state.message ? <FormAlert tone="error">{state.message}</FormAlert> : null}
      {state.status === "success" && state.message ? <FormAlert tone="success">{state.message}</FormAlert> : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="evidence-file" label="File" required hint="PDF, JPEG, PNG or WebP, up to 10 MB.">
          <Input id="evidence-file" name="file" type="file" accept={EVIDENCE_ACCEPT} required className="h-auto py-1.5" />
        </Field>
        <Field id="evidence-type" label="Document type" required>
          <Select id="evidence-type" name="documentType" defaultValue="">
            <option value="" disabled>
              Choose…
            </option>
            {EVIDENCE_DOCUMENT_TYPES.map((type) => (
              <option key={type} value={type}>
                {EVIDENCE_DOCUMENT_TYPE_LABELS[type]}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {sources.length > 0 ? (
        <Field id="evidence-source" label="Relates to declared source" hint="Optional.">
          <Select id="evidence-source" name="sourceDeclarationId" defaultValue="">
            <option value="">The whole lot</option>
            {sources.map((source) => (
              <option key={source.id} value={source.id}>
                {source.name}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
      <Field id="evidence-description" label="Description" hint="Optional, up to 1000 characters.">
        <Textarea id="evidence-description" name="description" maxLength={1000} className="min-h-16" />
      </Field>
      <Button type="submit" loading={pending} disabled={pending}>
        {pending ? "Uploading…" : "Attach evidence"}
      </Button>
    </form>
  );
}
