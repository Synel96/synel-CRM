import type { CrmData } from "@/src/crm/types";
import { emptyRealEstate, linkDeal, saveProperty, saveSearch, saveViewing } from "./logic";
import type { Property, RealEstateData, Viewing } from "./types";

type Demo = Omit<
  Property,
  | "id"
  | "createdAt"
  | "updatedAt"
  | "statusChangedAt"
  | "ownerContactId"
  | "custom"
  | "photos"
  | "listedAt"
  | "priceHistory"
  | "interestedContactIds"
  | "dealIds"
  | "commissionFixed"
> & { commissionFixed?: number };

/**
 * A minta-előzmények: hány napja került piacra, korábbi (magasabb) ár és
 * annak dátuma, illetve a lezárás napja (eladott ingatlannál).
 */
const HISTORY: Record<
  string,
  { listed: number; firstPrice?: number; reducedAt?: number; closed?: number }
> = {
  "RE-1001": { listed: 64, firstPrice: 69_900_000, reducedAt: 21 },
  "RE-1002": { listed: 38 },
  "RE-1003": { listed: 12 },
  "RE-1004": { listed: 45 },
  "RE-1005": { listed: 97, firstPrice: 36_900_000, reducedAt: 30 },
  "RE-1006": { listed: 130, firstPrice: 84_000_000, reducedAt: 60, closed: 9 },
};

/** Melyik minta-üzlet melyik ingatlanhoz tartozik (a profil üzletcímei alapján). */
const DEAL_LINKS: [string, string][] = [
  ["Panorámás lakás", "RE-1001"],
  ["Kertes ház Budaörsön", "RE-1002"],
  ["Váci úti lakás", "RE-1003"],
  ["Belvárosi iroda", "RE-1004"],
];

const base = {
  street: "",
  houseNumber: "",
  hideAddress: true,
  lotSize: null,
  halfRoomCount: null,
  hasElevator: false,
  hasBalcony: false,
  commissionPct: 3,
  exclusive: false,
  notes: "",
} as const;

const DEMO: Demo[] = [
  {
    ...base,
    ownId: "RE-1001",
    title: "Panorámás, felújított lakás a Gellérthegy lábánál",
    listingType: "sale",
    propertyType: "flat",
    status: "active",
    price: 64_900_000,
    city: "Budapest",
    district: "XI.",
    street: "Bartók Béla út",
    areaSize: 58,
    roomCount: 2,
    floor: "4",
    condition: "renovated",
    heating: "gas_boiler",
    hasElevator: true,
    hasBalcony: true,
    exclusive: true,
    description: "Világos, csendes, udvari erkélyes lakás, közvetlenül a villamosmegálló mellett.",
  },
  {
    ...base,
    ownId: "RE-1002",
    title: "Kertes családi ház Budaörsön",
    listingType: "sale",
    propertyType: "house",
    status: "active",
    price: 149_000_000,
    city: "Budaörs",
    district: "",
    areaSize: 164,
    lotSize: 720,
    roomCount: 5,
    floor: "",
    condition: "good",
    heating: "heat_pump",
    description: "Csendes utcában, dupla garázzsal, gondozott kerttel.",
  },
  {
    ...base,
    ownId: "RE-1003",
    title: "Kiadó újépítésű lakás a Váci úton",
    listingType: "rent",
    propertyType: "flat",
    status: "active",
    price: 340_000,
    city: "Budapest",
    district: "XIII.",
    areaSize: 45,
    roomCount: 1,
    halfRoomCount: 1,
    floor: "6",
    condition: "new",
    heating: "district",
    hasElevator: true,
    hasBalcony: true,
    commissionPct: 50,
    description: "Bútorozott, gépesített, mélygarázs-beállóval bérelhető.",
  },
  {
    ...base,
    ownId: "RE-1004",
    title: "Belvárosi iroda tárgyalóval",
    listingType: "rent",
    propertyType: "office",
    status: "reserved",
    price: 890_000,
    city: "Budapest",
    district: "V.",
    areaSize: 120,
    roomCount: 4,
    floor: "2",
    condition: "renovated",
    heating: "district",
    hasElevator: true,
    description: "Reprezentatív iroda a Szabadság tér közelében.",
  },
  {
    ...base,
    ownId: "RE-1005",
    title: "Felújítandó téglalakás Szegeden",
    listingType: "sale",
    propertyType: "flat",
    status: "active",
    price: 32_500_000,
    city: "Szeged",
    district: "",
    areaSize: 62,
    roomCount: 2,
    halfRoomCount: 1,
    floor: "1",
    condition: "needs_renovation",
    heating: "gas_convector",
    commissionFixed: 1_200_000,
    description: "Egyetemhez közel, befektetésnek is ideális.",
  },
  {
    ...base,
    ownId: "RE-1006",
    title: "Balatoni nyaraló vízparthoz közel",
    listingType: "sale",
    propertyType: "holiday",
    status: "sold",
    price: 78_000_000,
    city: "Siófok",
    district: "",
    areaSize: 86,
    lotSize: 410,
    roomCount: 3,
    floor: "",
    condition: "good",
    heating: "electric",
    description: "Eladva – referencia.",
  },
];

