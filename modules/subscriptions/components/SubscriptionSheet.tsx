import { useState } from "react";
import crmConfig from "@/crm.config";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { ActivityLog } from "@/components/crm/ActivityLog";
import { RecordForm } from "@/components/crm/RecordForm";
import { contentOptions } from "@/src/crm/content/fields";
import { fromFormValues, toFormValues, type FormField, type FormValues } from "@/src/crm/fields";
import { formatDate } from "@/src/crm/i18n";
import { contactName } from "@/src/crm/operations";
import type { CrmData, Id } from "@/src/crm/types";
import { st } from "../i18n";
import {
  addInvoice,
  duePeriods,
  invoicesOf,
  isPaid,
  removeInvoice,
  removeSubscription,
  saveSubscription,
  setPaid,
  type SubscriptionInput,
} from "../logic";
import { feeLabel, periodLabel } from "../format";
import type { Billing, Subscription } from "../types";
import { useSubscriptions } from "../useSubscriptions";
import { DocumentChip, Documents, folderOf, UploadButton } from "./Documents";

export type SubscriptionTarget =
  | { mode: "new"; defaults?: Partial<SubscriptionInput> }
  | { mode: "edit"; id: Id };

/** Melyik tartalmi bővítmény elemei közül lehet szolgáltatást választani (config). */
export function serviceAddonId(): string {
  const v = crmConfig.addonSettings.subscriptions?.serviceAddon;
  return typeof v === "string" ? v : "services";
}

