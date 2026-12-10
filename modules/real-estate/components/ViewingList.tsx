import { CheckIcon } from "lucide-react";
import crmConfig from "@/crm.config";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDateTime, t } from "@/src/crm/i18n";
import { contactName } from "@/src/crm/operations";
import { rt } from "../i18n";
import { needsFeedback, saveViewing } from "../logic";
import type { Viewing, ViewingStatus } from "../types";
import { useRealEstate } from "../useRealEstate";

const STATUS_VARIANT: Record<ViewingStatus, "accent" | "success" | "outline" | "default"> = {
  scheduled: "accent",
  done: "success",
  cancelled: "outline",
  no_show: "outline",
};

export function ViewingBadge({ viewing }: { viewing: Viewing }) {
  if (needsFeedback(viewing)) {
    return <Badge variant="default">{rt("viewings.pending")}</Badge>;
  }
  return <Badge variant={STATUS_VARIANT[viewing.status]}>{rt(`viewing.${viewing.status}`)}</Badge>;
}

type Props = {
  viewings: Viewing[];
  /** Mit mutasson a sor fő szövegeként: az ingatlant vagy az érdeklődőt (vagy mindkettőt). */
  show: "property" | "contact" | "both";
  onOpen: (v: Viewing) => void;
};

/** Megtekintések tömör listája (ingatlan-, kapcsolat-panelben és az oldalon). */
export function ViewingList({ viewings, show, onOpen }: Props) {
  const { data, re, update } = useRealEstate();
  const contact = (v: Viewing) => {
    const c = data.contacts.find((x) => x.id === v.contactId);
    return c ? contactName(c, crmConfig.locale) : t("common.none");
  };
  const property = (v: Viewing) =>
    re.properties.find((p) => p.id === v.propertyId)?.title ?? t("common.none");
  const main = (v: Viewing) => (show === "property" ? property(v) : contact(v));

  return (
    <ul className="divide-y text-sm">
      {viewings.map((v) => (
        <li key={v.id} className="flex items-center justify-between gap-3 py-1.5">
          <button
            type="button"
            onClick={() => onOpen(v)}
            className="min-w-0 flex-1 text-left hover:underline"
          >
            <span className="block truncate">{main(v)}</span>
            <span className="text-muted-foreground block truncate text-xs">
              {formatDateTime(v.at)}
              {show === "both" ? ` · ${property(v)}` : ""}
              {v.feedback ? ` · ${rt(`feedback.${v.feedback}`)}` : ""}
            </span>
          </button>
          <span className="flex shrink-0 items-center gap-1">
            {needsFeedback(v) && (
              <Button
                variant="ghost"
                size="icon"
                className="size-7"
                title={rt("viewings.markDone")}
                aria-label={rt("viewings.markDone")}
                onClick={() => update((d) => saveViewing(d, { ...v, status: "done" }, v.id))}
              >
                <CheckIcon className="size-4" />
              </Button>
            )}
            <ViewingBadge viewing={v} />
          </span>
        </li>
      ))}
    </ul>
  );
}
