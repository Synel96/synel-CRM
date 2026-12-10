import { describe, expect, it } from "vitest";
import crmConfig from "@/crm.config";
import { ensureAddonData } from "@/src/crm/addon-data";
import { createRecord } from "@/src/crm/operations";
import { createDemoData } from "@/src/crm/seed";
import { memoryAdapter } from "@/src/crm/storage";
import { createCrmStore } from "@/src/crm/store";
import { emptyData } from "@/src/crm/types";
import realEstateAddon from "./index";
import {
  emptyRealEstate,
  generateOwnId,
  matches,
  matchingProperties,
  normalizeRealEstate,
  onCoreRemove,
  removeProperty,
  saveProperty,
  commissionByMonth,
  commissionOf,
  daysOnMarket,
  linkContact,
  linkDeal,
  priceSteps,
  propertiesOfContact,
  propertyOfDeal,
  realizedCommission,
  saveViewing,
  stats,
  syncPropertyFromDeal,
  totalPriceChange,
  unlinkContact,
  validateOwnId,
  viewingGroups,
} from "./logic";
import { seedRealEstate } from "./seed";
import type { Stage } from "@/src/crm/config";
import type { BuyerSearch, Property, RealEstateData, Viewing } from "./types";

const NOW = new Date(2026, 10, 15, 12);

function property(over: Partial<Property> = {}): Property {
  return {
    id: "p1",
    createdAt: "",
    updatedAt: "",
    statusChangedAt: "",
    listedAt: null,
    priceHistory: [],
    interestedContactIds: [],
    dealIds: [],
    commissionFixed: null,
    custom: {},
    ownId: "RE-1",
    title: "Lakás",
    listingType: "sale",
    propertyType: "flat",
    status: "active",
    price: 60_000_000,
    city: "Budapest",
    district: "XI.",
    street: "",
    houseNumber: "",
    hideAddress: true,
    areaSize: 55,
    lotSize: null,
    roomCount: 2,
    halfRoomCount: null,
    floor: "",
    condition: null,
    heating: null,
    hasElevator: false,
    hasBalcony: false,
    description: "",
    photos: [],
    ownerContactId: null,
    commissionPct: null,
    exclusive: false,
    notes: "",
    ...over,
  };
}

function viewing(over: Partial<Viewing> = {}): Viewing {
  return {
    id: "v1",
    createdAt: "",
    updatedAt: "",
    custom: {},
    propertyId: "p1",
    contactId: "c1",
    at: "2026-11-16T09:00:00.000Z",
    status: "scheduled",
    feedback: null,
    notes: "",
    ...over,
  };
}

function search(over: Partial<BuyerSearch> = {}): BuyerSearch {
  return {
    id: "s1",
    createdAt: "",
    updatedAt: "",
    custom: {},
    contactId: "c1",
    listingType: "sale",
    propertyTypes: [],
    cities: [],
    priceMin: null,
    priceMax: null,
    areaMin: null,
    roomsMin: null,
    active: true,
    notes: "",
    ...over,
  };
}

describe("párosítás", () => {
  it("feltételek nélküli keresés minden aktív, azonos típusú hirdetésre illik", () => {
    expect(matches(search(), property())).toBe(true);
    expect(matches(search({ listingType: "rent" }), property())).toBe(false);
    expect(matches(search(), property({ status: "reserved" }))).toBe(false);
    expect(matches(search({ active: false }), property())).toBe(false);
  });

  it("ár, alapterület, szobaszám és ingatlantípus szerint szűr", () => {
    expect(matches(search({ priceMax: 59_999_999 }), property())).toBe(false);
    expect(matches(search({ priceMin: 50_000_000, priceMax: 60_000_000 }), property())).toBe(true);
    expect(matches(search({ areaMin: 56 }), property())).toBe(false);
    expect(matches(search({ roomsMin: 2 }), property())).toBe(true);
    expect(matches(search({ roomsMin: 3 }), property())).toBe(false);
    expect(matches(search({ propertyTypes: ["house"] }), property())).toBe(false);
    expect(matches(search({ propertyTypes: ["house", "flat"] }), property())).toBe(true);
    expect(matches(search({ areaMin: 10 }), property({ areaSize: null }))).toBe(false);
  });

  it("település / kerület: ékezet-, pont- és kisbetű-független", () => {
    const p = property();
    expect(matches(search({ cities: ["budapest"] }), p)).toBe(true);
    expect(matches(search({ cities: ["Budapest XI"] }), p)).toBe(true);
    expect(matches(search({ cities: ["Budapest XI."] }), p)).toBe(true);
    expect(matches(search({ cities: ["Budapest XII."] }), p)).toBe(false);
    expect(matches(search({ cities: ["Budapest X."] }), p)).toBe(false);
    expect(matches(search({ cities: ["Budaörs", "Budapest XI."] }), p)).toBe(true);
    expect(
      matches(search({ cities: ["Gödöllő"] }), property({ city: "Godollo", district: "" }))
    ).toBe(true);
  });
});

