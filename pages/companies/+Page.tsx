import { PlusIcon } from "lucide-react";
import { useState } from "react";
import crmConfig from "@/crm.config";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ActivityLog } from "@/components/crm/ActivityLog";
import { ContactActions } from "@/components/crm/ContactActions";
import { DataTable, type Column } from "@/components/crm/DataTable";
import { EntityDetail, EntityDialog, type SheetTarget } from "@/components/crm/EntitySheet";
import { newRecordHref, recordHref, useUrlTarget } from "@/components/crm/useUrlTarget";

import { CrmPage, accentButton } from "@/components/crm/Page";
import { customColumns } from "@/components/crm/customColumns";
import { formatMoney, t } from "@/src/crm/i18n";
import { contactName, matchesQuery } from "@/src/crm/operations";
import { activeAddons } from "@/src/crm/addon-registry";
import { companyStats } from "@/src/crm/recordStats";
import { useCrm } from "@/src/crm/store";
import type { Company } from "@/src/crm/types";

export default function Page() {
  const { data } = useCrm();
  const [query, setQuery] = useState("");
  const [target, setTarget] = useUrlTarget<SheetTarget>();

  const rows = data.companies
    .filter((c) => matchesQuery(query, c.name, c.industry, c.email, c.address))
    .sort((a, b) => a.name.localeCompare(b.name, crmConfig.locale));

  const contactsOf = (id: string) => data.contacts.filter((c) => c.companyId === id);
  const dealsOf = (id: string) => data.deals.filter((d) => d.companyId === id);

  if (target?.mode === "edit" && crmConfig.modules.companies) {
    return (
      <EntityDetail
        entity="company"
        collection="companies"
        id={target.id}
        backHref="/companies"
        backLabel={t("nav.companies")}
        title={(c) => c.name}
        meta={(c) => [c.industry, c.address].filter(Boolean).join(" · ")}
        stats={(c) => companyStats(data, crmConfig, c.id)}
        onDeleted={() => setTarget(null)}
      >
        {(company) => (
          <>
            <RelatedList
              title={t("nav.contacts")}
              items={contactsOf(company.id).map((c) => ({
                id: c.id,
                label: contactName(c, crmConfig.locale),
                meta: c.jobTitle,
                href: recordHref("/contacts", c.id),
              }))}
              addLabel={`${t("common.new")}: ${t("nav.contacts").toLowerCase()}`}
              addHref={newRecordHref("/contacts", { companyId: company.id })}
            />
            {crmConfig.modules.deals && (
              <RelatedList
                title={t("nav.deals")}
                items={dealsOf(company.id).map((d) => ({
                  id: d.id,
                  label: d.title,
                  meta: formatMoney(d.value),
                  href: recordHref("/deals", d.id),
                }))}
                addLabel={`${t("common.new")}: ${t("nav.deals").toLowerCase()}`}
                addHref={newRecordHref("/deals", { companyId: company.id })}
              />
            )}
            {activeAddons().map((a) =>
              a.CompanyPanel ? <a.CompanyPanel key={a.id} companyId={company.id} /> : null
            )}
            <ActivityLog related={{ type: "company", id: company.id }} />
          </>
        )}
      </EntityDetail>
    );
  }

  const columns: Column<Company>[] = [
    { key: "name", header: t("field.name"), cell: (c) => c.name },
    { key: "industry", header: t("field.industry"), cell: (c) => c.industry, hideOnMobile: true },
    { key: "phone", header: t("field.phone"), cell: (c) => c.phone, hideOnMobile: true },
    ...customColumns<Company>(crmConfig.customFields.company),
    { key: "contacts", header: t("nav.contacts"), cell: (c) => contactsOf(c.id).length },
    ...(crmConfig.modules.deals
      ? [{ key: "deals", header: t("nav.deals"), cell: (c: Company) => dealsOf(c.id).length }]
      : []),
    {
      key: "actions",
      header: t("contact.actions"),
      className: "w-0 text-right",
      cell: (c: Company) => (
        <ContactActions phone={c.phone} email={c.email} compact className="justify-end" />
      ),
    },
  ];

  return (
    <CrmPage
      title={t("nav.companies")}
      enabled={crmConfig.modules.companies}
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
      <DataTable
        rows={rows}
        columns={columns}
        rowLabel={(c) => c.name}
        filtered={query !== ""}
        onOpen={(c) => setTarget({ mode: "edit", id: c.id })}
      />
      <EntityDialog
        entity="company"
        collection="companies"
        target={target}
        onClose={() => setTarget(null)}
        onCreated={(id) => setTarget({ mode: "edit", id })}
        title={() => `${t("common.new")}: ${t("nav.companies").toLowerCase()}`}
      />
    </CrmPage>
  );
}

/** A céghez tartozó rekordok: kattintásra megnyílnak, és újat is fel lehet venni (a cég előre kitöltve). */
function RelatedList({
  title,
  items,
  addLabel,
  addHref,
}: {
  title: string;
  items: { id: string; label: string; meta: string; href: string }[];
  addLabel: string;
  addHref: string;
}) {
  return (
    <section className="flex flex-col gap-2 border-t pt-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold">
          {title} <span className="text-muted-foreground font-normal">({items.length})</span>
        </h3>
        <Button asChild variant="outline" size="sm">
          <a href={addHref} aria-label={addLabel} title={addLabel}>
            <PlusIcon /> {t("common.new")}
          </a>
        </Button>
      </div>
      {items.length > 0 && (
        <ul className="flex flex-col divide-y text-sm">
          {items.map((i) => (
            <li key={i.id}>
              <a
                href={i.href}
                className="hover:bg-muted/60 -mx-2 flex justify-between gap-3 rounded-lg px-2 py-1.5"
              >
                <span className="hover:text-(--crm-accent)">{i.label}</span>
                <span className="text-muted-foreground">{i.meta}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
