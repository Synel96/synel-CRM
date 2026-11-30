import { useCrm } from "@/src/crm/store";
import { emptyExpenses } from "./logic";
import { ADDON_ID, type ExpensesData } from "./types";

/** A bővítmény adatai + módosító függvény (a CRM store-ra épül). */
export function useExpenses() {
  const crm = useCrm();
  const expenses = (crm.data.addons[ADDON_ID] as ExpensesData | undefined) ?? emptyExpenses();
  const update = (fn: (data: ExpensesData) => ExpensesData) =>
    crm.store.updateAddon<ExpensesData>(ADDON_ID, fn);
  return { ...crm, expenses, update };
}
