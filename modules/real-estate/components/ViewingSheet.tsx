/*
 * Megtekintés: részletező oldal (ViewingDetail) és szerkesztő / új
 * megtekintés modal (ViewingDialog).
 */
import { CheckIcon, PencilIcon } from "lucide-react";
import { useState } from "react";
import crmConfig from "@/crm.config";
import { Button } from "@/components/ui/button";
import { ContactActions } from "@/components/crm/ContactActions";
import { DetailLayout } from "@/components/crm/DetailLayout";
import { RecordDialog } from "@/components/crm/RecordDialog";
import { RecordForm } from "@/components/crm/RecordForm";
import { RecordView } from "@/components/crm/RecordView";
import { recordHref } from "@/components/crm/useUrlTarget";
import { useSticky } from "@/components/crm/useSticky";
import { fromFormValues, toFormValues } from "@/src/crm/fields";
import { formatDateTime, navLabel, t } from "@/src/crm/i18n";
import { contactName } from "@/src/crm/operations";
import type { Id } from "@/src/crm/types";
import { viewingFields } from "../fields";
import { rt } from "../i18n";
import { needsFeedback, removeViewing, saveViewing } from "../logic";
import type { Viewing } from "../types";
import { useRealEstate } from "../useRealEstate";
import { ViewingBadge } from "./ViewingList";

export type ViewingTarget =
  | { mode: "new"; propertyId?: Id; contactId?: Id }
  | { mode: "edit"; id: Id };

/** Holnap 10:00 – alapértelmezett időpont új megtekintéshez. */
function defaultAt(now = new Date()) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 10, 0, 0).toISOString();
}

type DialogProps = {
  target: ViewingTarget | null;
  onClose: () => void;
  onCreated?: (id: Id) => void;
  onDeleted?: () => void;
};

/** Megtekintés szerkesztése vagy felvétele modalban. */
export function ViewingDialog({ target, onClose, onCreated, onDeleted }: DialogProps) {
  const { data, re, update } = useRealEstate();
  const active = useSticky(target);
  const viewing =
    active?.mode === "edit" ? (re.viewings.find((v) => v.id === active.id) ?? null) : null;
  const fields = viewingFields(data, re);
  const source: object | null =
    viewing ??
    (active?.mode === "new"
      ? {
          custom: {},
          propertyId: active.propertyId ?? null,
          contactId: active.contactId ?? null,
          at: defaultAt(),
          status: "scheduled",
          feedback: null,
        }
      : null);

  return (
    <RecordDialog
      open={target !== null}
      onClose={onClose}
      title={
        viewing ? `${t("common.edit")}: ${rt("nav.viewings").toLowerCase()}` : rt("viewings.new")
      }
    >
      {source && (
        <RecordForm
          key={viewing?.id ?? `new-${active?.mode === "new" ? active.propertyId : ""}`}
          fields={fields}
          initialValues={toFormValues(source as Record<string, unknown>, fields)}
          onCancel={onClose}
          onDelete={
            viewing
              ? () => {
                  update((d) => removeViewing(d, viewing.id));
                  onClose();
                  onDeleted?.();
                }
              : undefined
          }
          onSubmit={(values) => {
            const patch = fromFormValues(values, fields) as Partial<Viewing>;
            const input = {
              ...viewing,
              ...patch,
              custom: { ...viewing?.custom, ...patch.custom },
            } as Viewing;
            const before = new Set(re.viewings.map((v) => v.id));
            let createdId = null as Id | null;
            update((d) => {
              const next = saveViewing(d, input, viewing?.id ?? null);
              createdId = next.viewings.find((v) => !before.has(v.id))?.id ?? null;
              return next;
            });
            onClose();
            if (!viewing && createdId) onCreated?.(createdId);
          }}
        />
      )}
    </RecordDialog>
  );
}

/** A megtekintés részletező oldala. */
export function ViewingDetail({ id, onBack }: { id: Id; onBack: () => void }) {
  const { data, re, update } = useRealEstate();
  const [editing, setEditing] = useState(false);
  const viewing = re.viewings.find((v) => v.id === id) ?? null;
  const backLabel = navLabel("viewings", rt("nav.viewings"));
  if (!viewing) return <DetailLayout backHref="/viewings" backLabel={backLabel} title="" missing />;
  const property = re.properties.find((p) => p.id === viewing.propertyId);
  const contact = data.contacts.find((c) => c.id === viewing.contactId);

  return (
    <DetailLayout
      backHref="/viewings"
      backLabel={backLabel}
      title={`${rt("nav.viewings")}: ${property?.title ?? t("common.none")}`}
      meta={
        <>
          <ViewingBadge viewing={viewing} />
          <span className="text-foreground font-medium">{formatDateTime(viewing.at)}</span>
          {contact && (
            <a href={recordHref("/contacts", contact.id)} className="hover:underline">
              {contactName(contact, crmConfig.locale)}
            </a>
          )}
          {property && (
            <a href={recordHref("/properties", property.id)} className="hover:underline">
              {property.ownId}
            </a>
          )}
          {viewing.feedback && <span>{rt(`feedback.${viewing.feedback}`)}</span>}
        </>
      }
      actions={
        <>
          <ContactActions phone={contact?.phone} email={contact?.email} />
          {needsFeedback(viewing) && (
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                update((d) => saveViewing(d, { ...viewing, status: "done" }, viewing.id))
              }
            >
              <CheckIcon /> {rt("viewings.markDone")}
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
            <PencilIcon /> {t("common.edit")}
          </Button>
        </>
      }
    >
      <RecordView
        fields={viewingFields(data, re)}
        record={viewing as unknown as Record<string, unknown>}
      />
      <ViewingDialog
        target={editing ? { mode: "edit", id: viewing.id } : null}
        onClose={() => setEditing(false)}
        onDeleted={onBack}
      />
    </DetailLayout>
  );
}
