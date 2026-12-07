import { AgencyMaidCard } from "@/components/agency-profile/agency-maid-card";
import type { AgencyMaidPreview } from "@/lib/agency-detail";

export function AvailableMaids({
  maids,
  authenticated,
}: {
  maids: AgencyMaidPreview[];
  authenticated: boolean;
}) {
  if (maids.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        This agency has not published maid profiles yet. Ask the agency about
        current availability.
      </p>
    );
  }
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {maids.map((maid) => (
        <AgencyMaidCard key={maid.id} maid={maid} authenticated={authenticated} />
      ))}
    </div>
  );
}