const DAY = 24 * 60 * 60 * 1000;

export function seedRealEstate(core: CrmData, now = new Date()): RealEstateData {
  let data = emptyRealEstate();
  const contacts = core.contacts;
  const owner = (i: number) => contacts[i % Math.max(1, contacts.length)]?.id ?? null;
  const ago = (days: number) => new Date(now.getTime() - days * DAY);

  DEMO.forEach((p, i) => {
    const h = HISTORY[p.ownId] ?? { listed: 30 };
    const finalStatus = p.status;
    // Piacra kerülés (a kezdő árral, aktívként) …
    const created = saveProperty(
      data,
      {
        ...p,
        status: "active",
        price: h.firstPrice ?? p.price,
        photos: [],
        ownerContactId: owner(i),
        custom: {},
      },
      null,
      ago(h.listed)
    );
    data = created.data;
    const id = created.property.id;
    const current = () => data.properties.find((x) => x.id === id)!;
    // … árcsökkentés …
    if (h.firstPrice && h.reducedAt !== undefined) {
      data = saveProperty(data, { ...current(), price: p.price }, id, ago(h.reducedAt)).data;
    }
    // … és a mostani státusz (pl. foglalt, eladva).
    if (finalStatus !== "active") {
      const at = ago(h.closed ?? Math.max(1, Math.floor(h.listed / 3)));
      data = saveProperty(data, { ...current(), status: finalStatus }, id, at).data;
    }
  });

  const searches = [
    {
      listingType: "sale" as const,
      propertyTypes: ["flat"],
      cities: ["Budapest XI.", "Budapest XII."],
      priceMin: null,
      priceMax: 70_000_000,
      areaMin: 50,
      roomsMin: 2,
    },
    {
      listingType: "rent" as const,
      propertyTypes: ["flat"],
      cities: ["Budapest"],
      priceMin: null,
      priceMax: 400_000,
      areaMin: null,
      roomsMin: 1,
    },
    {
      listingType: "sale" as const,
      propertyTypes: ["house"],
      cities: ["Budaörs", "Törökbálint"],
      priceMin: 100_000_000,
      priceMax: 160_000_000,
      areaMin: 120,
      roomsMin: 4,
    },
  ];
  searches.forEach((s, i) => {
    data = saveSearch(
      data,
      { ...s, contactId: owner(i + 3), active: true, notes: "", custom: {} },
      null
    );
  });

  // Ügyletek ↔ ingatlanok.
  const byOwnId = (ownId: string) => data.properties.find((p) => p.ownId === ownId);
  for (const [prefix, ownId] of DEAL_LINKS) {
    const deal = core.deals.find((d) => d.title.startsWith(prefix));
    const property = byOwnId(ownId);
    if (deal && property) data = linkDeal(data, deal.id, property.id, now);
  }

  // Megtekintések: a keresők (vevők / bérlők) nézik meg az illeszkedő ingatlanokat.
  const at = (days: number, hour: number) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, hour, 0, 0);
    return d.toISOString();
  };
  const viewings: [
    string,
    number,
    number,
    number,
    Viewing["status"],
    Viewing["feedback"],
    string,
  ][] = [
    ["RE-1001", 3, -12, 10, "done", "liked", "Tetszett a kilátás, a fürdőszobát felújítaná."],
    ["RE-1001", 3, -1, 17, "scheduled", null, "Második megtekintés, a párjával jön."],
    ["RE-1003", 4, -6, 18, "done", "offer", "Március 1-jétől bérelné, 12 hónapra."],
    ["RE-1003", 4, 0, 18, "scheduled", null, ""],
    ["RE-1002", 5, 2, 11, "scheduled", null, "Kertet és garázst külön meg akarja nézni."],
    ["RE-1005", 6, -20, 15, "no_show", null, "Nem jött el, nem veszi fel a telefont."],
    ["RE-1002", 6, 5, 16, "scheduled", null, ""],
  ];
  viewings.forEach(([ownId, contactIndex, days, hour, status, feedback, notes]) => {
    const property = byOwnId(ownId);
    const contactId = owner(contactIndex);
    if (!property || !contactId) return;
    data = saveViewing(
      data,
      {
        propertyId: property.id,
        contactId,
        at: at(days, hour),
        status,
        feedback,
        notes,
        custom: {},
      },
      null,
      now
    );
  });

  return data;
}
