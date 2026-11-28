import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "TraceAfrica | Verifiable Product Journeys",
  description: "Traceability infrastructure for African supply chains.",
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
