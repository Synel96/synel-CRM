import { PlusIcon } from "lucide-react";
import { useState } from "react";
import { usePageContext } from "vike-react/usePageContext";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { DataTable, type Column } from "@/components/crm/DataTable";
import { CrmPage, accentButton } from "@/components/crm/Page";
import { useUrlTarget } from "@/components/crm/useUrlTarget";
import { isPaid, isRunning, periodOf } from "@/src/crm/billing";
import { t } from "@/src/crm/i18n";
import { matchesQuery } from "@/src/crm/operations";
import { xt } from "../../i18n";
import { categories, payeeLabel } from "../../logic";
import { ADDON_ID, type Expense } from "../../types";
import { isAddonActive } from "@/src/crm/addon-registry";
import { useExpenses } from "../../useExpenses";
import { ExpenseDetail, ExpenseDialog, type ExpenseTarget } from "../../components/ExpenseSheet";
import {
  amountLabel,
  ExpensesDashboardWidget,
  StatusBadge,
  ThisPeriodCheckbox,
} from "../../components/Widgets";

type Filter = "" | "active" | "unpaid";

export default function Page() {
  const { data, expenses } = useExpenses();
  const { urlParsed } = usePageContext();
  const [target, setTarget] = useUrlTarget<ExpenseTarget>();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [filter, setFilter] = useState<Filter>(
    ["active", "unpaid"].includes(urlParsed.search.filter ?? "")
      ? (urlParsed.search.filter as Filter)
      : ""
  );
  const today = new Date();

  if (target?.mode === "edit" && isAddonActive(ADDON_ID)) {
    return <ExpenseDetail id={target.id} onBack={() => setTarget(null)} />;
  }

  const rows = expenses.expenses
    .filter((e) => {
      if (filter === "active") return isRunning(e, today);
      if (filter === "unpaid")
        return (
          isRunning(e, today) &&
          (e.billing === "once" || (typeof e.fee === "number" && e.fee > 0)) &&
          !isPaid(e, periodOf(e.billing, today))
        );
      return true;
    })
    .filter((e) => !category || e.category === category)
    .filter((e) => matchesQuery(query, e.name, payeeLabel(data, e), e.category))
    .sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));

  const columns: Column<Expense>[] = [
    { key: "name", header: xt("name"), cell: (e) => e.name },
    { key: "category", header: xt("category"), hideOnMobile: true, cell: (e) => e.category || "—" },
    {
      key: "payee",
      header: xt("payee"),
      hideOnMobile: true,
      cell: (e) => payeeLabel(data, e) || "—",
    },
    {
      key: "fee",
      header: xt("fee"),
      cell: (e) => <span className="tabular-nums">{amountLabel(e)}</span>,
    },
    { key: "paid", header: xt("paid"), cell: (e) => <ThisPeriodCheckbox item={e} /> },
    {
      key: "status",
      header: xt("status"),
      hideOnMobile: true,
      cell: (e) => <StatusBadge item={e} />,
    },
  ];

  return (
    <CrmPage
      enabled={isAddonActive(ADDON_ID)}
      title={xt("nav.expenses")}
      actions={
        <Button className={accentButton} onClick={() => setTarget({ mode: "new" })}>
          <PlusIcon /> {t("common.new")}
        </Button>
      }
    >
      <ExpensesDashboardWidget />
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
          aria-label={xt("status")}
          className="sm:w-auto"
        >
          <option value="">{xt("all")}</option>
          <option value="active">{xt("activeOnly")}</option>
          <option value="unpaid">{xt("unpaidOnly")}</option>
        </NativeSelect>
        <NativeSelect
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          aria-label={xt("category")}
          className="sm:w-auto"
        >
          <option value="">
            {xt("category")}: {xt("all").toLowerCase()}
          </option>
          {categories().map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </NativeSelect>
      </div>
      <DataTable
        rows={rows}
        columns={columns}
        rowLabel={(e) => e.name}
        filtered={query !== "" || filter !== "" || category !== ""}
        onOpen={(e) => setTarget({ mode: "edit", id: e.id })}
      />
      <ExpenseDialog
        target={target}
        onClose={() => setTarget(null)}
        onCreated={(id) => setTarget({ mode: "edit", id })}
      />
    </CrmPage>
  );
}
