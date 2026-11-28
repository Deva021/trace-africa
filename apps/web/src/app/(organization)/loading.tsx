import { LoadingState } from "@/components/ui/states";

export default function OrganizationLoading() {
  return (
    <LoadingState
      title="Loading organization workspace"
      description="Validating tenant membership, role permissions, and wallet binding."
      rows={4}
    />
  );
}
