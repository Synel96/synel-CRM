import { useState, type ReactNode } from "react";
import crmConfig from "@/crm.config";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import type { EntityType } from "@/src/crm/config";
import { fieldsFor, fromFormValues, toFormValues } from "@/src/crm/fields";
import { t } from "@/src/crm/i18n";
import { useCrm } from "@/src/crm/store";
import type { Collection, Id, NewRecord, RecordOf } from "@/src/crm/types";
import { PencilIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { activeAddons } from "@/src/crm/addon-registry";
import { ContactActions } from "./ContactActions";
import { RecordForm } from "./RecordForm";
import { withQuickCreate } from "./quickCreateFields";
import { RecordStats, RecordView, type RecordStat } from "./RecordView";

export type SheetTarget =
  | { mode: "new"; defaults?: Record<string, unknown> }
  | { mode: "edit"; id: Id };

type Props<C extends Collection> = {
  entity: EntityType;
  collection: C;
  target: SheetTarget | null;
  onClose: () => void;
  title: (record: RecordOf<C> | null) => string;
  /** Plusz tartalom a szerkesztett rekordhoz (pl. tevékenységek). */
  children?: (record: RecordOf<C>) => ReactNode;
  /** Számok az áttekintő nézet tetején (pl. „3 kapcsolat”). */
  stats?: (record: RecordOf<C>) => RecordStat[];
};

/** Melyik hivatkozástípus tartozik a gyűjteményhez (a bővítmények számaihoz). */
const REF_TYPE: Partial<Record<Collection, string>> = {
  contacts: "contact",
  companies: "company",
  deals: "deal",
};

export function EntitySheet<C extends Collection>({
  entity,
  collection,
  target,
  onClose,
  title,
  children,
  stats,
}: Props<C>) {
  const { data, store } = useCrm();
  // Bezáráskor a tartalom a kicsúszó animáció végéig látható marad.
  const [lastTarget, setLastTarget] = useState(target);
  if (target !== null && target !== lastTarget) setLastTarget(target);
  const active = target ?? lastTarget;
  // Meglévő rekordnál először az áttekintés nyílik; a szerkesztés külön gombbal.
  const [editing, setEditing] = useState<SheetTarget | null>(null);
  const isEditing = editing !== null && editing === active;

  const records = data[collection] as RecordOf<C>[];
  const record = active?.mode === "edit" ? (records.find((r) => r.id === active.id) ?? null) : null;
  const baseFields = fieldsFor(entity, crmConfig, data);
  // Az űrlapon „+ Új kapcsolat / cég” – az áttekintő nézetnek nem kell.
  const fields = withQuickCreate(baseFields, store);
  const source =
    record ?? (active?.mode === "new" ? { custom: {}, ...(active.defaults ?? {}) } : null);

  return (
    <Sheet open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl data-[side=right]:sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>{title(record)}</SheetTitle>
          <SheetDescription className="sr-only">{t("common.details")}</SheetDescription>
        </SheetHeader>
        {record && !isEditing && (
          <div className="flex flex-col gap-6 px-4 pb-6">
            <RecordStats
              stats={[
                ...(stats?.(record) ?? []),
                ...activeAddons().flatMap((a) => {
                  const type = REF_TYPE[collection];
                  return type && a.recordStats
                    ? a.recordStats(data.addons[a.id] ?? a.emptyData(), data, {
                        type,
                        id: record.id,
                      })
                    : [];
                }),
              ]}
            />
            <RecordView fields={fields} record={record as unknown as Record<string, unknown>} />
            <div className="flex flex-wrap items-center gap-1.5">
              {/* Kapcsolatnál és cégnél: hívás / e-mail egy kattintással, ha van adat. */}
              <ContactActions
                phone={(record as { phone?: string }).phone}
                email={(record as { email?: string }).email}
              />
              <Button variant="outline" size="sm" onClick={() => setEditing(active)}>
                <PencilIcon /> {t("common.edit")}
              </Button>
            </div>
            {children?.(record)}
          </div>
        )}
        {source && (!record || isEditing) && (
          <div className="flex flex-col gap-6 px-4 pb-6">
            <RecordForm
              key={record?.id ?? "new"}
              fields={fields}
              initialValues={toFormValues(source as Record<string, unknown>, fields)}
              onCancel={record ? () => setEditing(null) : onClose}
              onDelete={
                record
                  ? () => {
                      store.remove(collection, record.id);
                      onClose();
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
                } else {
                  if (collection === "deals") {
                    const kind = crmConfig.pipeline.find((s) => s.id === patch.stageId)?.kind;
                    patch.closedAt = kind && kind !== "open" ? new Date().toISOString() : null;
                  }
                  store.create(collection, {
                    ...defaultsFor(collection),
                    ...patch,
                  } as NewRecord<C>);
                }
                // Meglévőnél vissza az áttekintéshez, újnál bezárás.
                if (record) setEditing(null);
                else onClose();
              }}
            />
          </div>
        )}
      </SheetContent>
    </Sheet>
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
