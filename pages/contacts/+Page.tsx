import { PlusIcon } from "lucide-react";
import { useState } from "react";
import crmConfig from "@/crm.config";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { ActivityLog } from "@/components/crm/ActivityLog";
import { ContactActions } from "@/components/crm/ContactActions";
import { DataTable, type Column } from "@/components/crm/DataTable";
import { EntityDetail, EntityDialog, type SheetTarget } from "@/components/crm/EntitySheet";
import { useUrlTarget } from "@/components/crm/useUrlTarget";

import { CrmPage, accentButton } from "@/components/crm/Page";
import { customColumns } from "@/components/crm/customColumns";
import { activeAddons } from "@/src/crm/addon-registry";
import { t } from "@/src/crm/i18n";
import { contactName, matchesQuery } from "@/src/crm/operations";
import { contactStats } from "@/src/crm/recordStats";
import { useCrm } from "@/src/crm/store";
import type { Contact } from "@/src/crm/types";

export default function Page() {
  const { data } = useCrm();
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState("");
  // Szűrő a listában is látható választós egyedi mezőkre (pl. ügyfél típusa).
  const selectFilters = crmConfig.customFields.contact.filter(
    (f) => f.type === "select" && f.showInList && f.options?.length
  );
  const [custom, setCustom] = useState<Record<string, string>>({});
  const [target, setTarget] = useUrlTarget<SheetTarget>({ prefill: ["companyId"] });
  const companyName = (id: string | null) => data.companies.find((c) => c.id === id)?.name ?? "";
  const name = (c: Contact) => contactName(c, crmConfig.locale);

  if (target?.mode === "edit") {
    return (
      <EntityDetail
        entity="contact"
        collection="contacts"
        id={target.id}
        backHref="/contacts"
        backLabel={t("nav.contacts")}
        title={name}
        meta={(c) => [c.jobTitle, companyName(c.companyId)].filter(Boolean).join(" · ")}
        stats={(c) => contactStats(data, crmConfig, c.id)}
        onDeleted={() => setTarget(null)}
      >
        {(c) => (
          <>
            {activeAddons().map((a) =>
              a.ContactPanel ? <a.ContactPanel key={a.id} contactId={c.id} /> : null
            )}
            <ActivityLog related={{ type: "contact", id: c.id }} />
          </>
        )}
      </EntityDetail>
    );
  }

  const rows = data.contacts
    .filter((c) => (tag ? c.tags.includes(tag) : true))
    .filter((c) => Object.entries(custom).every(([k, v]) => !v || c.custom[k] === v))
    .filter((c) => matchesQuery(query, name(c), c.email, c.phone, companyName(c.companyId)))
    .sort((a, b) => name(a).localeCompare(name(b), crmConfig.locale));

  const columns: Column<Contact>[] = [
    { key: "name", header: t("field.name"), cell: name },
    ...(crmConfig.modules.companies
      ? [
          {
            key: "company",
            header: t("field.company"),
            cell: (c: Contact) => companyName(c.companyId),
          },
        ]
      : []),
    { key: "email", header: t("field.email"), cell: (c) => c.email, hideOnMobile: true },
    { key: "phone", header: t("field.phone"), cell: (c) => c.phone, hideOnMobile: true },
    ...customColumns<Contact>(crmConfig.customFields.contact),
    {
      key: "tags",
      header: t("field.tags"),
      hideOnMobile: true,
      cell: (c) => (
        <span className="flex flex-wrap gap-1">
          {c.tags.map((x) => (
            <Badge key={x} variant="accent">
              {x}
            </Badge>
          ))}
        </span>
      ),
    },
    {
      key: "actions",
      header: t("contact.actions"),
      className: "w-0 text-right",
      cell: (c: Contact) => (
        <ContactActions phone={c.phone} email={c.email} compact className="justify-end" />
      ),
    },
  ];

  return (
    <CrmPage
      title={t("nav.contacts")}
      actions={
        <Button className={accentButton} onClick={() => setTarget({ mode: "new" })}>
          <PlusIcon /> {t("common.new")}
        </Button>
      }
    >
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("common.search")}
          aria-label={t("common.search")}
          className="sm:max-w-xs"
        />
        {crmConfig.contactTags.length > 0 && (
          <NativeSelect
            value={tag}
            onChange={(e) => setTag(e.target.value)}
            aria-label={t("field.tags")}
            className="sm:w-48"
          >
            <option value="">{t("field.tags")}: —</option>
            {crmConfig.contactTags.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </NativeSelect>
        )}
        {selectFilters.map((f) => (
          <NativeSelect
            key={f.key}
            value={custom[f.key] ?? ""}
            onChange={(e) => setCustom((prev) => ({ ...prev, [f.key]: e.target.value }))}
            aria-label={f.label}
            className="sm:w-48"
          >
            <option value="">{f.label}: —</option>
            {f.options!.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </NativeSelect>
        ))}
      </div>

      <DataTable
        rows={rows}
        columns={columns}
        rowLabel={name}
        filtered={query !== "" || tag !== "" || Object.values(custom).some(Boolean)}
        onOpen={(c) => setTarget({ mode: "edit", id: c.id })}
      />

      <EntityDialog
        entity="contact"
        collection="contacts"
        target={target}
        onClose={() => setTarget(null)}
        onCreated={(id) => setTarget({ mode: "edit", id })}
        title={() => `${t("common.new")}: ${t("nav.contacts").toLowerCase()}`}
      />
    </CrmPage>
  );
}
