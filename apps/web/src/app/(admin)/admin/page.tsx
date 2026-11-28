import { notFound } from "next/navigation";
export default function AdminPage() {
  // Never expose even a placeholder administration interface before auth/RLS.
  notFound();
}
