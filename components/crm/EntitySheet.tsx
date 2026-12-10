/*
 * A mag rekordjai (kapcsolat, cég, üzlet, feladat): részletező oldal
 * (EntityDetail) és szerkesztő / új rekord modal (EntityDialog).
 */
import { useState, type ReactNode } from "react";
import crmConfig from "@/crm.config";
import type { EntityType } from "@/src/crm/config";
import { fieldsFor, fromFormValues, toFormValues } from "@/src/crm/fields";
import { t } from "@/src/crm/i18n";
import { useCrm } from "@/src/crm/store";
import type { Collection, Id, NewRecord, RecordOf } from "@/src/crm/types";
import { PencilIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { activeAddons } from "@/src/crm/addon-registry";
import { ContactActions } from "./ContactActions";
import { DetailLayout } from "./DetailLayout";
import { RecordDialog } from "./RecordDialog";
import { RecordForm } from "./RecordForm";
import { withQuickCreate } from "./quickCreateFields";
import { RecordStats, RecordView, type RecordStat } from "./RecordView";
import { useSticky } from "./useSticky";

export type SheetTarget =
  | { mode: "new"; defaults?: Record<string, unknown> }
  | { mode: "edit"; id: Id };

/** Melyik hivatkozástípus tartozik a gyűjteményhez (a bővítmények számaihoz). */
const REF_TYPE: Partial<Record<Collection, string>> = {
  contacts: "contact",
  companies: "company",
  deals: "deal",
};

type DetailProps<C extends Collection> = {
  entity: EntityType;
  collection: C;
  id: Id;
  /** Vissza a listára. */
  backHref: string;
  backLabel: string;
  title: (record: RecordOf<C>) => string;
  /** A cím alatti sor (pl. cég, fázis). */
  meta?: (record: RecordOf<C>) => ReactNode;
  /** Számok a tartalom tetején (pl. „3 kapcsolat”). */
  stats?: (record: RecordOf<C>) => RecordStat[];
  /** Plusz tartalom (pl. kapcsolódó rekordok, tevékenységek). */
  children?: (record: RecordOf<C>) => ReactNode;
  /** Törlés után (pl. vissza a listára). */
  onDeleted: () => void;
};

/** Egy mag-rekord részletező oldala; a „Szerkesztés” modalt nyit. */
export function EntityDetail<C extends Collection>({
  entity,
  collection,
  id,
  backHref,
  backLabel,
  title,
  meta,
  stats,
  children,
  onDeleted,
}: DetailProps<C>) {
  const { data, store } = useCrm();
  const [editing, setEditing] = useState(false);
  const record = (data[collection] as RecordOf<C>[]).find((r) => r.id === id) ?? null;
  const fields = withQuickCreate(fieldsFor(entity, crmConfig, data), store);

  if (!record) return <DetailLayout backHref={backHref} backLabel={backLabel} title="" missing />;
  const contact = record as { phone?: string; email?: string };
  const type = REF_TYPE[collection];

  return (
    <DetailLayout
      backHref={backHref}
      backLabel={backLabel}
      title={title(record)}
      meta={meta?.(record)}
      actions={
        <>
          {/* Kapcsolatnál és cégnél: hívás / e-mail egy kattintással, ha van adat. */}
          <ContactActions phone={contact.phone} email={contact.email} />
          <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
            <PencilIcon /> {t("common.edit")}
          </Button>
        </>
      }
    >
      <RecordStats
        stats={[
          ...(stats?.(record) ?? []),
          ...activeAddons().flatMap((a) =>
            type && a.recordStats
              ? a.recordStats(data.addons[a.id] ?? a.emptyData(), data, { type, id: record.id })
              : []
          ),
        ]}
      />
      <RecordView fields={fields} record={record as unknown as Record<string, unknown>} />
      {children?.(record)}
      <EntityDialog
        entity={entity}
        collection={collection}
        target={editing ? { mode: "edit", id: record.id } : null}
        onClose={() => setEditing(false)}
        onDeleted={onDeleted}
        title={() => `${t("common.edit")}: ${title(record)}`}
      />
    </DetailLayout>
  );
}

type DialogProps<C extends Collection> = {
  entity: EntityType;
  collection: C;
  target: SheetTarget | null;
  onClose: () => void;
  title: (record: RecordOf<C> | null) => string;
  /** Új rekord mentése után (pl. a részletező oldal megnyitása). */
  onCreated?: (id: Id) => void;
  onDeleted?: () => void;
};

/** Mag-rekord szerkesztése vagy felvétele modalban. */
export function EntityDialog<C extends Collection>({
  entity,
  collection,
  target,
  onClose,
  title,
  onCreated,
  onDeleted,
}: DialogProps<C>) {
  const { data, store } = useCrm();
  const active = useSticky(target);
  const records = data[collection] as RecordOf<C>[];
  const record = active?.mode === "edit" ? (records.find((r) => r.id === active.id) ?? null) : null;
  const fields = withQuickCreate(fieldsFor(entity, crmConfig, data), store);
  const source =
    record ?? (active?.mode === "new" ? { custom: {}, ...(active.defaults ?? {}) } : null);

  return (
    <RecordDialog open={target !== null} onClose={onClose} title={title(record)}>
      {source && (
        <RecordForm
          key={record?.id ?? `new-${JSON.stringify(active?.mode === "new" ? active.defaults : "")}`}
          fields={fields}
          initialValues={toFormValues(source as Record<string, unknown>, fields)}
          onCancel={onClose}
          onDelete={
            record
              ? () => {
                  store.remove(collection, record.id);
                  onClose();
                  onDeleted?.();
                }
              : undefined
          }
          onSubmit={(values) => {
            const patch = fromFormValues(values, fields);
            if (record) {
              // Az űrlapon nem szereplő egyedi mezőket (pl. régi config) megőrizzük.
              patch.custom = { ...record.custom, ...(patch.custom as object) };
              if (
                collection === "deals" &&
                patch.stageId !== (record as { stageId?: string }).stageId
              ) {
                store.moveDeal(record.id, String(patch.stageId));
              }
              store.update(collection, record.id, patch as Partial<NewRecord<C>>);
              onClose();
            } else {
              if (collection === "deals") {
                const kind = crmConfig.pipeline.find((s) => s.id === patch.stageId)?.kind;
                patch.closedAt = kind && kind !== "open" ? new Date().toISOString() : null;
              }
              const created = store.create(collection, {
                ...defaultsFor(collection),
                ...patch,
              } as NewRecord<C>);
              onClose();
              onCreated?.(created.id);
            }
          }}
        />
      )}
    </RecordDialog>
  );
}

/** Az űrlapon nem szereplő, de kötelező rekordmezők kezdőértékei. */
function defaultsFor(collection: Collection): Record<string, unknown> {
  switch (collection) {
    case "contacts":
      return { companyId: null, tags: [] };
    case "deals":
      return { contactId: null, companyId: null, closedAt: null };
    case "tasks":
      return { done: false, related: null, priority: "normal" };
    default:
      return {};
  }
}
