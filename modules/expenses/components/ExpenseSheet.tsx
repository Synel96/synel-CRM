import { useState } from "react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Documents, folderOf } from "@/components/crm/billing/Documents";
import { Payments } from "@/components/crm/billing/Payments";
import { RecordForm } from "@/components/crm/RecordForm";
import type { Billing } from "@/src/crm/billing";
import { fromFormValues, toFormValues, type FormField } from "@/src/crm/fields";
import { formatMoney } from "@/src/crm/i18n";
import { contactName } from "@/src/crm/operations";
import type { CrmData, Id } from "@/src/crm/types";
import crmConfig from "@/crm.config";
import { xt } from "../i18n";
import {
  categories,
  presets,
  removeExpense,
  saveExpense,
  updateExpense,
  type ExpenseInput,
  type ExpensePreset,
} from "../logic";
import { useExpenses } from "../useExpenses";

export type ExpenseTarget =
  | { mode: "new"; defaults?: Partial<ExpenseInput> }
  | { mode: "edit"; id: Id };

const field = (f: Omit<FormField, "required"> & { required?: boolean }): FormField => ({
  required: false,
  ...f,
});

function fields(core: CrmData): FormField[] {
  const contacts = core.contacts
    .map((c) => ({ value: c.id, label: contactName(c, crmConfig.locale) }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const companies = core.companies
    .map((c) => ({ value: c.id, label: c.name }))
    .sort((a, b) => a.label.localeCompare(b.label));
  return [
    field({ name: "name", label: xt("name"), type: "text", required: true, hint: xt("nameHint") }),
    field({
      name: "category",
      label: xt("category"),
      type: "select",
      options: categories().map((c) => ({ value: c, label: c })),
    }),
    field({ name: "fee", label: xt("fee"), type: "money", nullable: true }),
    field({
      name: "billing",
      label: xt("billing"),
      type: "select",
      required: true,
      options: (["monthly", "yearly", "once"] as const).map((b) => ({
        value: b,
        label: xt(`billing.${b}`),
      })),
    }),
    field({ name: "contactId", label: xt("contact"), type: "relation", options: contacts }),
    ...(crmConfig.modules.companies
      ? [field({ name: "companyId", label: xt("company"), type: "relation", options: companies })]
      : []),
    field({ name: "vendor", label: xt("vendor"), type: "text", hint: xt("vendorHint") }),
    field({ name: "startDate", label: xt("startDate"), type: "date" }),
    field({ name: "endDate", label: xt("endDate"), type: "date", hint: xt("endDateHint") }),
    field({
      name: "status",
      label: xt("status"),
      type: "select",
      required: true,
      options: (["active", "paused", "ended"] as const).map((s) => ({
        value: s,
        label: xt(`status.${s}`),
      })),
    }),
    field({ name: "notes", label: xt("notes"), type: "textarea", wide: true }),
  ];
}

const presetLabel = (p: ExpensePreset) =>
  p.name
    ? `${p.name}${typeof p.fee === "number" ? ` – ${formatMoney(p.fee)}${xt(`per.${p.billing ?? "monthly"}`)}` : ""}`
    : xt("oneOff");

export function ExpenseSheet({
  target,
  onClose,
}: {
  target: ExpenseTarget | null;
  onClose: () => void;
}) {
  const { data, expenses, update } = useExpenses();
  // Bezáráskor a tartalom a kicsúszó animáció végéig látható marad.
  const [lastTarget, setLastTarget] = useState(target);
  if (target !== null && target !== lastTarget) setLastTarget(target);
  const active = target ?? lastTarget;
  const [preset, setPreset] = useState<{ index: number; for: ExpenseTarget | null } | null>(null);
  const chosen = preset && preset.for === active ? presets()[preset.index] : null;

  const item =
    active?.mode === "edit" ? (expenses.expenses.find((e) => e.id === active.id) ?? null) : null;
  const formFields = fields(data);
  const source: Record<string, unknown> | null = item
    ? (item as unknown as Record<string, unknown>)
    : active?.mode === "new"
      ? {
          billing: "monthly",
          status: "active",
          category: categories()[0],
          startDate: new Date().toISOString().slice(0, 10),
          ...active.defaults,
          ...(chosen
            ? {
                name: chosen.name,
                fee: chosen.fee ?? null,
                billing: chosen.billing ?? "monthly",
                ...(chosen.category ? { category: chosen.category } : {}),
              }
            : {}),
        }
      : null;

  return (
    <Sheet open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl data-[side=right]:sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>{item?.name ?? xt("new")}</SheetTitle>
          <SheetDescription className="sr-only">{xt("nav.expenses")}</SheetDescription>
        </SheetHeader>
        {source && (
          <div className="flex flex-col gap-6 px-4 pb-6">
            {!item && (
              <div className="flex flex-col gap-1.5">
                <p className="text-muted-foreground text-xs">{xt("quickPick")}</p>
                <div className="flex flex-wrap gap-1.5">
                  {presets().map((p, index) => (
                    <button
                      key={index}
                      type="button"
                      aria-pressed={chosen === p}
                      onClick={() => setPreset({ index, for: active })}
                      className={
                        chosen === p
                          ? "rounded-full border border-transparent bg-(--crm-accent) px-2.5 py-0.5 text-xs text-white"
                          : "text-muted-foreground hover:bg-muted rounded-full border px-2.5 py-0.5 text-xs"
                      }
                    >
                      {presetLabel(p)}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <RecordForm
              key={item?.id ?? `new-${chosen ? presets().indexOf(chosen) : "x"}`}
              fields={formFields}
              initialValues={toFormValues(source, formFields)}
              onCancel={onClose}
              onDelete={
                item
                  ? () => {
                      update((d) => removeExpense(d, item.id));
                      onClose();
                    }
                  : undefined
              }
              onSubmit={(values) => {
                const patch = fromFormValues(values, formFields) as Record<string, unknown>;
                const input: ExpenseInput = {
                  name: String(patch.name ?? "").trim(),
                  category: String(patch.category ?? ""),
                  vendor: String(patch.vendor ?? "").trim(),
                  contactId: (patch.contactId as string | null) ?? null,
                  companyId: (patch.companyId as string | null) ?? item?.companyId ?? null,
                  fee: (patch.fee as number | null) ?? null,
                  billing: patch.billing as Billing,
                  startDate: (patch.startDate as string | null) ?? null,
                  endDate: (patch.endDate as string | null) ?? null,
                  status: patch.status as ExpenseInput["status"],
                  notes: String(patch.notes ?? ""),
                };
                update((d) => saveExpense(d, input, item?.id ?? null).data);
                onClose();
              }}
            />
            {item && (
              <Payments
                item={item}
                hint={xt("paymentsHint")}
                invoiceFolder={folderOf("expenses", item, "invoices")}
                onChange={(fn) => update((d) => updateExpense(d, item.id, fn))}
              />
            )}
            {item && (
              <Documents
                item={item}
                folder={folderOf("expenses", item)}
                onChange={(fn) =>
                  update((d) =>
                    updateExpense(d, item.id, (e) => ({
                      ...e,
                      documents: fn(e.documents),
                      updatedAt: new Date().toISOString(),
                    }))
                  )
                }
              />
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
