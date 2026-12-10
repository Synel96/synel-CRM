import { useState } from "react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { RecordForm } from "@/components/crm/RecordForm";
import { fromFormValues, toFormValues } from "@/src/crm/fields";
import { t } from "@/src/crm/i18n";
import type { Id } from "@/src/crm/types";
import { viewingFields } from "../fields";
import { rt } from "../i18n";
import { removeViewing, saveViewing } from "../logic";
import type { Viewing } from "../types";
import { useRealEstate } from "../useRealEstate";

export type ViewingTarget =
  | { mode: "new"; propertyId?: Id; contactId?: Id }
  | { mode: "edit"; id: Id };

type Props = { target: ViewingTarget | null; onClose: () => void };

/** A következő egész óra holnap – alapértelmezett időpont új megtekintéshez. */
function defaultAt(now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 10, 0, 0);
  return d.toISOString();
}

export function ViewingSheet({ target, onClose }: Props) {
  const { data, re, update } = useRealEstate();
  // Bezáráskor a tartalom a kicsúszó animáció végéig látható marad.
  const [lastTarget, setLastTarget] = useState(target);
  if (target !== null && target !== lastTarget) setLastTarget(target);
  const active = target ?? lastTarget;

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
  const property = re.properties.find((p) => p.id === viewing?.propertyId);

  return (
    <Sheet open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl data-[side=right]:sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>
            {viewing
              ? `${rt("nav.viewings")}: ${property?.title ?? t("common.none")}`
              : rt("viewings.new")}
          </SheetTitle>
          <SheetDescription className="sr-only">{t("common.details")}</SheetDescription>
        </SheetHeader>
        {source && (
          <div className="flex flex-col gap-6 px-4 pb-6">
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
                update((d) => saveViewing(d, input, viewing?.id ?? null));
                onClose();
              }}
            />
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
