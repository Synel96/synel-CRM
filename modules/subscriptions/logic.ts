/* A Szerződések bővítmény tiszta logikája (unit-tesztelt). */
import { newId } from "@/src/crm/operations";
import type { Collection, Id } from "@/src/crm/types";
import type { Billing, Subscription, SubscriptionsData } from "./types";

export const emptySubscriptions = (): SubscriptionsData => ({ subscriptions: [] });

const BILLINGS: Billing[] = ["monthly", "yearly", "once"];

export function normalizeSubscriptions(raw: unknown): SubscriptionsData {
  const v = (raw ?? {}) as Partial<SubscriptionsData>;
  const list = Array.isArray(v.subscriptions) ? v.subscriptions : [];
  return {
    subscriptions: list.map((s) => ({
      ...s,
      billing: BILLINGS.includes(s.billing) ? s.billing : "monthly",
      status: s.status ?? "active",
      payments: s.payments && typeof s.payments === "object" ? s.payments : {},
      documents: Array.isArray(s.documents) ? s.documents : [],
      serviceId: s.serviceId ?? null,
      contactId: s.contactId ?? null,
      companyId: s.companyId ?? null,
      notes: s.notes ?? "",
    })),
  };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Az a számlázási időszak, amelybe a nap esik: „2026-11”, „2026” vagy „once”. */
export function periodOf(billing: Billing, date: Date): string {
  if (billing === "once") return "once";
  if (billing === "yearly") return String(date.getFullYear());
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
}

/** Az időszak olvasható neve (a felület adja a hónapneveket). */
export function periodParts(period: string): { year: number; month: number | null } {
  const [y, m] = period.split("-");
  return { year: Number(y), month: m ? Number(m) : null };
}

const parseDay = (s: string | null) => (s ? new Date(`${s}T00:00:00`) : null);

/** Él-e a szerződés az adott napon (aktív, elkezdődött, nem járt le). */
export function isRunning(s: Subscription, today: Date): boolean {
  if (s.status !== "active") return false;
  const start = parseDay(s.startDate);
  const end = parseDay(s.endDate);
  if (start && start > today) return false;
  if (end && end < new Date(today.getFullYear(), today.getMonth(), today.getDate())) return false;
  return true;
}

/**
 * Az esedékes időszakok, a legújabb elöl: a kezdettől (vagy legfeljebb
 * `limit` időszakkal korábbról) a mostaniig, illetve a lejáratig.
 */
export function duePeriods(s: Subscription, today: Date, limit = 12): string[] {
  if (s.billing === "once") return ["once"];
  const start = parseDay(s.startDate) ?? today;
  const end = parseDay(s.endDate);
  const last = end && end < today ? end : today;
  const out: string[] = [];
  const cursor =
    s.billing === "yearly"
      ? new Date(last.getFullYear(), 0, 1)
      : new Date(last.getFullYear(), last.getMonth(), 1);
  const first =
    s.billing === "yearly"
      ? new Date(start.getFullYear(), 0, 1)
      : new Date(start.getFullYear(), start.getMonth(), 1);
  while (cursor >= first && out.length < limit) {
    out.push(periodOf(s.billing, cursor));
    if (s.billing === "yearly") cursor.setFullYear(cursor.getFullYear() - 1);
    else cursor.setMonth(cursor.getMonth() - 1);
  }
  return out;
}

export const isPaid = (s: Subscription, period: string) => Boolean(s.payments[period]);

/** Fizetve / nem fizetve egy időszakra. */
export function setPaid(
  data: SubscriptionsData,
  id: Id,
  period: string,
  paid: boolean,
  now = new Date()
): SubscriptionsData {
  return {
    subscriptions: data.subscriptions.map((s) => {
      if (s.id !== id) return s;
      const payments = { ...s.payments };
      if (paid) payments[period] = payments[period] ?? now.toISOString();
      else delete payments[period];
      return { ...s, payments, updatedAt: now.toISOString() };
    }),
  };
}

/** Havi értékre átszámolt díj (éves díj / 12; egyszeri díj nem rendszeres). */
export function monthlyValue(s: Subscription): number {
  if (typeof s.fee !== "number") return 0;
  if (s.billing === "monthly") return s.fee;
  if (s.billing === "yearly") return s.fee / 12;
  return 0;
}

export function stats(data: SubscriptionsData, today: Date) {
  const running = data.subscriptions.filter((s) => isRunning(s, today));
  const recurring = running.filter((s) => s.billing !== "once");
  const due = recurring.filter((s) => typeof s.fee === "number" && s.fee > 0);
  const paid = due.filter((s) => isPaid(s, periodOf(s.billing, today)));
  return {
    active: running.length,
    monthlyRevenue: Math.round(recurring.reduce((sum, s) => sum + monthlyValue(s), 0)),
    dueThisPeriod: due.length,
    paidThisPeriod: paid.length,
    unpaid: due.filter((s) => !paid.includes(s)),
  };
}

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
