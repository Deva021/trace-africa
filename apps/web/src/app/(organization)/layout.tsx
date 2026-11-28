import { OrganizationShell } from "@/components/layouts/organization-shell";

export default function OrganizationLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return <OrganizationShell>{children}</OrganizationShell>;
}