describe("hirdetésazonosító", () => {
  it("ingatlan.com-kompatibilis és egyedi", () => {
    const existing = [property({ ownId: "RE-1" })];
    const id = generateOwnId(existing, NOW.getTime());
    expect(id).toMatch(/^[0-9A-Za-z_-]{1,15}$/);
    expect(generateOwnId([property({ ownId: id })], NOW.getTime())).not.toBe(id);
    expect(validateOwnId("RE-1", existing)).toBe("taken");
    expect(validateOwnId("RE-1", existing, "p1")).toBeNull(); // saját magát nem ütközteti
    expect(validateOwnId("túl hosszú azonosító!", existing)).toBe("format");
  });
});

describe("mentés és törlés", () => {
  it("státuszváltáskor frissül a statusChangedAt", () => {
    let data: RealEstateData = emptyRealEstate();
    const { property: created, data: d1 } = saveProperty(
      data,
      property({ status: "draft" }),
      null,
      new Date("2026-01-01T00:00:00Z")
    );
    data = saveProperty(
      d1,
      { ...created, title: "Új cím" },
      created.id,
      new Date("2026-02-01T00:00:00Z")
    ).data;
    expect(data.properties[0].statusChangedAt).toBe("2026-01-01T00:00:00.000Z");
    data = saveProperty(
      data,
      { ...created, status: "sold" },
      created.id,
      new Date("2026-03-01T00:00:00Z")
    ).data;
    expect(data.properties[0].statusChangedAt).toBe("2026-03-01T00:00:00.000Z");
  });

  it("ingatlan törlésekor a tevékenységei törlődnek, a feladat hivatkozás nélkül marad", () => {
    let core = emptyData();
    core = createRecord(core, "activities", {
      kind: "note",
      body: "x",
      at: "",
      related: { type: "property", id: "p1" },
    }).data;
    core = createRecord(core, "tasks", {
      title: "Fotózás",
      dueDate: null,
      done: false,
      priority: "normal",
      related: { type: "property", id: "p1" },
      notes: "",
    }).data;
    const [re, nextCore] = removeProperty(
      { properties: [property()], searches: [], viewings: [viewing()] },
      core,
      "p1"
    );
    expect(re.properties).toHaveLength(0);
    expect(re.viewings).toHaveLength(0);
    expect(nextCore.activities).toHaveLength(0);
    expect(nextCore.tasks[0].related).toBeNull();
  });

  it("kapcsolat törlésekor a tulajdonos-hivatkozás null, a keresései törlődnek", () => {
    const data = onCoreRemove(
      {
        properties: [property({ ownerContactId: "c1", interestedContactIds: ["c1", "c2"] })],
        searches: [search({ contactId: "c1" }), search({ id: "s2", contactId: "c2" })],
        viewings: [viewing({ contactId: "c1" }), viewing({ id: "v2", contactId: "c2" })],
      },
      "contacts",
      "c1"
    );
    expect(data.properties[0].ownerContactId).toBeNull();
    expect(data.searches.map((s) => s.id)).toEqual(["s2"]);
    expect(data.properties[0].interestedContactIds).toEqual(["c2"]);
    expect(data.viewings.map((v) => v.id)).toEqual(["v2"]);
  });

  it("üzlet törlésekor lekerül az ingatlanról", () => {
    const data = onCoreRemove(
      { properties: [property({ dealIds: ["d1", "d2"] })], searches: [], viewings: [] },
      "deals",
      "d1"
    );
    expect(data.properties[0].dealIds).toEqual(["d2"]);
  });

  it("hiányos mentett adat normalizálása", () => {
    expect(normalizeRealEstate(undefined)).toEqual(emptyRealEstate());
    const p = normalizeRealEstate({
      properties: [{ id: "x", status: "active", price: 5, createdAt: "2026-01-01T00:00:00Z" }],
    }).properties[0];
    expect(p.photos).toEqual([]);
    expect(p.dealIds).toEqual([]);
    expect(p.interestedContactIds).toEqual([]);
    expect(p.commissionFixed).toBeNull();
    expect(p.listedAt).toBe("2026-01-01T00:00:00Z");
    expect(p.priceHistory).toEqual([{ at: "2026-01-01T00:00:00Z", price: 5 }]);
  });
});

