"use client";

import * as React from "react";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { deleteEvidenceAction, type EvidenceActionState } from "../actions";

const idle: EvidenceActionState = { status: "idle" };

export function DeleteEvidenceButton({ organizationId, evidenceId, filename }: { organizationId: string; evidenceId: string; filename: string }) {
  const [state, formAction, pending] = useActionState(deleteEvidenceAction, idle);
  const [open, setOpen] = React.useState(false);
  return (
    <div className="flex flex-col items-end gap-1">
      <Button variant="ghost" size="sm" className="text-[#b91c1c]" disabled={pending} onClick={() => setOpen(true)}>
        Remove
      </Button>
      {state.status !== "idle" ? (
        <span role={state.status === "error" ? "alert" : "status"} className={state.status === "error" ? "text-xs text-[#b91c1c]" : "text-xs text-[#0b5a43]"}>
          {state.message}
        </span>
      ) : null}
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Remove this evidence?"
        description={`"${filename}" will be detached from this draft lot and its private file deleted.`}
      >
        <form action={formAction} onSubmit={() => setOpen(false)} className="flex justify-end gap-2">
          <input type="hidden" name="organizationId" value={organizationId} />
          <input type="hidden" name="evidenceId" value={evidenceId} />
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button type="submit" variant="danger">
            Remove evidence
          </Button>
        </form>
      </Dialog>
    </div>
  );
}
