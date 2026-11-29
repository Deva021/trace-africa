"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";
import { ADMIN_NAV_ITEMS } from "@/lib/config/navigation";
import { BrandLogo } from "@/components/shared/brand-logo";
import { buttonVariants } from "@/components/ui/button";

export interface AdminShellProps {
  children: React.ReactNode;
  /** False for signed-out users and non-admins: the admin menu is not shown. */
  showNav?: boolean;
}

/** Strictly isolated Platform Admin shell with privileged-audit mode banner. */
export function AdminShell({ children, showNav = true }: AdminShellProps) {
  const pathname = usePathname();
  const [navOpen, setNavOpen] = React.useState(false);

  return (
    <div className="flex min-h-screen flex-col bg-[#F7F3E9] text-[#202725]">
      <div className="border-b border-[#234A4E] bg-[#143033] px-4 py-2 text-xs text-[#F7F3E9] sm:px-6">
        <div className="mx-auto flex w-full max-w-[1240px] flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 font-mono text-[11px] font-medium uppercase tracking-[0.09em]">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-[1px] bg-[#C4965A]" />
            <span>TraceAfrica Platform Admin · Privileged Audit Mode</span>
          </span>
          <span className="text-[#F7F3E9]/70">
            Isolated from tenant workspaces · Decisions recorded permanently
          </span>
        </div>
      </div>

      <header className="sticky top-0 z-30 border-b border-[#DDD5C3] bg-[#F7F3E9]/92 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-[1240px] flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            {showNav ? (
            <button
              type="button"
              aria-expanded={navOpen}
              aria-controls="admin-sidebar"
              onClick={() => setNavOpen((prev) => !prev)}
              className="inline-flex h-9 items-center gap-2 rounded-md border border-[#DDD5C3] bg-[#FCFBF7] px-3 text-xs font-medium text-[#202725] transition-colors hover:bg-[#EFE9DA] lg:hidden"
            >
              <span>{navOpen ? "Close" : "Admin Menu"}</span>
            </button>
            ) : null}
            <Link
              href="/admin"
              className="flex items-center gap-2.5 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#143D32]"
            >
              <BrandLogo surface="light" size="md" />
            </Link>
            <span aria-hidden="true" className="hidden text-[#C4965A] sm:inline">
              /
            </span>
            <span className="hidden font-mono text-[11px] uppercase tracking-[0.09em] text-[#8C6330] sm:inline">
              Governance
            </span>
          </div>

          <Link
            href="/"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Exit to Public Site
          </Link>
        </div>
      </header>

      <div className="flex flex-1">
        <div aria-hidden="true" className="ta-hatch-rail hidden flex-1 lg:block" />

        <div className="flex w-full max-w-[1240px] flex-col border-[#DDD5C3] lg:border-x">
          <div
            aria-hidden="true"
            className="ta-ruler-band h-3 w-full border-b border-[#DDD5C3] bg-[#FCFBF7]"
          />

          <div className="flex flex-1 flex-col lg:flex-row">
            {showNav ? (
            <aside
              id="admin-sidebar"
              aria-label="Platform admin navigation"
              className={cn(
                "w-full shrink-0 border-b border-[#DDD5C3] bg-[#FAF6EC] px-4 py-6 lg:w-64 lg:border-r lg:border-b-0",
                navOpen ? "block" : "hidden lg:block",
              )}
            >
          <div className="flex items-center gap-2 px-2.5">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-[1px] bg-[#C4965A]" />
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.1em] text-[#4F5A56]">
              Governance &amp; Attestation
            </p>
          </div>
          <nav className="mt-3 space-y-1">
            {ADMIN_NAV_ITEMS.map((item) => {
              const active =
                item.href === "/admin"
                  ? pathname === "/admin"
                  : pathname === item.href || pathname.startsWith(`${item.href}/`);

              if (item.disabled) {
                return (
                  <span
                    key={item.id}
                    aria-disabled="true"
                    className="flex min-h-[38px] items-center justify-between rounded-md px-3 py-2 text-sm text-[#858F8B]"
                  >
                    <span>{item.label}</span>
                    <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#9A9587]">
                      Planned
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
                    "flex min-h-[38px] items-center justify-between rounded-md px-3 py-2 text-sm font-medium transition-colors duration-150",
                    active
                      ? "bg-[#143033] text-[#F7F3E9] shadow-[0_1px_2px_rgba(20,48,51,0.18)]"
                      : "text-[#3C4643] hover:bg-[#EFE9DA] hover:text-[#202725]",
                  )}
                >
                  <span>{item.label}</span>
                  {active ? (
                    <span aria-hidden="true" className="h-1.5 w-1.5 rounded-[1px] bg-[#C4965A]" />
                  ) : null}
                </Link>
              );
            })}
          </nav>
        </aside>
            ) : null}

            <main className="min-w-0 flex-1 bg-[#F7F3E9] px-4 py-6 sm:px-6 sm:py-8 lg:px-10 lg:py-10">
              {children}
            </main>
          </div>
        </div>

        <div aria-hidden="true" className="ta-hatch-rail hidden flex-1 lg:block" />
      </div>
    </div>
  );
}
