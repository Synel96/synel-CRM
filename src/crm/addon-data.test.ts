import { describe, expect, it } from "vitest";
import crmConfig from "@/crm.config";
import { applyCoreSave } from "./addon-data";
import { defineAddon } from "./addons";
import { memoryAdapter } from "./storage";
import { createCrmStore } from "./store";
import { emptyData } from "./types";

/** Teszt-bővítmény: számolja, hányszor mentettek üzletet. */
const counter = defineAddon<{ saves: string[] }>({
  id: "counter",
  name: "Counter",
  nav: () => [],
  emptyData: () => ({ saves: [] }),
  onCoreSave: (data, collection, id) =>
    collection === "deals" ? { saves: [...data.saves, id] } : data,
});

describe("onCoreSave", () => {
  it("a bővítmény reagálhat egy mag-rekord mentésére; ha nem változtat, az adat ugyanaz marad", () => {
    const data = { ...emptyData(), addons: { counter: { saves: [] } } };
    const next = applyCoreSave(data, [counter], "deals", "d1");
    expect(next.addons.counter).toEqual({ saves: ["d1"] });
    expect(applyCoreSave(data, [counter], "contacts", "c1")).toBe(data);
  });

  it("store: létrehozás, módosítás és fázisváltás is meghívja", async () => {
    const store = createCrmStore(memoryAdapter(), {
      config: crmConfig,
      addons: [counter],
      seedDemoData: false,
    });
    await store.start();
    const deal = store.create("deals", {
      title: "Teszt",
      value: 1,
      stageId: crmConfig.pipeline[0].id,
      contactId: null,
      companyId: null,
      expectedCloseDate: null,
      closedAt: null,
      notes: "",
    });
    store.update("deals", deal.id, { value: 2 });
    store.moveDeal(deal.id, crmConfig.pipeline[1].id);
    expect((store.getState().data.addons.counter as { saves: string[] }).saves).toEqual([
      deal.id,
      deal.id,
      deal.id,
    ]);
  });
});
