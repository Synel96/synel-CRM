/* A Szerződések bővítmény logikája; a közös rész a magban (src/crm/billing.ts). */
import {
  billingStats,
  dueByMonth,
  normalizeBillable,
  paidByMonth,
  withInvoice,
  withoutInvoice,
  withPaid,
} from "@/src/crm/billing";
import { newId } from "@/src/crm/operations";
import type { Collection, Id } from "@/src/crm/types";
import type { StoredDocument, Subscription, SubscriptionsData } from "./types";

export {
  duePeriods,
  invoicesOf,
  isPaid,
  isRunning,
  isUpcoming,
  monthlyValue,
  periodMonth,
  periodOf,
  periodParts,
} from "@/src/crm/billing";

export const emptySubscriptions = (): SubscriptionsData => ({ subscriptions: [] });

export function normalizeSubscriptions(raw: unknown): SubscriptionsData {
  const v = (raw ?? {}) as Partial<SubscriptionsData>;
  const list = Array.isArray(v.subscriptions) ? v.subscriptions : [];
  return {
    subscriptions: list.map((s) =>
      normalizeBillable({
        ...s,
        serviceId: s.serviceId ?? null,
        contactId: s.contactId ?? null,
        companyId: s.companyId ?? null,
      })
    ),
  };
}

const updateOne = (
  data: SubscriptionsData,
  id: Id,
  fn: (s: Subscription) => Subscription
): SubscriptionsData => ({
  subscriptions: data.subscriptions.map((s) => (s.id === id ? fn(s) : s)),
});

/** Fizetve / nem fizetve egy időszakra. */
export const setPaid = (
  data: SubscriptionsData,
  id: Id,
  period: string,
  paid: boolean,
  now = new Date()
) => updateOne(data, id, (s) => withPaid(s, period, paid, now));

/** Számla hozzáadása / törlése egy időszakhoz (fizetéstől függetlenül). */
export const addInvoice = (
  data: SubscriptionsData,
  id: Id,
  period: string,
  doc: StoredDocument,
  now = new Date()
) => updateOne(data, id, (s) => withInvoice(s, period, doc, now));

export const removeInvoice = (
  data: SubscriptionsData,
  id: Id,
  period: string,
  docId: Id,
  now = new Date()
) => updateOne(data, id, (s) => withoutInvoice(s, period, docId, now));

/** Összesítés az aktuális időszakra (lásd billingStats). */
export function stats(data: SubscriptionsData, today: Date) {
  const s = billingStats(data.subscriptions, today);
  return { ...s, monthlyRevenue: s.monthly, received: s.paidAmount };
}

/** Befolyt díjak hónaponként (a fizetés hónapjában). */
export const receivedByMonth = (data: SubscriptionsData, months: string[]) =>
  paidByMonth(data.subscriptions, months);

/** Esedékes díjak hónaponként: kifizetve / még nincs. */
export const feesByMonth = (data: SubscriptionsData, months: string[], today: Date) =>
  dueByMonth(data.subscriptions, months, today);
export type SubscriptionInput = Omit<
  Subscription,
  "id" | "createdAt" | "updatedAt" | "payments" | "documents"
>;

export function saveSubscription(
  data: SubscriptionsData,
  input: SubscriptionInput,
  id: Id | null,
  now = new Date()
): { data: SubscriptionsData; subscription: Subscription } {
  const ts = now.toISOString();
  const existing = id ? data.subscriptions.find((s) => s.id === id) : undefined;
  if (id && !existing) throw new Error(`Szerződés nem található: ${id}`);
  const subscription: Subscription = existing
    ? { ...existing, ...input, id: existing.id, updatedAt: ts }
    : { ...input, id: newId(), createdAt: ts, updatedAt: ts, payments: {}, documents: [] };
  return {
    subscription,
    data: {
      subscriptions: existing
        ? data.subscriptions.map((s) => (s.id === subscription.id ? subscription : s))
        : [...data.subscriptions, subscription],
    },
  };
}

export const removeSubscription = (data: SubscriptionsData, id: Id): SubscriptionsData => ({
  subscriptions: data.subscriptions.filter((s) => s.id !== id),
});

/** Kapcsolat vagy cég törlésekor a hivatkozás kiürül (a szerződés megmarad). */
export function onCoreRemove(
  data: SubscriptionsData,
  collection: Collection,
  id: Id
): SubscriptionsData {
  const key =
    collection === "contacts" ? "contactId" : collection === "companies" ? "companyId" : null;
  if (!key) return data;
  return {
    subscriptions: data.subscriptions.map((s) => (s[key] === id ? { ...s, [key]: null } : s)),
  };
}

/** Egy ügyfél (kapcsolat vagy cég) szerződései. */
export const subscriptionsOf = (data: SubscriptionsData, ref: { contactId?: Id; companyId?: Id }) =>
  data.subscriptions.filter(
    (s) =>
      (ref.contactId && s.contactId === ref.contactId) ||
      (ref.companyId && s.companyId === ref.companyId)
  );
