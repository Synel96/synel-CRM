import { PlusIcon } from "lucide-react";
import { useState } from "react";
import crmConfig from "@/crm.config";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CrmPage, EmptyState, accentButton } from "@/components/crm/Page";
import { isAddonActive } from "@/src/crm/addon-registry";
import { navLabel, t } from "@/src/crm/i18n";
import { contactName, matchesQuery } from "@/src/crm/operations";
import { ViewingList } from "../../components/ViewingList";
import { ViewingDetail, ViewingDialog, type ViewingTarget } from "../../components/ViewingSheet";
import { useUrlTarget } from "@/components/crm/useUrlTarget";
import { rt, type ReKey } from "../../i18n";
import { viewingGroups } from "../../logic";
import { ADDON_ID, type Viewing } from "../../types";
import { useRealEstate } from "../../useRealEstate";

const GROUPS = ["pending", "today", "upcoming", "past"] as const;

export default function Page() {
  const { data, re } = useRealEstate();
  const [target, setTarget] = useUrlTarget<ViewingTarget>({ prefill: ["propertyId", "contactId"] });
  const [query, setQuery] = useState("");

  if (target?.mode === "edit" && isAddonActive(ADDON_ID)) {
    return <ViewingDetail id={target.id} onBack={() => setTarget(null)} />;
  }

  const label = (v: Viewing) => {
    const c = data.contacts.find((x) => x.id === v.contactId);
    const p = re.properties.find((x) => x.id === v.propertyId);
    return [
      c ? contactName(c, crmConfig.locale) : "",
      p?.title ?? "",
      p?.ownId ?? "",
      p?.city ?? "",
    ];
  };
  const rows = re.viewings.filter((v) => matchesQuery(query, ...label(v)));
  const groups = viewingGroups(rows);

  return (
    <CrmPage
      title={navLabel("viewings", rt("nav.viewings"))}
      enabled={isAddonActive(ADDON_ID)}
      actions={
        <Button className={accentButton} onClick={() => setTarget({ mode: "new" })}>
          <PlusIcon /> {t("common.new")}
        </Button>
      }
    >
      <Input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t("common.search")}
        aria-label={t("common.search")}
        className="sm:max-w-xs"
      />

      {rows.length === 0 ? (
        <EmptyState>{query ? t("common.noResults") : rt("viewings.none")}</EmptyState>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {GROUPS.filter((g) => groups[g].length > 0).map((g) => (
            <section key={g} className="bg-card flex flex-col gap-2 rounded-xl border p-4">
              <h2 className="text-sm font-semibold">
                {rt(`viewings.${g}` as ReKey)}{" "}
                <span className="text-muted-foreground font-normal">({groups[g].length})</span>
              </h2>
              <ViewingList
                viewings={groups[g]}
                show="both"
                onOpen={(v) => setTarget({ mode: "edit", id: v.id })}
              />
            </section>
          ))}
        </div>
      )}

      <ViewingDialog
        target={target}
        onClose={() => setTarget(null)}
        onCreated={(id) => setTarget({ mode: "edit", id })}
      />
    </CrmPage>
  );
}
