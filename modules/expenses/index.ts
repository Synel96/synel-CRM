/*
 * Kiadások bővítmény: ismétlődő (havi / éves) és egyszeri kiadások, névvel,
 * kategóriával, „kifizetve” pipával és számlafeltöltéssel. A Diagramok
 * oldalon a bevételek mellett megjelennek („Bevétel és kiadás havonta”).
 *
 * Bekapcsolás: crm.config.ts → addons: [..., "expenses"]
 * Beállítás: addonSettings: { expenses: { categories: [...], presets: [...] } }
 */
import { ReceiptIcon } from "lucide-react";
import { defineAddon } from "@/src/crm/addons";
import { CompanyExpenses, ContactExpenses, ExpensesDashboardWidget } from "./components/Widgets";
import { xt } from "./i18n";
import {
  byCategory,
  emptyExpenses,
  expensesByMonth,
  expenseStats,
  normalizeExpenses,
  onCoreRemove,
} from "./logic";
import { ADDON_ID, type ExpensesData } from "./types";

export default defineAddon<ExpensesData>({
  id: ADDON_ID,
  name: xt("nav.expenses"),
  group: "business",
  nav: () => [{ id: "expenses", href: "/expenses", label: xt("nav.expenses"), icon: ReceiptIcon }],
  emptyData: emptyExpenses,
  normalize: normalizeExpenses,
  onCoreRemove,
  relatedLabel: (data, ref) =>
    ref.type === "expense" ? data.expenses.find((e) => e.id === ref.id)?.name : undefined,
  relatedHref: (ref) =>
    ref.type === "expense" ? `/expenses?id=${encodeURIComponent(ref.id)}` : undefined,
  summary: (data) => [
    { label: xt("nav.expenses"), count: data.expenses.length },
    { label: xt("widget.active"), count: expenseStats(data, new Date()).active },
  ],
  expenses: (data, _core, months) => [
    {
      id: "expenses",
      label: xt("chart.series"),
      values: expensesByMonth(data, months, new Date()),
    },
  ],
  charts: (data, _core, months) => {
    const rows = byCategory(data, months, new Date());
    return [
      {
        id: "expenses-by-category",
        title: xt("chart.byCategory"),
        description: xt("chart.byCategoryDescription"),
        kind: "bar",
        unit: "money",
        categories: rows.map(([c]) => c),
        categoryLabels: rows.map(([c]) => c),
        series: [{ id: "amount", label: xt("fee"), values: rows.map(([, v]) => v) }],
      },
    ];
  },
  DashboardWidget: ExpensesDashboardWidget,
  ContactPanel: ContactExpenses,
  CompanyPanel: CompanyExpenses,
});
