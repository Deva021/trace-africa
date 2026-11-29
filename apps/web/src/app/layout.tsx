import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  subsets: ["latin"],
  variable: "--font-geist-sans",
  display: "swap",
});

const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
  display: "swap",
});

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
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable}`}>
      <body className="min-h-screen bg-[#F7F3E9] font-sans text-[#202725] antialiased selection:bg-[#143D32] selection:text-[#F7F3E9]">
        {children}
      </body>
    </html>
  );
}
