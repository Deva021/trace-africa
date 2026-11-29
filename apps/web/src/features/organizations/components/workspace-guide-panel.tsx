import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { GuideAction, GuideStep } from "../workspace-guide";

/** "Needs your attention" inbox + setup checklist shown at the top of the workspace. */
export function WorkspaceGuidePanel({
  steps,
  actions,
  setupComplete,
}: {
  steps: GuideStep[];
  actions: GuideAction[];
  setupComplete: boolean;
}) {
  const doneCount = steps.filter((s) => s.done).length;
  const next = steps.find((s) => !s.done);
  if (setupComplete && actions.length === 0) return null;

  return (
    <div className={actions.length > 0 && !setupComplete ? "grid gap-6 lg:grid-cols-2" : "grid gap-6"}>
      {actions.length > 0 ? (
        <Card className="border-[#C4965A]/60">
          <CardHeader>
            <CardTitle>Needs your attention ({actions.length})</CardTitle>
            <CardDescription>Partners are waiting on your organization for these.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-[#EAE4D5]">
              {actions.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#202725]">{a.title}</p>
                    <p className="text-xs text-[#4F5A56]">{a.detail}</p>
                  </div>
                  <Link href={a.href} className={buttonVariants({ size: "sm" })}>
                    Open
                  </Link>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      {!setupComplete ? (
        <Card>
          <CardHeader>
            <CardTitle>Get started · {doneCount} of {steps.length} done</CardTitle>
            <CardDescription>Follow these in order. Each step unlocks the next.</CardDescription>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#EFE9DA]" aria-hidden="true">
              <div className="h-full rounded-full bg-[#143D32]" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
            </div>
          </CardHeader>
          <CardContent>
            <ol className="space-y-2">
              {steps.map((s, i) => {
                const isNext = s.id === next?.id;
                return (
                  <li
                    key={s.id}
                    className={
                      isNext
                        ? "flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#143D32]/30 bg-[#F7F3E9] p-3"
                        : "flex items-start gap-3 px-3 py-1.5"
                    }
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <span
                        aria-hidden="true"
                        className={
                          s.done
                            ? "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#143D32] text-[11px] text-white"
                            : "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[#DDD5C3] font-mono text-[10px] text-[#4F5A56]"
                        }
                      >
                        {s.done ? "✓" : i + 1}
                      </span>
                      <div className="min-w-0">
                        <p className={s.done ? "text-sm text-[#4F5A56] line-through decoration-[#DDD5C3]" : "text-sm font-semibold text-[#202725]"}>
                          {s.title}
                          <span className="sr-only">{s.done ? " (done)" : " (to do)"}</span>
                        </p>
                        {isNext ? <p className="text-xs text-[#4F5A56]">{s.detail}</p> : null}
                      </div>
                    </div>
                    {isNext ? (
                      <Link href={s.href} className={buttonVariants({ size: "sm" })}>
                        Start
                      </Link>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
