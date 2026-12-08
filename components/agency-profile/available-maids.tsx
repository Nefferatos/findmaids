import { MaidCard } from "@/components/maid-card";
import type { AgencyMaidPreview } from "@/lib/agency-detail";

export function AvailableMaids({ maids }: { maids: AgencyMaidPreview[] }) {
  if (maids.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        This agency has not published maid profiles yet. Ask the agency about
        current availability.
      </p>
    );
  }
  const previewMaids = maids.slice(0, 12);
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
      {previewMaids.map((maid) => (
        <MaidCard key={maid.id} maid={maid} hideAgency />
      ))}
    </div>
  );
}
