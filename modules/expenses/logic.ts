/* A Kiadások bővítmény logikája; a közös rész a magban (src/crm/billing.ts). */
import crmConfig from "@/crm.config";
import { billingStats, dueByMonth, normalizeBillable, type Billing } from "@/src/crm/billing";
import { newId } from "@/src/crm/operations";
import { contactName } from "@/src/crm/operations";
import type { Collection, CrmData, Id } from "@/src/crm/types";
import type { Expense, ExpensesData } from "./types";

export const emptyExpenses = (): ExpensesData => ({ expenses: [] });

export function normalizeExpenses(raw: unknown): ExpensesData {
  const v = (raw ?? {}) as Partial<ExpensesData>;
  const list = Array.isArray(v.expenses) ? v.expenses : [];
  return {
    expenses: list.map((e) =>
      normalizeBillable({
        ...e,
        category: e.category ?? "",
        vendor: e.vendor ?? "",
        contactId: e.contactId ?? null,
        companyId: e.companyId ?? null,
      })
    ),
  };
}

export const DEFAULT_CATEGORIES = [
  "Tárhely és domain",
  "Szoftver és előfizetés",
  "Hirdetés",
  "Könyvelés és adminisztráció",
  "Eszköz",
  "Iroda és rezsi",
  "Egyéb",
];

/** A választható kategóriák: crm.config → addonSettings.expenses.categories. */
export function categories(): string[] {
  const v = crmConfig.addonSettings.expenses?.categories;
  return Array.isArray(v) && v.every((x) => typeof x === "string")
    ? (v as string[])
    : DEFAULT_CATEGORIES;
}

export type ExpensePreset = {
  name: string;
  fee?: number | null;
  billing?: Billing;
  category?: string;
};

/** Gyorsválasztó: addonSettings.expenses.presets + „Egyszeri kiadás”. */
export function presets(): ExpensePreset[] {
  const raw = crmConfig.addonSettings.expenses?.presets;
  const list = Array.isArray(raw)
    ? raw.filter(
        (p): p is ExpensePreset => typeof p === "object" && p !== null && typeof p.name === "string"
      )
    : [];
  return [...list, { name: "", billing: "once" }];
}

export type ExpenseInput = Omit<
  Expense,
  "id" | "createdAt" | "updatedAt" | "payments" | "documents"
>;

export function saveExpense(
  data: ExpensesData,
  input: ExpenseInput,
  id: Id | null,
  now = new Date()
): { data: ExpensesData; expense: Expense } {
  const ts = now.toISOString();
  const existing = id ? data.expenses.find((e) => e.id === id) : undefined;
  if (id && !existing) throw new Error(`Kiadás nem található: ${id}`);
  const expense: Expense = existing
    ? { ...existing, ...input, id: existing.id, updatedAt: ts }
    : { ...input, id: newId(), createdAt: ts, updatedAt: ts, payments: {}, documents: [] };
  return {
    expense,
    data: {
      expenses: existing
        ? data.expenses.map((e) => (e.id === expense.id ? expense : e))
        : [...data.expenses, expense],
    },
  };
}

export const removeExpense = (data: ExpensesData, id: Id): ExpensesData => ({
  expenses: data.expenses.filter((e) => e.id !== id),
});

export const updateExpense = (
  data: ExpensesData,
  id: Id,
  fn: (e: Expense) => Expense
): ExpensesData => ({
  expenses: data.expenses.map((e) => (e.id === id ? fn(e) : e)),
});

/** Kapcsolat vagy cég törlésekor a hivatkozás kiürül (a kiadás megmarad). */
export function onCoreRemove(data: ExpensesData, collection: Collection, id: Id): ExpensesData {
  const key =
    collection === "contacts" ? "contactId" : collection === "companies" ? "companyId" : null;
  if (!key) return data;
  return { expenses: data.expenses.map((e) => (e[key] === id ? { ...e, [key]: null } : e)) };
}

/** Egy kapcsolat vagy cég kiadásai. */
export const expensesOf = (data: ExpensesData, ref: { contactId?: Id; companyId?: Id }) =>
  data.expenses.filter(
    (e) =>
      (ref.contactId && e.contactId === ref.contactId) ||
      (ref.companyId && e.companyId === ref.companyId)
  );

/** Kinek fizetünk: a kapcsolt kapcsolat / cég neve, különben a szabad szöveg. */
export function payeeLabel(core: CrmData, e: Expense): string {
  const contact = core.contacts.find((c) => c.id === e.contactId);
  const company = core.companies.find((c) => c.id === e.companyId);
  const linked = [contact ? contactName(contact, crmConfig.locale) : "", company?.name ?? ""]
    .filter(Boolean)
    .join(" · ");
  return linked || e.vendor;
}

export const expenseStats = (data: ExpensesData, today: Date) => billingStats(data.expenses, today);

/** Kiadások hónaponként (esedékesség szerint, kifizetve vagy sem). */
export function expensesByMonth(data: ExpensesData, months: string[], today: Date): number[] {
  const { paid, unpaid } = dueByMonth(data.expenses, months, today);
  return paid.map((v, i) => v + unpaid[i]);
}

/** Kiadások kategóriánként a megadott hónapokban (esedékesség szerint). */
export function byCategory(data: ExpensesData, months: string[], today: Date) {
  const totals = new Map<string, number>();
  for (const e of data.expenses) {
    const sum = expensesByMonth({ expenses: [e] }, months, today).reduce((a, b) => a + b, 0);
    if (sum > 0) totals.set(e.category || "—", (totals.get(e.category || "—") ?? 0) + sum);
  }
  return [...totals.entries()].sort((a, b) => b[1] - a[1]);
}
