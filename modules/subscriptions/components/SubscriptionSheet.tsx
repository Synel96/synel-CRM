import { PencilIcon } from "lucide-react";
import { useState } from "react";
import crmConfig from "@/crm.config";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DetailLayout } from "@/components/crm/DetailLayout";
import { RecordDialog } from "@/components/crm/RecordDialog";
import { RecordView } from "@/components/crm/RecordView";
import { useSticky } from "@/components/crm/useSticky";
import { navLabel, t } from "@/src/crm/i18n";
import { ActivityLog } from "@/components/crm/ActivityLog";
import { RecordForm } from "@/components/crm/RecordForm";
import { contentOptions } from "@/src/crm/content/fields";
import { fromFormValues, toFormValues, type FormField, type FormValues } from "@/src/crm/fields";
import { contactName } from "@/src/crm/operations";
import type { CrmData, Id } from "@/src/crm/types";
import { st } from "../i18n";
import { removeSubscription, saveSubscription, type SubscriptionInput } from "../logic";
import { feeLabel } from "../format";
import type { Billing } from "../types";
import { useSubscriptions } from "../useSubscriptions";
import { Documents, folderOf } from "@/components/crm/billing/Documents";
import { Payments } from "@/components/crm/billing/Payments";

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

/** Szerződés szerkesztése vagy felvétele modalban (újnál gyorsválasztóval). */
export function SubscriptionDialog({
  target,
  onClose,
  onCreated,
  onDeleted,
}: {
  target: SubscriptionTarget | null;
  onClose: () => void;
  onCreated?: (id: Id) => void;
  onDeleted?: () => void;
}) {
  const { data, subs, update } = useSubscriptions();
  const active = useSticky(target);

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
    <RecordDialog
      open={target !== null}
      onClose={onClose}
      title={item ? `${t("common.edit")}: ${item.name}` : st("new")}
    >
      {source && (
        <>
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
                    onDeleted?.();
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
              let createdId = null as Id | null;
              update((d) => {
                const res = saveSubscription(d, input, item?.id ?? null);
                createdId = res.subscription.id;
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

/** A szerződés részletező oldala: adatok, kifizetések, dokumentumok, napló. */
export function SubscriptionDetail({ id, onBack }: { id: Id; onBack: () => void }) {
  const { data, subs, update } = useSubscriptions();
  const [editing, setEditing] = useState(false);
  const item = subs.subscriptions.find((s) => s.id === id) ?? null;
  const backLabel = navLabel("subscriptions", st("nav.subscriptions"));
  if (!item)
    return <DetailLayout backHref="/subscriptions" backLabel={backLabel} title="" missing />;
  return (
    <DetailLayout
      backHref="/subscriptions"
      backLabel={backLabel}
      title={item.name}
      meta={
        <>
          <Badge variant={item.status === "active" ? "accent" : "outline"}>
            {st(`status.${item.status}`)}
          </Badge>
          <span className="text-foreground font-semibold tabular-nums">{feeLabel(item)}</span>
        </>
      }
      actions={
        <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
          <PencilIcon /> {t("common.edit")}
        </Button>
      }
    >
      <RecordView fields={fields(data)} record={item as unknown as Record<string, unknown>} />
      {
        <Payments
          item={item}
          invoiceFolder={folderOf("contracts", item, "invoices")}
          onChange={(fn) =>
            update((d) => ({
              subscriptions: d.subscriptions.map((s) => (s.id === item.id ? fn(s) : s)),
            }))
          }
        />
      }
      {
        <Documents
          item={item}
          folder={folderOf("contracts", item)}
          onChange={(fn) =>
            update((d) => ({
              subscriptions: d.subscriptions.map((s) =>
                s.id === item.id
                  ? { ...s, documents: fn(s.documents), updatedAt: new Date().toISOString() }
                  : s
              ),
            }))
          }
        />
      }
      {<ActivityLog related={{ type: "subscription", id: item.id }} />}
      <SubscriptionDialog
        target={editing ? { mode: "edit", id: item.id } : null}
        onClose={() => setEditing(false)}
        onDeleted={onBack}
      />
    </DetailLayout>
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