describe("mintaadatok és store-integráció", () => {
  it("a mintaadatban vannak párosítások", () => {
    const re = seedRealEstate(createDemoData(crmConfig, NOW));
    const s = stats(re);
    expect(s.active).toBeGreaterThan(0);
    expect(s.matchPairs).toBeGreaterThan(0);
    expect(re.searches.every((x) => matchingProperties(re, x).length > 0)).toBe(true);
  });

  it("utólag bekapcsolt bővítmény üres adattal indul, meglévő adatot nem ír felül", () => {
    const core = createDemoData(crmConfig, NOW);
    const added = ensureAddonData(core, [realEstateAddon], crmConfig, { seed: false });
    expect(added.addons["real-estate"]).toEqual(emptyRealEstate());
    const seeded = ensureAddonData(core, [realEstateAddon], crmConfig, { seed: true });
    const again = ensureAddonData(seeded, [realEstateAddon], crmConfig, { seed: true });
    expect(again.addons["real-estate"]).toEqual(seeded.addons["real-estate"]);
  });

  it("store: kapcsolat törlése a bővítmény adatait is takarítja", async () => {
    const store = createCrmStore(memoryAdapter(), {
      config: crmConfig,
      addons: [realEstateAddon],
      seedDemoData: true,
    });
    await store.start();
    const re = () => store.getState().data.addons["real-estate"] as RealEstateData;
    const owner = re().properties.find((p) => p.ownerContactId)!.ownerContactId!;
    store.remove("contacts", owner);
    expect(re().properties.some((p) => p.ownerContactId === owner)).toBe(false);
    expect(re().searches.some((s) => s.contactId === owner)).toBe(false);
  });
});

const STAGES: Stage[] = [
  { id: "inquiry", label: "Érdeklődés", probability: 10, kind: "open" },
  { id: "deposit", label: "Foglaló", probability: 85, kind: "open" },
  { id: "closed", label: "Adásvétel", probability: 100, kind: "won" },
  { id: "failed", label: "Meghiúsult", probability: 0, kind: "lost" },
];

function coreWithDeal(stageId: string, value = 58_000_000, id = "d1") {
  const core = emptyData();
  core.deals.push({
    id,
    createdAt: "",
    updatedAt: "",
    custom: {},
    title: "Ügylet",
    value,
    stageId,
    contactId: null,
    companyId: null,
    expectedCloseDate: null,
    closedAt: null,
    notes: "",
  });
  return core;
}

const one = (p: Property): RealEstateData => ({ properties: [p], searches: [], viewings: [] });

describe("ár-előzmények és piacon töltött idő", () => {
  it("árváltozáskor új pont, változatlan árnál nem", () => {
    const { data: d1, property: p } = saveProperty(
      emptyRealEstate(),
      property({ price: 70_000_000 }),
      null,
      new Date("2026-01-01T00:00:00Z")
    );
    expect(p.priceHistory).toHaveLength(1);
    expect(p.listedAt).toBe("2026-01-01T00:00:00.000Z");
    let d = saveProperty(d1, { ...p, title: "x" }, p.id, new Date("2026-01-05T00:00:00Z")).data;
    expect(d.properties[0].priceHistory).toHaveLength(1);
    d = saveProperty(d, { ...p, price: 63_000_000 }, p.id, new Date("2026-02-01T00:00:00Z")).data;
    const saved = d.properties[0];
    expect(saved.priceHistory.map((x) => x.price)).toEqual([70_000_000, 63_000_000]);
    expect(totalPriceChange(saved)).toBeCloseTo(-10);
    const steps = priceSteps(saved);
    expect(steps[0]).toMatchObject({ price: 63_000_000, diff: -7_000_000, initial: false });
    expect(steps[1].initial).toBe(true);
  });

  it("előkészítésnél nincs listedAt, az első aktiváláskor beáll", () => {
    const { data: d1, property: p } = saveProperty(
      emptyRealEstate(),
      property({ status: "draft" }),
      null,
      new Date("2026-01-01T00:00:00Z")
    );
    expect(p.listedAt).toBeNull();
    expect(daysOnMarket(p)).toBeNull();
    const d = saveProperty(d1, { ...p, status: "active" }, p.id, new Date("2026-01-10T00:00:00Z"));
    expect(d.property.listedAt).toBe("2026-01-10T00:00:00.000Z");
    expect(daysOnMarket(d.property, new Date("2026-01-20T12:00:00Z"))).toBe(10);
  });

  it("lezárt ingatlannál a lezárásig számol", () => {
    const p = property({
      status: "sold",
      listedAt: "2026-01-01T00:00:00Z",
      statusChangedAt: "2026-01-31T00:00:00Z",
    });
    expect(daysOnMarket(p, new Date("2026-06-01T00:00:00Z"))).toBe(30);
  });
});

