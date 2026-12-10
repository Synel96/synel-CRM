import { FileTextIcon, PlusIcon } from "lucide-react";
import { useState } from "react";
import crmConfig from "@/crm.config";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/src/crm/i18n";
import { contactName } from "@/src/crm/operations";
import type { CrmData, Id } from "@/src/crm/types";
import { dt } from "../i18n";
import { documentsOf } from "../logic";
import type { DocStatus } from "../types";
import { useDocuments } from "../useDocuments";
import { navigate } from "vike/client/router";
import { recordHref } from "@/components/crm/useUrlTarget";
import { DocumentDialog, type DocumentTarget } from "./DocumentSheet";

const VARIANT: Record<DocStatus, "outline" | "warning" | "success" | "danger"> = {
  draft: "outline",
  sent: "warning",
  accepted: "success",
  rejected: "danger",
};

/** Állapot: piszkozat (szürke), elküldve (sárga), elfogadva (zöld), elutasítva (piros). */
export function DocStatusBadge({ status }: { status: DocStatus }) {
  return <Badge variant={VARIANT[status]}>{dt(`status.${status}`)}</Badge>;
}

/** Az ügyfél neve: cég, különben a kapcsolat. */
export function clientLabel(core: CrmData, d: { companyId?: Id | null; contactId?: Id | null }) {
  const company = d.companyId ? core.companies.find((c) => c.id === d.companyId) : undefined;
  if (company) return company.name;
  const contact = d.contactId ? core.contacts.find((c) => c.id === d.contactId) : undefined;
  return contact ? contactName(contact, crmConfig.locale) : "";
}

/** „Dokumentumok” szekció a kapcsolat és a cég ablakában. */
export function ClientDocuments({ contactId, companyId }: { contactId?: Id; companyId?: Id }) {
  const { docs } = useDocuments();
  const [target, setTarget] = useState<DocumentTarget | null>(null);
  const items = documentsOf(docs, { contactId, companyId });
  return (
    <section className="flex flex-col gap-2 border-t pt-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold">
          {dt("panelTitle")}{" "}
          <span className="text-muted-foreground font-normal">({items.length})</span>
        </h3>
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            setTarget({
              mode: "new",
              defaults: { contactId: contactId ?? null, companyId: companyId ?? null },
            })
          }
        >
          <PlusIcon /> {dt("newDocument")}
        </Button>
      </div>
      {items.length > 0 && (
        <ul className="flex flex-col divide-y text-sm">
          {items.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5">
              <FileTextIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
              <a
                href={recordHref("/documents", d.id)}
                className="min-w-0 flex-1 truncate text-left hover:text-(--crm-accent) hover:underline"
              >
                {d.name}
              </a>
              <span className="text-muted-foreground text-xs">
                {dt(`kind.${d.kind}`)} · {formatDate(d.date)}
              </span>
              <DocStatusBadge status={d.status} />
            </li>
          ))}
        </ul>
      )}
      <DocumentDialog
        target={target}
        onTarget={setTarget}
        onCreated={(id) => {
          setTarget(null);
          void navigate(`${recordHref("/documents", id)}&edit=1`);
        }}
      />
    </section>
  );
}

export const ContactDocuments = ({ contactId }: { contactId: Id }) => (
  <ClientDocuments contactId={contactId} />
);
export const CompanyDocuments = ({ companyId }: { companyId: Id }) => (
  <ClientDocuments companyId={companyId} />
);
