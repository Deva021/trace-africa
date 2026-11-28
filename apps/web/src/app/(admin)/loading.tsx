import { LoadingState } from "@/components/ui/states";

export default function AdminLoading() {
  return (
    <LoadingState
      title="Loading platform administration"
      description="Checking dedicated platform administrator authorization and audit log access."
      rows={4}
    />
  );
}
