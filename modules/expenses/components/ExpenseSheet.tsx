import { PencilIcon } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DetailLayout } from "@/components/crm/DetailLayout";
import { RecordDialog } from "@/components/crm/RecordDialog";
import { RecordView } from "@/components/crm/RecordView";
import { useSticky } from "@/components/crm/useSticky";
import { Documents, folderOf } from "@/components/crm/billing/Documents";
import { Payments } from "@/components/crm/billing/Payments";
import { RecordForm } from "@/components/crm/RecordForm";
import type { Billing } from "@/src/crm/billing";
import { fromFormValues, toFormValues, type FormField } from "@/src/crm/fields";
import { formatMoney, navLabel, t } from "@/src/crm/i18n";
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

/** Kiadás szerkesztése vagy felvétele modalban (újnál gyorsválasztóval). */
export function ExpenseDialog({
  target,
  onClose,
  onCreated,
  onDeleted,
}: {
  target: ExpenseTarget | null;
  onClose: () => void;
  onCreated?: (id: Id) => void;
  onDeleted?: () => void;
}) {
  const { data, expenses, update } = useExpenses();
  const active = useSticky(target);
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
    <RecordDialog
      open={target !== null}
      onClose={onClose}
      title={item ? `${t("common.edit")}: ${item.name}` : xt("new")}
    >
      {source && (
        <>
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
                    onDeleted?.();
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
              let createdId = null as Id | null;
              update((d) => {
                const res = saveExpense(d, input, item?.id ?? null);
                createdId = res.expense.id;
                return res.data;
              });
              onClose();
              if (!item && createdId) onCreated?.(createdId);
            }}
          />
        </>
      )}
    </RecordDialog>
  );
}

/** A kiadás részletező oldala: adatok, kifizetések, dokumentumok. */
export function ExpenseDetail({ id, onBack }: { id: Id; onBack: () => void }) {
  const { data, expenses, update } = useExpenses();
  const [editing, setEditing] = useState(false);
  const item = expenses.expenses.find((e) => e.id === id) ?? null;
  const backLabel = navLabel("expenses", xt("nav.expenses"));
  if (!item) return <DetailLayout backHref="/expenses" backLabel={backLabel} title="" missing />;
  return (
    <DetailLayout
      backHref="/expenses"
      backLabel={backLabel}
      title={item.name}
      meta={
        <>
          <Badge variant={item.status === "active" ? "accent" : "outline"}>
            {xt(`status.${item.status}`)}
          </Badge>
          {typeof item.fee === "number" && (
            <span className="text-foreground font-semibold tabular-nums">
              {formatMoney(item.fee)}
              {xt(`per.${item.billing}`)}
            </span>
          )}
          {item.category && <span>{item.category}</span>}
        </>
      }
      actions={
        <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
          <PencilIcon /> {t("common.edit")}
        </Button>
      }
    >
      <RecordView fields={fields(data)} record={item as unknown as Record<string, unknown>} />
      <Payments
        item={item}
        hint={xt("paymentsHint")}
        invoiceFolder={folderOf("expenses", item, "invoices")}
        onChange={(fn) => update((d) => updateExpense(d, item.id, fn))}
      />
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
      <ExpenseDialog
        target={editing ? { mode: "edit", id: item.id } : null}
        onClose={() => setEditing(false)}
        onDeleted={onBack}
      />
    </DetailLayout>
  );
}
