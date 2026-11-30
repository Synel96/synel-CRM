import { describe, expect, it } from "vitest";
import crmConfig from "@/crm.config";
import type { CrmAddon } from "./addons";
import { buildCharts, lastMonths, monthOfIso, sumByMonth, type ChartLabels } from "./charts";
import { createRecord } from "./operations";
import { emptyData } from "./types";

const TODAY = new Date(2026, 10, 30);
const labels: ChartLabels = {
  month: (m) => m,
  cashflow: "Bevétel és kiadás",
  cashflowDescription: "",
  income: "Bevétel",
  expense: "Kiadás",
  revenue: "Bevétel",
  revenueDescription: "",
  wonDeals: "Megnyert",
  outcomes: "Kimenet",
  won: "Nyert",
  lost: "Elvesztett",
  newContacts: "Új kapcsolatok",
  openPipeline: "Pipeline",
  openPipelineDescription: "",
  value: "Érték",
};

describe("hónapok", () => {
  it("az utolsó N hónap, év határán át is", () => {
    expect(lastMonths(TODAY, 3)).toEqual(["2026-09", "2026-10", "2026-11"]);
    expect(lastMonths(new Date(2026, 0, 15), 2)).toEqual(["2025-12", "2026-01"]);
  });

  it("dátum hónapja; a tartományon kívüli elem kimarad", () => {
    expect(monthOfIso("2026-11-03")).toBe("2026-11");
    expect(monthOfIso(null)).toBeNull();
    const items = [
      { m: "2026-10", v: 5 },
      { m: "2026-11", v: 7 },
      { m: "2025-01", v: 100 },
    ];
    expect(
      sumByMonth(
        items,
        ["2026-10", "2026-11"],
        (i) => i.m,
        (i) => i.v
      )
    ).toEqual([5, 7]);
  });
});

describe("buildCharts", () => {
  const won = crmConfig.pipeline.find((s) => s.kind === "won")!.id;
  const lost = crmConfig.pipeline.find((s) => s.kind === "lost")!.id;
  const open = crmConfig.pipeline.find((s) => s.kind !== "won" && s.kind !== "lost")!.id;
  let data = emptyData();
  const deal = (title: string, stageId: string, value: number, closedAt: string | null) => {
    data = createRecord(data, "deals", {
      title,
      value,
      stageId,
      contactId: null,
      companyId: null,
      expectedCloseDate: null,
      closedAt,
      notes: "",
    }).data;
  };
  deal("A", won, 300_000, "2026-11-05T10:00:00Z");
  deal("B", won, 100_000, "2026-10-05T10:00:00Z");
  deal("C", lost, 50_000, "2026-11-10T10:00:00Z");
  deal("D", open, 80_000, null);
  const months = lastMonths(TODAY, 3);

  it("bevétel, kimenet, új kapcsolatok, nyitott pipeline", () => {
    const charts = buildCharts(data, crmConfig, [], months, labels);
    expect(charts.map((c) => c.id)).toEqual(["revenue", "outcomes", "contacts", "pipeline"]);
    expect(charts[0].series[0].values).toEqual([0, 100_000, 300_000]);
    expect(charts[1].series.map((s) => s.values)).toEqual([
      [0, 1, 1],
      [0, 0, 1],
    ]);
    const pipeline = charts[3];
    expect(pipeline.kind).toBe("bar");
    expect(pipeline.series[0].values[pipeline.categories.indexOf(open)]).toBe(80_000);
  });

  it("bővítmény bevételi sora és saját diagramja", () => {
    const addon = {
      id: "x",
      emptyData: () => ({}),
      revenue: () => [{ id: "fees", label: "Díjak", values: [1, 2, 3] }],
      charts: () => [
        {
          id: "x",
          title: "X",
          kind: "column",
          unit: "count",
          categories: [],
          categoryLabels: [],
          series: [],
        },
      ],
    } as unknown as CrmAddon;
    const charts = buildCharts(data, crmConfig, [addon], months, labels);
    expect(charts[0].series.map((s) => s.id)).toEqual(["won-deals", "fees"]);
    expect(charts.at(-1)!.id).toBe("x");
  });

  it("bővítmény kiadási sora: Bevétel és kiadás diagram az elején", () => {
    const addon = {
      id: "e",
      emptyData: () => ({}),
      expenses: () => [{ id: "x", label: "Kiadás", values: [10, 20, 30] }],
    } as unknown as CrmAddon;
    const charts = buildCharts(data, crmConfig, [addon], months, labels);
    expect(charts[0].id).toBe("cashflow");
    expect(charts[0].series.map((s) => s.values)).toEqual([
      [0, 100_000, 300_000],
      [10, 20, 30],
    ]);
  });

  it("betöltés előtt (nincs még bővítményadat) a bővítmény üres adatot kap", () => {
    const addon = {
      id: "y",
      emptyData: () => ({ items: [] as number[] }),
      revenue: (d: { items: number[] }) => [
        { id: "r", label: "R", values: [d.items.length, 0, 0] },
      ],
    } as unknown as CrmAddon;
    expect(() => buildCharts(emptyData(), crmConfig, [addon], months, labels)).not.toThrow();
  });

  it("kikapcsolt Üzletek modulnál csak az ajánlatokon kívüli diagramok", () => {
    const config = { ...crmConfig, modules: { ...crmConfig.modules, deals: false } };
    expect(buildCharts(data, config, [], months, labels).map((c) => c.id)).toEqual(["contacts"]);
  });
});
