import { BuildingIcon, PlusIcon } from "lucide-react";
import { useState } from "react";
import { usePageContext } from "vike-react/usePageContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { DataTable, type Column } from "@/components/crm/DataTable";
import { CrmPage, accentButton } from "@/components/crm/Page";
import { navigate } from "vike/client/router";
import { recordHref, useUrlTarget } from "@/components/crm/useUrlTarget";
import { formatDate, t } from "@/src/crm/i18n";
import { matchesQuery } from "@/src/crm/operations";
import { Tabs } from "../../components/Editors";
import {
  DocumentDetail,
  DocumentDialog,
  type DocumentTarget,
} from "../../components/DocumentSheet";
import { ProviderSheet } from "../../components/ProviderSheet";
import { TemplateSheet, type TemplateTarget } from "../../components/TemplateSheet";
import { clientLabel, DocStatusBadge } from "../../components/Widgets";
import { dt } from "../../i18n";
import { allTemplates, type TemplateEntry } from "../../logic";
import { builtInTemplates } from "../../settings";
import { ADDON_ID, DOC_KINDS, type CrmDocument, type DocKind } from "../../types";
import { isAddonActive } from "@/src/crm/addon-registry";
import { useDocuments } from "../../useDocuments";

type View = "documents" | "templates";

export default function Page() {
  const { data, docs } = useDocuments();
  const { urlParsed } = usePageContext();
  const [view, setView] = useState<View>(
    urlParsed.search.tab === "templates" ? "templates" : "documents"
  );
  const [target, setTarget] = useUrlTarget<DocumentTarget>({
    prefill: ["companyId", "contactId", "dealId", "templateId"],
  });
  const [template, setTemplate] = useState<TemplateTarget | null>(null);
  const [providerOpen, setProviderOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<"" | DocKind>("");
  const templates = allTemplates(docs, builtInTemplates());

  if (target?.mode === "edit" && isAddonActive(ADDON_ID)) {
    return <DocumentDetail id={target.id} onBack={() => setTarget(null)} />;
  }

  const rows = docs.documents
    .filter((d) => !kind || d.kind === kind)
    .filter((d) => matchesQuery(query, d.name, clientLabel(data, d)))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));

  const columns: Column<CrmDocument>[] = [
    { key: "name", header: dt("name"), cell: (d) => d.name },
    {
      key: "client",
      header: dt("client"),
      hideOnMobile: true,
      cell: (d) => clientLabel(data, d) || "—",
    },
    { key: "kind", header: dt("kind"), hideOnMobile: true, cell: (d) => dt(`kind.${d.kind}`) },
    { key: "date", header: dt("date"), cell: (d) => formatDate(d.date) },
    { key: "status", header: dt("status"), cell: (d) => <DocStatusBadge status={d.status} /> },
  ];

  const templateColumns: Column<TemplateEntry>[] = [
    { key: "name", header: dt("name"), cell: (x) => x.name },
    { key: "kind", header: dt("kind"), cell: (x) => dt(`kind.${x.kind}`) },
    {
      key: "fields",
      header: dt("fields"),
      hideOnMobile: true,
      cell: (x) => <span className="tabular-nums">{x.fields.length}</span>,
    },
    {
      key: "source",
      header: "",
      cell: (x) =>
        x.builtIn ? (
          <Badge variant="outline">
            {dt("builtIn")}
            {x.modified ? ` · ${dt("modified")}` : ""}
          </Badge>
        ) : null,
    },
  ];

  return (
    <CrmPage
      enabled={isAddonActive(ADDON_ID)}
      title={dt("nav.documents")}
      actions={
        view === "documents" ? (
          <Button className={accentButton} onClick={() => setTarget({ mode: "new" })}>
            <PlusIcon /> {dt("newDocument")}
          </Button>
        ) : (
          <>
            <Button variant="outline" onClick={() => setProviderOpen(true)}>
              <BuildingIcon /> {dt("provider")}
            </Button>
            <Button className={accentButton} onClick={() => setTemplate({ mode: "new" })}>
              <PlusIcon /> {dt("newTemplate")}
            </Button>
          </>
        )
      }
    >
      <Tabs<View>
        value={view}
        onChange={setView}
        tabs={[
          { id: "documents", label: `${dt("documents")} (${docs.documents.length})` },
          { id: "templates", label: `${dt("templates")} (${templates.length})` },
        ]}
      />
      {view === "documents" ? (
        <>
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
              value={kind}
              onChange={(e) => setKind(e.target.value as "" | DocKind)}
              aria-label={dt("kind")}
              className="sm:w-auto"
            >
              <option value="">
                {dt("kind")}: {dt("all").toLowerCase()}
              </option>
              {DOC_KINDS.map((k) => (
                <option key={k} value={k}>
                  {dt(`kind.${k}`)}
                </option>
              ))}
            </NativeSelect>
          </div>
          <DataTable
            rows={rows}
            columns={columns}
            rowLabel={(d) => d.name}
            filtered={query !== "" || kind !== ""}
            onOpen={(d) => setTarget({ mode: "edit", id: d.id })}
          />
        </>
      ) : templates.length === 0 ? (
        <p className="text-muted-foreground text-sm">{dt("noTemplates")}</p>
      ) : (
        <DataTable
          rows={templates}
          columns={templateColumns}
          rowLabel={(x) => x.name}
          filtered={false}
          onOpen={(x) => setTemplate({ mode: "edit", id: x.id })}
        />
      )}
      <DocumentDialog
        target={target}
        onTarget={setTarget}
        onCreated={(id) => {
          setTarget(null);
          void navigate(`${recordHref("/documents", id)}&edit=1`);
        }}
      />
      <ProviderSheet open={providerOpen} onClose={() => setProviderOpen(false)} />
      <TemplateSheet
        target={template}
        onTarget={setTemplate}
        onUse={(templateId) => {
          setView("documents");
          setTarget({ mode: "new", defaults: { templateId } });
        }}
      />
    </CrmPage>
  );
}
