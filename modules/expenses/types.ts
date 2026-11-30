import type { Billable } from "@/src/crm/billing";
import type { Id } from "@/src/crm/types";

export const ADDON_ID = "expenses";

/** Egy kiadás: ismétlődő (havi / éves) vagy egyszeri. */
export interface Expense extends Billable {
  /** Kategória, pl. „Tárhely és domain” (a config adja a listát). */
  category: string;
  /** Kinek fizetünk (szolgáltató, partner) – szabad szöveg, ha nincs a CRM-ben. */
  vendor: string;
  /** Kapcsolódó kapcsolat / cég a CRM-ből (pl. alvállalkozó), ha van. */
  contactId: Id | null;
  companyId: Id | null;
}

export interface ExpensesData {
  expenses: Expense[];
}
