import Link from "next/link";
import { BrandLogo } from "@/components/shared/brand-logo";
import { buttonVariants } from "@/components/ui/button";

export function SiteHeader() {
  return (
    <header className="border-b border-[#DDD5C3] bg-[#F7F3E9]/90 px-6 py-4 backdrop-blur-md">
      <nav className="mx-auto flex max-w-[1240px] items-center justify-between" aria-label="Main">
        <Link href="/">
          <BrandLogo surface="light" size="md" />
        </Link>
        <div className="flex items-center gap-3">
          <Link href="/login" className={buttonVariants({ variant: "outline", size: "sm" })}>
            Sign in
          </Link>
          <Link href="/register" className={buttonVariants({ variant: "primary", size: "sm" })}>
            Get Started
          </Link>
        </div>
      </nav>
    </header>
  );
}
