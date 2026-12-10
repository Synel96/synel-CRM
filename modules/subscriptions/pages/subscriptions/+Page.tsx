import { PlusIcon } from "lucide-react";
import { useState } from "react";
import { usePageContext } from "vike-react/usePageContext";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { DataTable, type Column } from "@/components/crm/DataTable";
import { CrmPage, accentButton } from "@/components/crm/Page";
import { useUrlTarget } from "@/components/crm/useUrlTarget";
import { t } from "@/src/crm/i18n";
import { matchesQuery } from "@/src/crm/operations";
import { st } from "../../i18n";
import { isPaid, isRunning, periodOf } from "../../logic";
import { clientLabel, feeLabel } from "../../format";
import { ADDON_ID, type Subscription } from "../../types";
import { isAddonActive } from "@/src/crm/addon-registry";
import { useSubscriptions } from "../../useSubscriptions";
import {
  SubscriptionDetail,
  SubscriptionDialog,
  type SubscriptionTarget,
} from "../../components/SubscriptionSheet";
import {
  StatusBadge,
  SubscriptionsDashboardWidget,
  ThisPeriodCheckbox,
} from "../../components/Widgets";

type Filter = "" | "active" | "unpaid";

export default function Page() {
  const { data, subs } = useSubscriptions();
  const { urlParsed } = usePageContext();
  const [target, setTarget] = useUrlTarget<SubscriptionTarget>({
    prefill: ["contactId", "companyId"],
  });
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>(
    ["active", "unpaid"].includes(urlParsed.search.filter ?? "")
      ? (urlParsed.search.filter as Filter)
      : ""
  );
  const today = new Date();

  if (target?.mode === "edit" && isAddonActive(ADDON_ID)) {
    return <SubscriptionDetail id={target.id} onBack={() => setTarget(null)} />;
  }

  const rows = subs.subscriptions
    .filter((s) => {
      if (filter === "active") return isRunning(s, today);
      if (filter === "unpaid")
        return (
          isRunning(s, today) &&
          (s.billing === "once" || (typeof s.fee === "number" && s.fee > 0)) &&
          !isPaid(s, periodOf(s.billing, today))
        );
      return true;
    })
    .filter((s) => matchesQuery(query, s.name, clientLabel(data, s)))
    .sort(
      (a, b) =>
        clientLabel(data, a).localeCompare(clientLabel(data, b)) || a.name.localeCompare(b.name)
    );

  const columns: Column<Subscription>[] = [
    {
      key: "name",
      header: st("name"),
      // Mobilon az ügyfél a név alatt látszik, hogy a „fizetve” pipa kiférjen.
      cell: (s) => (
        <>
          {s.name}
          <span className="text-muted-foreground block text-xs md:hidden">
            {clientLabel(data, s)}
          </span>
        </>
      ),
    },
    {
      key: "client",
      header: st("client"),
      hideOnMobile: true,
      cell: (s) => clientLabel(data, s) || "—",
    },
    {
      key: "fee",
      header: st("fee"),
      cell: (s) => <span className="tabular-nums">{feeLabel(s)}</span>,
    },
    { key: "paid", header: st("thisPeriod"), cell: (s) => <ThisPeriodCheckbox item={s} /> },
    {
      key: "status",
      header: st("status"),
      hideOnMobile: true,
      cell: (s) => <StatusBadge item={s} />,
    },
  ];

  return (
    <CrmPage
      enabled={isAddonActive(ADDON_ID)}
      title={st("nav.subscriptions")}
      actions={
        <Button className={accentButton} onClick={() => setTarget({ mode: "new" })}>
          <PlusIcon /> {t("common.new")}
        </Button>
      }
    >
      <SubscriptionsDashboardWidget />
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("common.search")}
          aria-label={t("common.search")}
          className="sm:max-w-xs"
        />
        <NativeSelect
          value={filter}
          onChange={(e) => setFilter(e.target.value as Filter)}
          aria-label={st("status")}
          className="sm:w-auto"
        >
          <option value="">{st("all")}</option>
          <option value="active">{st("activeOnly")}</option>
          <option value="unpaid">{st("unpaidOnly")}</option>
        </NativeSelect>
      </div>
      <DataTable
        rows={rows}
        columns={columns}
        rowLabel={(s) => s.name}
        filtered={query !== "" || filter !== ""}
        onOpen={(s) => setTarget({ mode: "edit", id: s.id })}
      />
      <SubscriptionDialog
        target={target}
        onClose={() => setTarget(null)}
        onCreated={(id) => setTarget({ mode: "edit", id })}
      />
    </CrmPage>
  );
}
