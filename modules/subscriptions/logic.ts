/* A Szerződések bővítmény tiszta logikája (unit-tesztelt). */
import { newId } from "@/src/crm/operations";
import type { Collection, Id } from "@/src/crm/types";
import type {
  Billing,
  PeriodRecord,
  StoredDocument,
  Subscription,
  SubscriptionsData,
} from "./types";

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
      payments: normalizePayments(s.payments),
      documents: Array.isArray(s.documents) ? s.documents : [],
      serviceId: s.serviceId ?? null,
      contactId: s.contactId ?? null,
      companyId: s.companyId ?? null,
      notes: s.notes ?? "",
    })),
  };
}

/** Régi mentés: időszak → fizetés ideje (szöveg); új: { paidAt, invoices }. */
function normalizePayments(raw: unknown): Record<string, PeriodRecord> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, PeriodRecord> = {};
  for (const [period, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value === "string") out[period] = { paidAt: value, invoices: [] };
    else if (value && typeof value === "object") {
      const v = value as Partial<PeriodRecord>;
      out[period] = {
        paidAt: typeof v.paidAt === "string" ? v.paidAt : null,
        invoices: Array.isArray(v.invoices) ? v.invoices : [],
      };
    }
  }
  return out;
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

export const isPaid = (s: Subscription, period: string) => Boolean(s.payments[period]?.paidAt);

export const invoicesOf = (s: Subscription, period: string): StoredDocument[] =>
  s.payments[period]?.invoices ?? [];

function updatePeriod(
  data: SubscriptionsData,
  id: Id,
  period: string,
  fn: (record: PeriodRecord) => PeriodRecord,
  now: Date
): SubscriptionsData {
  return {
    subscriptions: data.subscriptions.map((s) => {
      if (s.id !== id) return s;
      const next = fn(s.payments[period] ?? { paidAt: null, invoices: [] });
      const payments = { ...s.payments };
      // Üres időszakot (nincs fizetve, nincs számla) nem tárolunk.
      if (!next.paidAt && next.invoices.length === 0) delete payments[period];
      else payments[period] = next;
      return { ...s, payments, updatedAt: now.toISOString() };
    }),
  };
}

/** Számla hozzáadása / törlése egy időszakhoz (fizetéstől függetlenül). */
export const addInvoice = (
  data: SubscriptionsData,
  id: Id,
  period: string,
  doc: StoredDocument,
  now = new Date()
) => updatePeriod(data, id, period, (r) => ({ ...r, invoices: [...r.invoices, doc] }), now);

export const removeInvoice = (
  data: SubscriptionsData,
  id: Id,
  period: string,
  docId: Id,
  now = new Date()
) =>
  updatePeriod(
    data,
    id,
    period,
    (r) => ({ ...r, invoices: r.invoices.filter((d) => d.id !== docId) }),
    now
  );

/** Fizetve / nem fizetve egy időszakra. */
export function setPaid(
  data: SubscriptionsData,
  id: Id,
  period: string,
  paid: boolean,
  now = new Date()
): SubscriptionsData {
  return updatePeriod(
    data,
    id,
    period,
    (r) => ({ ...r, paidAt: paid ? (r.paidAt ?? now.toISOString()) : null }),
    now
  );
}

/** Havi értékre átszámolt díj (éves díj / 12; egyszeri díj nem rendszeres). */
export function monthlyValue(s: Subscription): number {
  if (typeof s.fee !== "number") return 0;
  if (s.billing === "monthly") return s.fee;
  if (s.billing === "yearly") return s.fee / 12;
  return 0;
}

/** Aktív, de a kezdete még a jövőben van (pl. jövő hónaptól indul). */
export function isUpcoming(s: Subscription, today: Date): boolean {
  const start = parseDay(s.startDate);
  return s.status === "active" && start !== null && start > today;
}

/**
 * Összesítés az aktuális időszakra. Esedékes: minden futó, díjas tétel a
 * mostani időszakában (havi díj e hónapban, éves díj idén, egyszeri tétel).
 */
export function stats(data: SubscriptionsData, today: Date) {
  const running = data.subscriptions.filter((s) => isRunning(s, today));
  const recurring = running.filter((s) => s.billing !== "once");
  const due = running.filter((s) => typeof s.fee === "number" && s.fee > 0);
  const paid = due.filter((s) => isPaid(s, periodOf(s.billing, today)));
  const unpaid = due.filter((s) => !paid.includes(s));
  const upcoming = data.subscriptions.filter((s) => isUpcoming(s, today));
  const sum = (list: Subscription[]) => list.reduce((total, s) => total + (s.fee ?? 0), 0);
  return {
    active: running.length,
    monthlyRevenue: Math.round(recurring.reduce((total, s) => total + monthlyValue(s), 0)),
    /** Esedékes összeg és tételszám ebben az időszakban. */
    expected: sum(due),
    dueThisPeriod: due.length,
    /** Ebből már kifizetve. */
    received: sum(paid),
    paidThisPeriod: paid.length,
    /** Utalásra vár. */
    outstanding: sum(unpaid),
    unpaid,
    /** Később induló szerződések (havi értéken). */
    upcoming,
    upcomingMonthly: Math.round(upcoming.reduce((total, s) => total + monthlyValue(s), 0)),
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

/** Az időszak melyik hónapra esik (éves díj: a kezdés hónapjában; egyszeri: a kezdetkor). */
export function periodMonth(s: Subscription, period: string): string | null {
  const startMonth = (s.startDate ?? s.createdAt).slice(5, 7);
  if (period === "once") return (s.startDate ?? s.createdAt).slice(0, 7);
  if (/^\d{4}$/.test(period)) return `${period}-${startMonth}`;
  return period;
}

/** Befolyt díjak hónaponként (a fizetés hónapjában). */
export function receivedByMonth(data: SubscriptionsData, months: string[]): number[] {
  const index = new Map(months.map((m, i) => [m, i]));
  const values = months.map(() => 0);
  for (const s of data.subscriptions) {
    for (const record of Object.values(s.payments)) {
      const m = record.paidAt ? monthOfDate(record.paidAt) : null;
      const i = m ? index.get(m) : undefined;
      if (i !== undefined) values[i] += s.fee ?? 0;
    }
  }
  return values;
}

/** Esedékes díjak hónaponként: kifizetve / még nincs (az időszak hónapjában). */
export function feesByMonth(data: SubscriptionsData, months: string[], today: Date) {
  const index = new Map(months.map((m, i) => [m, i]));
  const paid = months.map(() => 0);
  const unpaid = months.map(() => 0);
  for (const s of data.subscriptions) {
    if (typeof s.fee !== "number" || s.fee <= 0 || s.status === "paused") continue;
    for (const period of duePeriods(s, today, 36)) {
      const m = periodMonth(s, period);
      const i = m ? index.get(m) : undefined;
      if (i === undefined) continue;
      if (isPaid(s, period)) paid[i] += s.fee;
      else unpaid[i] += s.fee;
    }
  }
  return { paid, unpaid };
}

function monthOfDate(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
