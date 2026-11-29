"use client";

import * as React from "react";
import Link from "next/link";
import { PUBLIC_NAV_ITEMS } from "@/lib/config/navigation";
import { BrandLogo } from "@/components/shared/brand-logo";
import { buttonVariants } from "@/components/ui/button";
import { SignOutButton } from "@/features/auth/components/sign-out-button";

export interface PublicShellProps {
  children: React.ReactNode;
  user?: { email: string | null } | null;
}

/**
 * Responsive public shell inspired by crisp editorial SaaS architecture:
 * sticky frosted Cream navbar, vertical hairline grid rails with diagonal-hatched
 * gutters, and a Deep Teal multi-column footer.
 */
export function PublicShell({ children, user = null }: PublicShellProps) {
  const [menuOpen, setMenuOpen] = React.useState(false);

  return (
    <div className="flex min-h-screen flex-col bg-[#F7F3E9] text-[#202725]">
      <header className="sticky top-0 z-40 border-b border-[#DDD5C3] bg-[#F7F3E9]/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1240px] items-center justify-between gap-4 border-x border-[#DDD5C3] px-4 py-3.5 sm:px-6 lg:px-8">
          <Link
            href="/"
            className="shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#143D32]"
          >
            <BrandLogo surface="light" size="md" />
          </Link>

          <nav aria-label="Public navigation" className="hidden items-center gap-7 lg:flex">
            {PUBLIC_NAV_ITEMS.map((item) => (
              <Link
                key={item.id}
                href={item.href}
                className="whitespace-nowrap text-sm font-medium text-[#4F5A56] transition-colors duration-150 hover:text-[#143D32]"
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-2.5">
            {user ? (
              <div className="hidden items-center gap-2.5 sm:flex">
                <Link
                  href="/account"
                  className="inline-flex max-w-[180px] truncate rounded-md border border-[#B6D4C9] bg-[#EAF4EF] px-3 py-2 text-xs font-medium text-[#143D32] transition-colors hover:bg-[#DCECE4]"
                  title={user.email ?? "Account"}
                >
                  {user.email ?? "Account"}
                </Link>
                <SignOutButton />
              </div>
            ) : (
              <div className="hidden items-center gap-2.5 sm:flex">
                <Link
                  href="/login"
                  className={buttonVariants({
                    variant: "outline",
                    size: "sm",
                    className: "h-9 px-3.5",
                  })}
                >
                  Sign in
                </Link>
                <Link
                  href="/register"
                  className={buttonVariants({
                    variant: "primary",
                    size: "sm",
                    className:
                      "h-9 px-3.5 font-mono text-[11px] uppercase tracking-[0.08em]",
                  })}
                >
                  Get Started
                </Link>
              </div>
            )}

            <button
              type="button"
              aria-expanded={menuOpen}
              aria-controls="public-mobile-nav"
              aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
              onClick={() => setMenuOpen((prev) => !prev)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-[#DDD5C3] bg-[#FCFBF7] text-[#202725] transition-colors hover:bg-[#EFE9DA] lg:hidden"
            >
              {menuOpen ? (
                <svg className="h-4 w-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
                  <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" strokeLinecap="round" />
                </svg>
              ) : (
                <svg className="h-4 w-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
                  <path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11" strokeLinecap="round" />
                </svg>
              )}
            </button>
          </div>
        </div>

        {/* Mobile & tablet navigation drawer */}
        {menuOpen ? (
          <nav
            id="public-mobile-nav"
            aria-label="Mobile public navigation"
            className="border-t border-[#DDD5C3] bg-[#FCFBF7] px-4 py-4 lg:hidden"
          >
            <ul className="flex flex-col gap-1">
              {PUBLIC_NAV_ITEMS.map((item) => (
                <li key={item.id}>
                  <Link
                    href={item.href}
                    onClick={() => setMenuOpen(false)}
                    className="flex min-h-[44px] items-center rounded-md px-3 text-sm font-medium text-[#202725] transition-colors hover:bg-[#EFE9DA]"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
              {user ? (
                <li className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#EAE4D5] pt-3">
                  <Link
                    href="/account"
                    onClick={() => setMenuOpen(false)}
                    className="flex min-h-[40px] flex-1 items-center truncate rounded-md border border-[#B6D4C9] bg-[#EAF4EF] px-3 text-xs font-medium text-[#143D32]"
                  >
                    {user.email ?? "Account"}
                  </Link>
                  <SignOutButton className="min-h-[40px] px-4 text-xs" />
                </li>
              ) : (
                <li className="mt-2 grid grid-cols-2 gap-2.5 border-t border-[#EAE4D5] pt-3">
                  <Link
                    href="/login"
                    onClick={() => setMenuOpen(false)}
                    className={buttonVariants({
                      variant: "outline",
                      className: "min-h-[44px] w-full",
                    })}
                  >
                    Sign in
                  </Link>
                  <Link
                    href="/register"
                    onClick={() => setMenuOpen(false)}
                    className={buttonVariants({
                      variant: "primary",
                      className:
                        "min-h-[44px] w-full font-mono text-xs uppercase tracking-[0.06em]",
                    })}
                  >
                    Get Started
                  </Link>
                </li>
              )}
            </ul>
          </nav>
        ) : null}
      </header>

      {/* Architectural ruler tick strip beneath header */}
      <div className="border-b border-[#DDD5C3] bg-[#FCFBF7]">
        <div className="mx-auto flex h-3.5 max-w-[1240px] border-x border-[#DDD5C3]">
          <div aria-hidden="true" className="w-2.5 shrink-0 border-r border-[#DDD5C3] ta-hatch-rail sm:w-4 lg:w-5" />
          <div aria-hidden="true" className="flex-1 ta-ruler-band" />
          <div aria-hidden="true" className="w-2.5 shrink-0 border-l border-[#DDD5C3] ta-hatch-rail sm:w-4 lg:w-5" />
        </div>
      </div>

      {/* Main content framed inside architectural vertical hairline rails */}
      <div className="mx-auto flex w-full max-w-[1240px] flex-1 border-x border-[#DDD5C3] bg-[#F7F3E9]">
        <div aria-hidden="true" className="w-2.5 shrink-0 border-r border-[#DDD5C3] ta-hatch-rail sm:w-4 lg:w-5" />
        <main className="min-w-0 flex-1">{children}</main>
        <div aria-hidden="true" className="w-2.5 shrink-0 border-l border-[#DDD5C3] ta-hatch-rail sm:w-4 lg:w-5" />
      </div>

      {/* Contained editorial footer bounded strictly inside the 1240px vertical rails */}
      <div className="border-t border-[#DDD5C3] bg-[#FCFBF7]">
        <div className="mx-auto flex h-3.5 max-w-[1240px] border-x border-[#DDD5C3]">
          <div aria-hidden="true" className="w-2.5 shrink-0 border-r border-[#DDD5C3] ta-hatch-rail sm:w-4 lg:w-5" />
          <div aria-hidden="true" className="flex-1 ta-ruler-band" />
          <div aria-hidden="true" className="w-2.5 shrink-0 border-l border-[#DDD5C3] ta-hatch-rail sm:w-4 lg:w-5" />
        </div>
      </div>

      <footer className="border-t border-[#DDD5C3] bg-[#F7F3E9]">
        <div className="mx-auto flex w-full max-w-[1240px] border-x border-[#DDD5C3]">
          <div aria-hidden="true" className="w-2.5 shrink-0 border-r border-[#DDD5C3] ta-hatch-rail sm:w-4 lg:w-5" />
          <div className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
            <div className="overflow-hidden rounded-2xl border border-[#234A4E] bg-[#143033] px-6 py-10 text-[#F7F3E9] sm:px-8 lg:px-10 lg:py-12">
              <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-12">
                <div className="space-y-4 lg:col-span-6">
                  <Link href="/" className="inline-block">
                    <BrandLogo surface="dark" size="md" showTagline />
                  </Link>
                  <p className="max-w-md text-sm leading-relaxed text-[#F7F3E9]/75">
                    Multi-tenant commodity traceability for African exports. Source lot integrity,
                    two-input transformations, bilateral custody handoffs, and consumer QR passports.
                  </p>
                  <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#C4965A]">
                    MIT Open Source · Solana Devnet · Supabase RLS
                  </p>
                </div>

                <div className="space-y-3 lg:col-span-3">
                  <p className="font-mono text-[11px] font-medium uppercase tracking-[0.1em] text-[#C4965A]">
                    Platform
                  </p>
                  <ul className="space-y-2.5 text-sm text-[#F7F3E9]/80">
                    <li>
                      <Link href="/#architecture" className="transition-colors hover:text-[#F7F3E9]">
                        Hybrid Architecture
                      </Link>
                    </li>
                    <li>
                      <Link href="/#workflow" className="transition-colors hover:text-[#F7F3E9]">
                        Three-Step Workflow
                      </Link>
                    </li>
                    <li>
                      <Link href="/#commodities" className="transition-colors hover:text-[#F7F3E9]">
                        Commodity Templates
                      </Link>
                    </li>
                    <li>
                      <Link href="/#faq" className="transition-colors hover:text-[#F7F3E9]">
                        Verification FAQ
                      </Link>
                    </li>
                  </ul>
                </div>

                <div className="space-y-3 lg:col-span-3">
                  <p className="font-mono text-[11px] font-medium uppercase tracking-[0.1em] text-[#C4965A]">
                    Access
                  </p>
                  <ul className="space-y-2.5 text-sm text-[#F7F3E9]/80">
                    <li>
                      <Link href="/login" className="transition-colors hover:text-[#F7F3E9]">
                        Sign in
                      </Link>
                    </li>
                    <li>
                      <Link href="/register" className="transition-colors hover:text-[#F7F3E9]">
                        Create account
                      </Link>
                    </li>
                    <li>
                      <Link href="/account" className="transition-colors hover:text-[#F7F3E9]">
                        Organization Portal
                      </Link>
                    </li>
                    <li>
                      <Link href="/api/health" className="transition-colors hover:text-[#F7F3E9]">
                        System Health
                      </Link>
                    </li>
                  </ul>
                </div>
              </div>

              <div className="mt-10 flex flex-col justify-between gap-3 border-t border-[#234A4E] pt-6 text-xs text-[#F7F3E9]/65 sm:flex-row sm:items-center">
                <p>
                  TraceAfrica · Verifiable origin. Shared custody. Trusted trade.
                </p>
                <p>
                  On-chain hashes prove record integrity; private evidence stays tenant-isolated.
                </p>
              </div>
            </div>
          </div>
          <div aria-hidden="true" className="w-2.5 shrink-0 border-l border-[#DDD5C3] ta-hatch-rail sm:w-4 lg:w-5" />
        </div>
      </footer>
    </div>
  );
}
