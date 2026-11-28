import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "TraceAfrica | Verifiable Origin & Shared Custody",
    template: "%s | TraceAfrica",
  },
  description:
    "Multi-tenant commodity traceability for African exports with Solana-backed lineage, custody handoffs, and public product passports.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#f7f9f8] text-[#102325] antialiased">
        {children}
      </body>
    </html>
  );
}
