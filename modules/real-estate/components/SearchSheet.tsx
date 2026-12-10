/*
 * Keresési igény: részletező oldal (SearchDetail) és szerkesztő / új
 * keresés modal (SearchDialog).
 */
import { PencilIcon } from "lucide-react";
import { useState } from "react";
import crmConfig from "@/crm.config";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DetailLayout } from "@/components/crm/DetailLayout";
import { RecordDialog } from "@/components/crm/RecordDialog";
import { RecordForm } from "@/components/crm/RecordForm";
import { RecordView } from "@/components/crm/RecordView";
import { recordHref } from "@/components/crm/useUrlTarget";
import { useSticky } from "@/components/crm/useSticky";
import { ContactActions } from "@/components/crm/ContactActions";
import { fromFormValues, toFormValues } from "@/src/crm/fields";
import { formatMoney, navLabel, t } from "@/src/crm/i18n";
import { contactName } from "@/src/crm/operations";
import type { Id } from "@/src/crm/types";
import { searchFields } from "../fields";
import { rt } from "../i18n";
import { matchingProperties, removeSearch, saveSearch, shortAddress } from "../logic";
import type { BuyerSearch } from "../types";
import { useRealEstate } from "../useRealEstate";
import { Section } from "./PropertySections";

export type SearchTarget = { mode: "new"; contactId?: Id } | { mode: "edit"; id: Id };

type DialogProps = {
  target: SearchTarget | null;
  onClose: () => void;
  onCreated?: (id: Id) => void;
  onDeleted?: () => void;
};

/** Keresési igény szerkesztése vagy felvétele modalban. */
export function SearchDialog({ target, onClose, onCreated, onDeleted }: DialogProps) {
  const { data, re, update } = useRealEstate();
  const active = useSticky(target);
  const search =
    active?.mode === "edit" ? (re.searches.find((s) => s.id === active.id) ?? null) : null;
  const fields = searchFields(data);
  const source: object | null =
    search ??
    (active?.mode === "new"
      ? { custom: {}, listingType: "sale", active: true, contactId: active.contactId ?? null }
      : null);

  return (
    <RecordDialog
      open={target !== null}
      onClose={onClose}
      title={
        search
          ? `${t("common.edit")}: ${rt("nav.searches").toLowerCase()}`
          : `${t("common.new")}: ${rt("nav.searches").toLowerCase()}`
      }
    >
      {source && (
        <RecordForm
          key={search?.id ?? "new"}
          fields={fields}
          initialValues={toFormValues(source as Record<string, unknown>, fields)}
          onCancel={onClose}
          onDelete={
            search
              ? () => {
                  update((d) => removeSearch(d, search.id));
                  onClose();
                  onDeleted?.();
                }
              : undefined
          }
          onSubmit={(values) => {
            const patch = fromFormValues(values, fields) as Partial<BuyerSearch>;
            const input = {
              ...search,
              ...patch,
              custom: { ...search?.custom, ...patch.custom },
            } as BuyerSearch;
            const before = new Set(re.searches.map((s) => s.id));
            let createdId = null as Id | null;
            update((d) => {
              const next = saveSearch(d, input, search?.id ?? null);
              createdId = next.searches.find((s) => !before.has(s.id))?.id ?? null;
              return next;
            });
            onClose();
            if (!search && createdId) onCreated?.(createdId);
          }}
        />
      )}
    </RecordDialog>
  );
}

/** A keresési igény részletező oldala, az ajánlható ingatlanokkal. */
export function SearchDetail({ id, onBack }: { id: Id; onBack: () => void }) {
  const { data, re } = useRealEstate();
  const [editing, setEditing] = useState(false);
  const search = re.searches.find((s) => s.id === id) ?? null;
  const backLabel = navLabel("searches", rt("nav.searches"));
  if (!search) return <DetailLayout backHref="/searches" backLabel={backLabel} title="" missing />;
  const contact = data.contacts.find((c) => c.id === search.contactId);
  const name = contact ? contactName(contact, crmConfig.locale) : t("common.none");

  return (
    <DetailLayout
      backHref="/searches"
      backLabel={backLabel}
      title={`${rt("nav.searches")}: ${name}`}
      meta={
        <>
          <Badge variant={search.active ? "accent" : "outline"}>
            {search.active ? rt("f.active") : t("common.no")}
          </Badge>
          <span>
            {rt(`listing.${search.listingType}`)} ·{" "}
            {search.cities.join(", ") || rt("list.anywhere")}
          </span>
          {contact && (
            <a href={recordHref("/contacts", contact.id)} className="hover:underline">
              {name}
            </a>
          )}
        </>
      }
      actions={
        <>
          <ContactActions phone={contact?.phone} email={contact?.email} />
          <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
            <PencilIcon /> {t("common.edit")}
          </Button>
        </>
      }
    >
      <RecordView
        fields={searchFields(data)}
        record={search as unknown as Record<string, unknown>}
      />
      <Matches search={search} />
      <SearchDialog
        target={editing ? { mode: "edit", id: search.id } : null}
        onClose={() => setEditing(false)}
        onDeleted={onBack}
      />
    </DetailLayout>
  );
}

function Matches({ search }: { search: BuyerSearch }) {
  const { re } = useRealEstate();
  const found = matchingProperties(re, search);
  return (
    <Section title={rt("match.properties")} count={found.length}>
      {found.length === 0 ? (
        <p className="text-muted-foreground text-sm">{rt("match.none")}</p>
      ) : (
        <ul className="divide-y text-sm">
          {found.map((p) => (
            <li key={p.id} className="flex justify-between gap-3 py-1.5">
              <a href={recordHref("/properties", p.id)} className="min-w-0 hover:underline">
                <span className="block truncate">{p.title}</span>
                <span className="text-muted-foreground block text-xs">
                  {shortAddress(p, false)}
                </span>
              </a>
              <span className="shrink-0 tabular-nums">{formatMoney(p.price)}</span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
