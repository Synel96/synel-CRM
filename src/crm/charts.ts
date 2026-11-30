/*
 * Diagramok adatai (tiszta logika, unit-tesztelt). A Diagramok oldal ezekből
 * rajzol; a bővítmények saját diagramot (`charts`) és bevételi sort
 * (`revenue`, a „Bevétel havonta” diagramba) adhatnak hozzá.
 */
import type { CrmAddon } from "./addons";
import type { CrmConfig } from "./config";
import type { CrmData } from "./types";

/** Egy adatsor: értékek a kategóriák (pl. hónapok) sorrendjében. */
export type ChartSeries = { id: string; label: string; values: number[] };

export type ChartSpec = {
  id: string;
  title: string;
  /** Rövid magyarázat a cím alatt. */
  description?: string;
  /** "column": függőleges oszlopok (idősor); "bar": vízszintes sávok (kategóriák). */
  kind: "column" | "bar";
  unit: "money" | "count";
  /** Halmozott oszlopok (az adatsorok összeadódnak). */
  stacked?: boolean;
  /** Kategóriák kulcsa (pl. "2026-11") és felirata. */
  categories: string[];
  categoryLabels: string[];
  series: ChartSeries[];
};

const pad = (n: number) => String(n).padStart(2, "0");

/** Hónap-kulcs helyi idő szerint: „2026-11”. */
export const monthOf = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;

/** ISO időbélyeg vagy YYYY-MM-DD dátum hónapja (helyi idő szerint). */
export function monthOfIso(value: string | null | undefined): string | null {
  if (!value) return null;
  const d = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
  return Number.isNaN(d.getTime()) ? null : monthOf(d);
}

/** Az utolsó `count` hónap kulcsa, a legrégebbi elöl, az aktuálissal bezárólag. */
export function lastMonths(today: Date, count: number): string[] {
  const out: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    out.push(monthOf(new Date(today.getFullYear(), today.getMonth() - i, 1)));
  }
  return out;
}

/** Összegzés hónaponként: minden elemhez egy hónap és egy érték. */
export function sumByMonth<T>(
  items: T[],
  months: string[],
  monthFn: (item: T) => string | null,
  valueFn: (item: T) => number = () => 1
): number[] {
  const index = new Map(months.map((m, i) => [m, i]));
  const values = months.map(() => 0);
  for (const item of items) {
    const m = monthFn(item);
    const i = m ? index.get(m) : undefined;
    if (i !== undefined) values[i] += valueFn(item);
  }
  return values;
}

/** Bővítmények adatai a hookokhoz (a bővítmény saját adatát kapja). */
const addonData = (data: CrmData, addon: CrmAddon) => data.addons[addon.id] ?? addon.emptyData();

export type ChartLabels = {
  month: (key: string) => string;
  cashflow: string;
  cashflowDescription: string;
  income: string;
  expense: string;
  revenue: string;
  revenueDescription: string;
  wonDeals: string;
  outcomes: string;
  won: string;
  lost: string;
  newContacts: string;
  openPipeline: string;
  openPipelineDescription: string;
  value: string;
};

/** A mag diagramjai + a bővítményeké, a megadott hónapokra. */
export function buildCharts(
  data: CrmData,
  config: CrmConfig,
  addons: CrmAddon[],
  months: string[],
  labels: ChartLabels
): ChartSpec[] {
  const monthLabels = months.map(labels.month);
  const stageKind = new Map(config.pipeline.map((s) => [s.id, s.kind]));
  const charts: ChartSpec[] = [];
  const deals = config.modules.deals ? data.deals : [];

  const revenue: ChartSeries[] = [];
  if (config.modules.deals) {
    revenue.push({
      id: "won-deals",
      label: labels.wonDeals,
      values: sumByMonth(
        deals.filter((d) => stageKind.get(d.stageId) === "won"),
        months,
        (d) => monthOfIso(d.closedAt),
        (d) => d.value
      ),
    });
  }
  for (const addon of addons) {
    revenue.push(...(addon.revenue?.(addonData(data, addon), data, months) ?? []));
  }
  const expenses: ChartSeries[] = [];
  for (const addon of addons) {
    expenses.push(...(addon.expenses?.(addonData(data, addon), data, months) ?? []));
  }
  // Bevétel és kiadás egymás mellett (egy tengely, csoportosítva), ha van kiadás.
  if (expenses.length) {
    const total = (list: ChartSeries[]) =>
      months.map((_, i) => list.reduce((sum, s) => sum + s.values[i], 0));
    charts.push({
      id: "cashflow",
      title: labels.cashflow,
      description: labels.cashflowDescription,
      kind: "column",
      unit: "money",
      categories: months,
      categoryLabels: monthLabels,
      series: [
        { id: "income", label: labels.income, values: total(revenue) },
        { id: "expense", label: labels.expense, values: total(expenses) },
      ],
    });
  }

  if (revenue.length) {
    charts.push({
      id: "revenue",
      title: labels.revenue,
      description: labels.revenueDescription,
      kind: "column",
      unit: "money",
      stacked: true,
      categories: months,
      categoryLabels: monthLabels,
      series: revenue,
    });
  }

  if (config.modules.deals) {
    const closed = (kind: "won" | "lost") =>
      sumByMonth(
        deals.filter((d) => stageKind.get(d.stageId) === kind),
        months,
        (d) => monthOfIso(d.closedAt)
      );
    charts.push({
      id: "outcomes",
      title: labels.outcomes,
      kind: "column",
      unit: "count",
      categories: months,
      categoryLabels: monthLabels,
      series: [
        { id: "won", label: labels.won, values: closed("won") },
        { id: "lost", label: labels.lost, values: closed("lost") },
      ],
    });
  }

  charts.push({
    id: "contacts",
    title: labels.newContacts,
    kind: "column",
    unit: "count",
    categories: months,
    categoryLabels: monthLabels,
    series: [
      {
        id: "contacts",
        label: labels.newContacts,
        values: sumByMonth(data.contacts, months, (c) => monthOfIso(c.createdAt)),
      },
    ],
  });

  if (config.modules.deals) {
    const open = config.pipeline.filter((s) => s.kind !== "won" && s.kind !== "lost");
    charts.push({
      id: "pipeline",
      title: labels.openPipeline,
      description: labels.openPipelineDescription,
      kind: "bar",
      unit: "money",
      categories: open.map((s) => s.id),
      categoryLabels: open.map((s) => s.label),
      series: [
        {
          id: "value",
          label: labels.value,
          values: open.map((s) =>
            deals.filter((d) => d.stageId === s.id).reduce((sum, d) => sum + d.value, 0)
          ),
        },
      ],
    });
  }

  for (const addon of addons) {
    charts.push(...(addon.charts?.(addonData(data, addon), data, months) ?? []));
  }
  return charts;
}
