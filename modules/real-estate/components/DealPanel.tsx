import crmConfig from "@/crm.config";
import { NativeSelect } from "@/components/ui/input";
import type { Id } from "@/src/crm/types";
import { formatPrice } from "../format";
import { rt } from "../i18n";
import { linkDeal, propertyOfDeal, shortAddress, syncPropertyFromDeal } from "../logic";
import { reservedStages } from "../settings";
import { useRealEstate } from "../useRealEstate";
import { StatusBadge } from "./PropertyCard";

/** Panel az üzlet szerkesztőjében: melyik ingatlanhoz tartozik az ügylet. */
export function DealPropertyPanel({ dealId }: { dealId: Id }) {
  const { re, update } = useRealEstate();
  const linked = propertyOfDeal(re, dealId);
  const options = [...re.properties].sort((a, b) =>
    a.title.localeCompare(b.title, crmConfig.locale)
  );

  return (
    <section className="flex flex-col gap-2 border-t pt-4">
      <h3 className="text-sm font-semibold">{rt("deal.title")}</h3>
      <NativeSelect
        value={linked?.id ?? ""}
        aria-label={rt("deal.title")}
        onChange={(e) => {
          const propertyId = e.target.value || null;
          update((d, core) =>
            syncPropertyFromDeal(
              linkDeal(d, dealId, propertyId),
              core,
              dealId,
              crmConfig.pipeline,
              reservedStages()
            )
          );
        }}
      >
        <option value="">{rt("deal.choose")}</option>
        {options.map((p) => (
          <option key={p.id} value={p.id}>
            {p.title} ({p.ownId})
          </option>
        ))}
      </NativeSelect>
      {linked ? (
        <a
          href={`/properties?id=${encodeURIComponent(linked.id)}`}
          className="hover:bg-muted/50 flex items-center justify-between gap-3 rounded-lg border p-2 text-sm"
        >
          <span className="min-w-0">
            <span className="block truncate font-medium">{linked.title}</span>
            <span className="text-muted-foreground block truncate text-xs">
              {shortAddress(linked, false)} · {formatPrice(linked)}
            </span>
          </span>
          <StatusBadge status={linked.status} />
        </a>
      ) : (
        <p className="text-muted-foreground text-sm">{rt("deal.none")}</p>
      )}
      <p className="text-muted-foreground text-xs">{rt("deal.hint")}</p>
    </section>
  );
}
