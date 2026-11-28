"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";
import { ADMIN_NAV_ITEMS } from "@/lib/config/navigation";
import { Badge } from "@/components/ui/badge";

export interface AdminShellProps {
  children: React.ReactNode;
}

/** Strictly isolated Platform Admin shell with privileged-audit mode banner. */
export function AdminShell({ children }: AdminShellProps) {
  const pathname = usePathname();
  const [navOpen, setNavOpen] = React.useState(false);

  return (
    <div className="flex min-h-screen flex-col bg-[#f4f6f5] text-[#102325]">
      <div className="bg-[#102325] px-4 py-2 text-xs text-white sm:px-6">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
          <span className="font-semibold tracking-wide text-[#4ade80]">
            TRACEAFRICA PLATFORM ADMIN · PRIVILEGED AUDIT MODE
          </span>
          <span className="text-[#cbd5e1]">
            Isolated from tenant workspaces · All decisions are audited
          </span>
        </div>
      </div>

      <header className="border-b border-[#dce4e0] bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-expanded={navOpen}
              aria-controls="admin-sidebar"
              onClick={() => setNavOpen((prev) => !prev)}
              className="inline-flex h-9 items-center rounded-lg border border-[#dce4e0] bg-white px-3 text-xs font-medium text-[#102325] lg:hidden"
            >
              {navOpen ? "Close" : "Admin Menu"}
            </button>
            <Link
              href="/admin"
              className="text-base font-bold tracking-tight text-[#102325]"
            >
              Platform Administration
            </Link>
            <Badge variant="ochre">Privileged Surface</Badge>
          </div>

          <Link
            href="/"
            className="rounded-lg border border-[#dce4e0] bg-white px-3 py-1.5 text-xs font-medium text-[#102325] hover:bg-[#f2f5f3]"
          >
            Exit to Public Site
          </Link>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-7xl flex-1">
        <aside
          id="admin-sidebar"
          aria-label="Platform admin navigation"
          className={cn(
            "w-64 shrink-0 border-r border-[#dce4e0] bg-white px-4 py-5",
            navOpen ? "block" : "hidden lg:block",
          )}
        >
          <p className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#546869]">
            Governance & Attestation
          </p>
          <nav className="mt-3 space-y-1">
            {ADMIN_NAV_ITEMS.map((item) => {
              const active = pathname === item.href;
              if (item.disabled) {
                return (
                  <span
                    key={item.id}
                    aria-disabled="true"
                    className="flex items-center justify-between rounded-lg px-3 py-2 text-sm text-[#7c8e8f]"
                  >
                    <span>{item.label}</span>
                    <span className="text-[10px] uppercase tracking-wide text-[#94a3b8]">
                      T1.5+
                    </span>
                  </span>
                );
              }
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  onClick={() => setNavOpen(false)}
                  className={cn(
                    "block rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                    active
                      ? "bg-[#102325] text-white"
                      : "text-[#36494a] hover:bg-[#f2f5f3]",
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </aside>

        <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
