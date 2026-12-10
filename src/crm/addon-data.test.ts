import { describe, expect, it } from "vitest";
import crmConfig from "@/crm.config";
import { applyCoreSave, ensureAddonData } from "./addon-data";
import { activeAddonData } from "./addon-registry";
import { contentOptions, seedContentOptions } from "./content/fields";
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

describe("kikapcsolt bővítmények adatai", () => {
  const seen: string[][] = [];
  const reader = defineAddon<{ ok: true }>({
    id: "reader",
    name: "Reader",
    nav: () => [],
    emptyData: () => ({ ok: true }),
    seed: (core) => {
      seen.push(Object.keys(core.addons));
      return { ok: true };
    },
  });

  it("a seed csak a bekapcsolt bővítmények adatait látja, a régi adat megmarad", () => {
    const data = { ...emptyData(), addons: { counter: { saves: ["x"] }, old: { items: [] } } };
    const next = ensureAddonData(data, [counter, reader], crmConfig, { seed: true });
    expect(seen.at(-1)).toEqual(["counter"]);
    // a kikapcsolt bővítmény adata nem vész el: visszakapcsoláskor visszajön
    expect(next.addons.old).toEqual({ items: [] });
  });

  it("más modul csak bekapcsolt bővítmény adatait kapja meg", () => {
    const data = { ...emptyData(), addons: { "nincs-ilyen": { items: [{ id: "a" }] } } };
    expect(activeAddonData(data, "nincs-ilyen")).toBeUndefined();
    expect(contentOptions(data, "nincs-ilyen")).toEqual([]);
    expect(seedContentOptions(data, "nincs-ilyen")).toHaveLength(1);
  });
});

describe("törlés kikapcsolt bővítménnyel", () => {
  const owner = defineAddon<{ ownerId: string | null }>({
    id: "owner",
    name: "Owner",
    nav: () => [],
    emptyData: () => ({ ownerId: null }),
    onCoreRemove: (d, collection, id) =>
      collection === "contacts" && d.ownerId === id ? { ownerId: null } : d,
  });

  it("a kikapcsolt bővítmény adatából is eltűnik a törölt kapcsolat", async () => {
    const adapter = memoryAdapter();
    const store = createCrmStore(adapter, {
      config: crmConfig,
      addons: [],
      cleanupAddons: [owner],
      seedDemoData: false,
    });
    await store.start();
    const c = store.create("contacts", {
      firstName: "Teszt",
      lastName: "Elek",
      email: "",
      phone: "",
      companyId: null,
      tags: [],
      notes: "",
      custom: {},
    } as never);
    store.replaceAll({ ...store.getState().data, addons: { owner: { ownerId: c.id } } } as never);
    store.remove("contacts", c.id);
    expect(store.getState().data.addons.owner).toEqual({ ownerId: null });
  });
});