describe("jutalék", () => {
  it("fix összeg elsőbbséget élvez a százalékkal szemben", () => {
    expect(commissionOf(property({ commissionPct: 3 }))).toBe(1_800_000);
    expect(commissionOf(property({ commissionPct: 3, commissionFixed: 1_000_000 }))).toBe(
      1_000_000
    );
    expect(commissionOf(property())).toBeNull();
  });

  it("realizált jutalék a megnyert üzlet értékéből, ha van", () => {
    const sold = property({ status: "sold", commissionPct: 3, dealIds: ["d1"] });
    expect(realizedCommission(sold, coreWithDeal("closed"), STAGES)).toBe(1_740_000);
    expect(realizedCommission(sold, emptyData(), STAGES)).toBe(1_800_000);
    expect(realizedCommission(property({ commissionPct: 3 }), emptyData(), STAGES)).toBeNull();
  });

  it("áttekintő: várható és e havi jutalék, havi bontás", () => {
    const data: RealEstateData = {
      properties: [
        property({ id: "a", commissionPct: 3 }),
        property({
          id: "b",
          status: "sold",
          commissionFixed: 500_000,
          statusChangedAt: NOW.toISOString(),
        }),
      ],
      searches: [],
      viewings: [],
    };
    const s = stats(data, emptyData(), STAGES, NOW);
    expect(s.expectedCommission).toBe(1_800_000);
    expect(s.commissionThisMonth).toBe(500_000);
    expect(commissionByMonth(data, emptyData(), STAGES, ["2026-10", "2026-11"])).toEqual([
      0, 500_000,
    ]);
  });
});

describe("ingatlan ↔ üzlet", () => {
  it("egy üzlet egyszerre egy ingatlanhoz tartozik", () => {
    let data: RealEstateData = {
      properties: [property({ id: "a" }), property({ id: "b", ownId: "RE-2" })],
      searches: [],
      viewings: [],
    };
    data = linkDeal(data, "d1", "a");
    expect(propertyOfDeal(data, "d1")?.id).toBe("a");
    data = linkDeal(data, "d1", "b");
    expect(data.properties.find((p) => p.id === "a")!.dealIds).toEqual([]);
    expect(propertyOfDeal(data, "d1")?.id).toBe("b");
    data = linkDeal(data, "d1", null);
    expect(propertyOfDeal(data, "d1")).toBeUndefined();
  });

  it("foglaló → foglalt, megnyert → eladva / kiadva, elvesztett → újra aktív", () => {
    const base = one(property({ dealIds: ["d1"] }));
    const reserved = syncPropertyFromDeal(base, coreWithDeal("deposit"), "d1", STAGES);
    expect(reserved.properties[0].status).toBe("reserved");
    const sold = syncPropertyFromDeal(reserved, coreWithDeal("closed"), "d1", STAGES);
    expect(sold.properties[0].status).toBe("sold");
    const rent = one(property({ dealIds: ["d1"], listingType: "rent" }));
    expect(
      syncPropertyFromDeal(rent, coreWithDeal("closed"), "d1", STAGES).properties[0].status
    ).toBe("rented");
    const lost = syncPropertyFromDeal(reserved, coreWithDeal("failed"), "d1", STAGES);
    expect(lost.properties[0].status).toBe("active");
  });

  it("elvesztett üzlet nem oldja fel a foglalást, ha másik üzlet foglalózott", () => {
    const core = coreWithDeal("failed");
    core.deals.push({ ...coreWithDeal("deposit", 1, "d2").deals[0] });
    const data = one(property({ status: "reserved", dealIds: ["d1", "d2"] }));
    expect(syncPropertyFromDeal(data, core, "d1", STAGES).properties[0].status).toBe("reserved");
  });

  it("visszavont ingatlant és kezdő fázist nem léptet; ismeretlen üzletnél nem változik", () => {
    const withdrawn = one(property({ status: "withdrawn", dealIds: ["d1"] }));
    expect(syncPropertyFromDeal(withdrawn, coreWithDeal("closed"), "d1", STAGES)).toBe(withdrawn);
    const active = one(property({ dealIds: ["d1"] }));
    expect(syncPropertyFromDeal(active, coreWithDeal("inquiry"), "d1", STAGES)).toBe(active);
    expect(syncPropertyFromDeal(active, emptyData(), "d1", STAGES)).toBe(active);
  });
});

