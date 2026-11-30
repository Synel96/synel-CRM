import type { Billable } from "@/src/crm/billing";

export const ADDON_ID = "expenses";

/** Egy kiadás: ismétlődő (havi / éves) vagy egyszeri. */
export interface Expense extends Billable {
  /** Kategória, pl. „Tárhely és domain” (a config adja a listát). */
  category: string;
  /** Kinek fizetünk (szolgáltató, partner). */
  vendor: string;
}

export interface ExpensesData {
  expenses: Expense[];
}