function fields(core: CrmData): FormField[] {
  const f = (x: Omit<FormField, "required"> & { required?: boolean }): FormField => ({
    required: false,
    ...x,
  });
  const services = contentOptions(core, serviceAddonId());
  const contacts = core.contacts
    .map((c) => ({ value: c.id, label: contactName(c, crmConfig.locale) }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const companies = core.companies
    .map((c) => ({ value: c.id, label: c.name }))
    .sort((a, b) => a.label.localeCompare(b.label));
  return [
    ...(services.length
      ? [f({ name: "serviceId", label: st("service"), type: "relation", options: services })]
      : []),
    f({
      name: "name",
      label: st("name"),
      type: "text",
      wide: !services.length,
      hint: st("nameHint"),
    }),
    f({ name: "contactId", label: st("contact"), type: "relation", options: contacts }),
    ...(crmConfig.modules.companies
      ? [f({ name: "companyId", label: st("company"), type: "relation", options: companies })]
      : []),
    f({ name: "fee", label: st("fee"), type: "money", nullable: true }),
    f({
      name: "billing",
      label: st("billing"),
      type: "select",
      required: true,
      options: (["monthly", "yearly", "once"] as const).map((b) => ({
        value: b,
        label: st(`billing.${b}`),
      })),
    }),
    f({ name: "startDate", label: st("startDate"), type: "date" }),
    f({ name: "endDate", label: st("endDate"), type: "date", hint: st("endDateHint") }),
    f({
      name: "status",
      label: st("status"),
      type: "select",
      required: true,
      options: (["active", "paused", "ended"] as const).map((s) => ({
        value: s,
        label: st(`status.${s}`),
      })),
    }),
    f({ name: "notes", label: st("notes"), type: "textarea", wide: true }),
  ];
}

export function SubscriptionSheet({
  target,
  onClose,
}: {
  target: SubscriptionTarget | null;
  onClose: () => void;
}) {
  const { data, subs, update } = useSubscriptions();
  // Bezáráskor a tartalom a kicsúszó animáció végéig látható marad.
  const [lastTarget, setLastTarget] = useState(target);
  if (target !== null && target !== lastTarget) setLastTarget(target);
  const active = target ?? lastTarget;

  const item =
    active?.mode === "edit" ? (subs.subscriptions.find((s) => s.id === active.id) ?? null) : null;
  // Új tételnél a gyorsválasztó kitölti a nevet, díjat, számlázást.
  const [preset, setPreset] = useState<{ index: number; for: SubscriptionTarget | null } | null>(
    null
  );
  const chosen = preset && preset.for === active ? presets()[preset.index] : null;
  const formFields = fields(data);
  const source: Record<string, unknown> | null =
    (item as unknown as Record<string, unknown> | null) ??
    (active?.mode === "new"
      ? {
          billing: "monthly",
          status: "active",
          startDate: new Date().toISOString().slice(0, 10),
          ...active.defaults,
          ...(chosen
            ? { name: chosen.name, fee: chosen.fee ?? null, billing: chosen.billing ?? "monthly" }
            : {}),
        }
      : null);
  const serviceTitle = (id: unknown) =>
    contentOptions(data, serviceAddonId()).find((o) => o.value === id)?.label ?? "";

  return (
    <Sheet open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl data-[side=right]:sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>{item?.name ?? st("new")}</SheetTitle>
          <SheetDescription className="sr-only">{st("singular")}</SheetDescription>
        </SheetHeader>
        {source && (
          <div className="flex flex-col gap-6 px-4 pb-6">
            {!item && (
              <div className="flex flex-col gap-1.5">
                <p className="text-muted-foreground text-xs">{st("quickPick")}</p>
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
              extraValidate={(v: FormValues) => {
                const errors: Record<string, string> = {};
                if (!String(v.name ?? "").trim() && !v.serviceId) errors.name = st("needName");
                if (!v.contactId && !v.companyId) errors.contactId = st("needClient");
                return errors;
              }}
              onDelete={
                item
                  ? () => {
                      update((d) => removeSubscription(d, item.id));
                      onClose();
                    }
                  : undefined
              }
              onSubmit={(values) => {
                const patch = fromFormValues(values, formFields) as Record<string, unknown>;
                const serviceId = (patch.serviceId as string | null) || null;
                const input: SubscriptionInput = {
                  name: String(patch.name ?? "").trim() || serviceTitle(serviceId),
                  serviceId,
                  contactId: (patch.contactId as string | null) ?? null,
                  companyId: (patch.companyId as string | null) ?? item?.companyId ?? null,
                  fee: (patch.fee as number | null) ?? null,
                  billing: patch.billing as SubscriptionInput["billing"],
                  startDate: (patch.startDate as string | null) ?? null,
                  endDate: (patch.endDate as string | null) ?? null,
                  status: patch.status as SubscriptionInput["status"],
                  notes: String(patch.notes ?? ""),
                };
                update((d) => saveSubscription(d, input, item?.id ?? null).data);
                onClose();
              }}
            />
            {item && <Payments item={item} />}
            {item && <Documents item={item} />}
            {item && <ActivityLog related={{ type: "subscription", id: item.id }} />}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

/** Időszakonként „fizetve” pipa és számlafeltöltés (havi díjnál az utolsó 12 hónap). */
function Payments({ item }: { item: Subscription }) {
  const { update } = useSubscriptions();
  const [error, setError] = useState<string | null>(null);
  const periods = duePeriods(item, new Date());
  return (
    <section className="flex flex-col gap-2 border-t pt-4">
      <div>
        <h3 className="text-sm font-semibold">{st("payments")}</h3>
        <p className="text-muted-foreground text-xs">{st("paymentsHint")}</p>
      </div>
      <ul className="flex flex-col divide-y text-sm">
        {periods.map((period) => {
          const paid = isPaid(item, period);
          const invoices = invoicesOf(item, period);
          return (
            <li key={period} className="flex flex-col gap-1.5 py-2">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={paid}
                    onChange={(e) => update((d) => setPaid(d, item.id, period, e.target.checked))}
                    className="size-4 accent-(--crm-accent)"
                  />
                  <span className="first-letter:uppercase">{periodLabel(period)}</span>
                </label>
                <span className="flex items-center gap-2">
                  <span
                    className={paid ? "text-xs text-emerald-600" : "text-muted-foreground text-xs"}
                  >
                    {paid
                      ? `${st("paidOn")}: ${formatDate(item.payments[period]?.paidAt ?? null)}`
                      : st("unpaid")}
                  </span>
                  <UploadButton
                    compact
                    folder={folderOf(item, "invoices")}
                    label={st("invoice")}
                    onUploaded={(doc) => update((d) => addInvoice(d, item.id, period, doc))}
                    onError={setError}
                  />
                </span>
              </div>
              {invoices.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pl-6">
                  {invoices.map((doc) => (
                    <DocumentChip
                      key={doc.id}
                      doc={doc}
                      onError={setError}
                      onRemove={() => update((d) => removeInvoice(d, item.id, period, doc.id))}
                    />
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {error && (
        <p role="alert" className="text-destructive text-xs">
          {error}
        </p>
      )}
    </section>
  );
}

/** Gyorsválasztó új tételhez: a config `addonSettings.subscriptions.presets` + egyszeri költség. */
export type Preset = { name: string; fee?: number | null; billing?: Billing };

export function presets(): Preset[] {
  const raw = crmConfig.addonSettings.subscriptions?.presets;
  const list = Array.isArray(raw)
    ? raw.filter(
        (p): p is Preset => typeof p === "object" && p !== null && typeof p.name === "string"
      )
    : [];
  return [...list, { name: "", billing: "once" }];
}

const presetLabel = (p: Preset) =>
  p.name
    ? `${p.name}${typeof p.fee === "number" ? ` – ${feeLabel({ fee: p.fee, billing: p.billing ?? "monthly" })}` : ""}`
    : st("oneOff");