describe("ügyfél ↔ ingatlan", () => {
  it("tulajdonosként és érdeklődőként kapcsolható és leválasztható", () => {
    let data = one(property());
    data = linkContact(data, "p1", "c1", "owner");
    data = linkContact(data, "p1", "c2", "interested");
    data = linkContact(data, "p1", "c2", "interested"); // nem duplikál
    expect(data.properties[0].ownerContactId).toBe("c1");
    expect(data.properties[0].interestedContactIds).toEqual(["c2"]);
    expect(propertiesOfContact(data, "c2").interested).toHaveLength(1);
    expect(propertiesOfContact(data, "c1").owned).toHaveLength(1);
    data = unlinkContact(data, "p1", "c2", "interested");
    data = unlinkContact(data, "p1", "c1", "owner");
    expect(data.properties[0].ownerContactId).toBeNull();
    expect(data.properties[0].interestedContactIds).toEqual([]);
  });
});

describe("megtekintések", () => {
  it("mentéskor az érdeklődő az ingatlanhoz kapcsolódik (a tulajdonos nem)", () => {
    let data = one(property({ ownerContactId: "owner" }));
    const input = { ...viewing(), id: undefined } as unknown as Viewing;
    data = saveViewing(data, { ...input, contactId: "c9" }, null, NOW);
    data = saveViewing(data, { ...input, contactId: "owner" }, null, NOW);
    expect(data.viewings).toHaveLength(2);
    expect(data.properties[0].interestedContactIds).toEqual(["c9"]);
  });

  it("csoportosítás: visszajelzésre vár, ma, közelgő, korábbiak", () => {
    const at = (h: number) => new Date(NOW.getTime() + h * 3_600_000).toISOString();
    const g = viewingGroups(
      [
        viewing({ id: "pending", at: at(-2) }),
        viewing({ id: "today", at: at(3) }),
        viewing({ id: "later", at: at(48) }),
        viewing({ id: "done", at: at(-30), status: "done" }),
      ],
      NOW
    );
    expect(g.pending.map((v) => v.id)).toEqual(["pending"]);
    expect(g.today.map((v) => v.id)).toEqual(["today"]);
    expect(g.upcoming.map((v) => v.id)).toEqual(["later"]);
    expect(g.past.map((v) => v.id)).toEqual(["done"]);
    const s = stats(
      { properties: [], searches: [], viewings: [viewing({ at: at(3) }), viewing({ at: at(-2) })] },
      undefined,
      [],
      NOW
    );
    expect(s.upcomingViewings).toBe(1);
    expect(s.pendingFeedback).toBe(1);
  });
});

describe("store: üzlet fázisváltása léptetheti az ingatlant", () => {
  it("a megnyert fázisba húzott üzlet ingatlana eladott lesz", async () => {
    const store = createCrmStore(memoryAdapter(), {
      config: crmConfig,
      addons: [realEstateAddon],
      seedDemoData: true,
    });
    await store.start();
    const re = () => store.getState().data.addons["real-estate"] as RealEstateData;
    const deal = store.getState().data.deals[0];
    const target = re().properties.find((p) => p.status === "active" && p.listingType === "sale")!;
    store.updateAddon<RealEstateData>("real-estate", (d) => linkDeal(d, deal.id, target.id));
    const won = crmConfig.pipeline.find((s) => s.kind === "won")!;
    store.moveDeal(deal.id, won.id);
    expect(re().properties.find((p) => p.id === target.id)!.status).toBe("sold");
  });
});
