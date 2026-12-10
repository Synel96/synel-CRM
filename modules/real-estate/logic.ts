/* Az ingatlanos bővítmény tiszta üzleti logikája (unit-tesztelt). */
import type { Stage } from "@/src/crm/config";
import { detachRelated, newId } from "@/src/crm/operations";
import type { Collection, CrmData, Deal, Id } from "@/src/crm/types";
import {
  CLOSED_STATUSES,
  type BuyerSearch,
  type Property,
  type PropertyStatus,
  type RealEstateData,
  type Viewing,
} from "./types";

export const emptyRealEstate = (): RealEstateData => ({
  properties: [],
  searches: [],
  viewings: [],
});

const ids = (v: unknown): Id[] =>
  Array.isArray(v) ? v.filter((x): x is Id => typeof x === "string") : [];

/** Egy ingatlan hiányzó mezőinek pótlása (régebbi mentésekhez). */
export function normalizeProperty(raw: Property): Property {
  const p = raw as Partial<Property> & Property;
  const history = Array.isArray(p.priceHistory)
    ? p.priceHistory.filter((x) => x && typeof x.price === "number" && typeof x.at === "string")
    : [];
  return {
    ...p,
    photos: Array.isArray(p.photos) ? p.photos : [],
    interestedContactIds: ids(p.interestedContactIds),
    dealIds: ids(p.dealIds),
    commissionFixed: typeof p.commissionFixed === "number" ? p.commissionFixed : null,
    listedAt:
      typeof p.listedAt === "string" ? p.listedAt : p.status === "draft" ? null : p.createdAt,
    priceHistory: history.length ? history : [{ at: p.createdAt, price: p.price }],
  };
}

/** Betöltött adat normalizálása (régi/hiányos mentésekhez). */
export function normalizeRealEstate(raw: unknown): RealEstateData {
  const v = (raw ?? {}) as Partial<RealEstateData>;
  return {
    properties: Array.isArray(v.properties) ? v.properties.map(normalizeProperty) : [],
    searches: Array.isArray(v.searches) ? v.searches : [],
    viewings: Array.isArray(v.viewings) ? v.viewings : [],
  };
}

export const OWN_ID_PATTERN = /^[0-9A-Za-z_-]{1,15}$/;

/** Egyedi, ingatlan.com-kompatibilis azonosító (pl. "RE-M3K9Q2"). */
export function generateOwnId(existing: { ownId: string }[], now = Date.now()): string {
  const taken = new Set(existing.map((p) => p.ownId));
  let n = now;
  for (;;) {
    const id = `RE-${n.toString(36).toUpperCase().slice(-6)}`;
    if (!taken.has(id)) return id;
    n += 1;
  }
}

export function validateOwnId(ownId: string, existing: Property[], selfId?: Id): string | null {
  if (!OWN_ID_PATTERN.test(ownId)) return "format";
  if (existing.some((p) => p.ownId === ownId && p.id !== selfId)) return "taken";
  return null;
}

/** A rendszer által vezetett mezők (listedAt, priceHistory, kapcsolások) megadása opcionális. */
type NewProperty = Omit<
  Property,
  | "id"
  | "createdAt"
  | "updatedAt"
  | "statusChangedAt"
  | "listedAt"
  | "priceHistory"
  | "interestedContactIds"
  | "dealIds"
  | "commissionFixed"
> &
  Partial<
    Pick<
      Property,
      "listedAt" | "priceHistory" | "interestedContactIds" | "dealIds" | "commissionFixed"
    >
  >;
type NewSearch = Omit<BuyerSearch, "id" | "createdAt" | "updatedAt">;
type NewViewing = Omit<Viewing, "id" | "createdAt" | "updatedAt">;

/**
 * Ingatlan mentése. Árváltozáskor új pontot fűz az ár-előzményekhez, az első
 * aktiváláskor beállítja a `listedAt`-et, státuszváltáskor a `statusChangedAt`-et.
 */
export function saveProperty(
  data: RealEstateData,
  input: NewProperty,
  id: Id | null,
  now = new Date()
): { data: RealEstateData; property: Property } {
  const ts = now.toISOString();
  const existing = id ? data.properties.find((p) => p.id === id) : undefined;
  if (id && !existing) throw new Error(`Ingatlan nem található: ${id}`);

  const history = existing?.priceHistory ?? input.priceHistory ?? [];
  const last = history[history.length - 1];
  const priceHistory =
    last && last.price === input.price ? history : [...history, { at: ts, price: input.price }];
  const listedAt = existing?.listedAt ?? input.listedAt ?? (input.status !== "draft" ? ts : null);

  const property: Property = existing
    ? {
        ...existing,
        ...input,
        id: existing.id,
        createdAt: existing.createdAt,
        priceHistory,
        listedAt,
        interestedContactIds: input.interestedContactIds ?? existing.interestedContactIds,
        dealIds: input.dealIds ?? existing.dealIds,
        commissionFixed:
          input.commissionFixed !== undefined ? input.commissionFixed : existing.commissionFixed,
        statusChangedAt: input.status !== existing.status ? ts : existing.statusChangedAt,
        updatedAt: ts,
      }
    : {
        ...input,
        id: newId(),
        createdAt: ts,
        updatedAt: ts,
        statusChangedAt: ts,
        priceHistory,
        listedAt,
        interestedContactIds: input.interestedContactIds ?? [],
        dealIds: input.dealIds ?? [],
        commissionFixed: input.commissionFixed ?? null,
      };
  return {
    property,
    data: {
      ...data,
      properties: existing
        ? data.properties.map((p) => (p.id === property.id ? property : p))
        : [property, ...data.properties],
    },
  };
}

/** Egy ingatlan módosítása függvénnyel (a mentés szabályaival). */
function patchProperty(
  data: RealEstateData,
  id: Id,
  fn: (p: Property) => Partial<Property> | null,
  now = new Date()
): RealEstateData {
  const current = data.properties.find((p) => p.id === id);
  if (!current) return data;
  const patch = fn(current);
  if (!patch) return data;
  return saveProperty(data, { ...current, ...patch }, id, now).data;
}

export function saveSearch(
  data: RealEstateData,
  input: NewSearch,
  id: Id | null,
  now = new Date()
): RealEstateData {
  const ts = now.toISOString();
  if (id) {
    if (!data.searches.some((s) => s.id === id)) throw new Error(`Keresés nem található: ${id}`);
    return {
      ...data,
      searches: data.searches.map((s) => (s.id === id ? { ...s, ...input, id, updatedAt: ts } : s)),
    };
  }
  const search: BuyerSearch = { ...input, id: newId(), createdAt: ts, updatedAt: ts };
  return { ...data, searches: [search, ...data.searches] };
}

/** Ingatlan törlése + megtekintései és a tevékenység/feladat-hivatkozások takarítása. */
export function removeProperty(
  data: RealEstateData,
  core: CrmData,
  id: Id
): [RealEstateData, CrmData] {
  return [
    {
      ...data,
      properties: data.properties.filter((p) => p.id !== id),
      viewings: data.viewings.filter((v) => v.propertyId !== id),
    },
    detachRelated(core, { type: "property", id }),
  ];
}

export function removeSearch(data: RealEstateData, id: Id): RealEstateData {
  return { ...data, searches: data.searches.filter((s) => s.id !== id) };
}

/**
 * Mag-rekord törlésekor: kapcsolatnál a tulajdonos/érdeklődő hivatkozás, a
 * keresései és a megtekintései törlődnek; üzletnél az ingatlanról a hivatkozás.
 */
export function onCoreRemove(data: RealEstateData, collection: Collection, id: Id): RealEstateData {
  if (collection === "contacts") {
    return {
      properties: data.properties.map((p) =>
        p.ownerContactId === id || p.interestedContactIds.includes(id)
          ? {
              ...p,
              ownerContactId: p.ownerContactId === id ? null : p.ownerContactId,
              interestedContactIds: p.interestedContactIds.filter((x) => x !== id),
            }
          : p
      ),
      searches: data.searches.filter((s) => s.contactId !== id),
      viewings: data.viewings.filter((v) => v.contactId !== id),
    };
  }
  if (collection === "deals") {
    return {
      ...data,
      properties: data.properties.map((p) =>
        p.dealIds.includes(id) ? { ...p, dealIds: p.dealIds.filter((x) => x !== id) } : p
      ),
    };
  }
  return data;
}

/* ---------- Ügyfél ↔ ingatlan ---------- */

export type ContactRole = "owner" | "interested";

/** Ügyfél hozzákapcsolása egy ingatlanhoz tulajdonosként vagy érdeklődőként. */
export function linkContact(
  data: RealEstateData,
  propertyId: Id,
  contactId: Id,
  role: ContactRole,
  now = new Date()
): RealEstateData {
  return patchProperty(
    data,
    propertyId,
    (p) => {
      if (role === "owner")
        return p.ownerContactId === contactId ? null : { ownerContactId: contactId };
      return p.interestedContactIds.includes(contactId)
        ? null
        : { interestedContactIds: [...p.interestedContactIds, contactId] };
    },
    now
  );
}

export function unlinkContact(
  data: RealEstateData,
  propertyId: Id,
  contactId: Id,
  role: ContactRole,
  now = new Date()
): RealEstateData {
  return patchProperty(
    data,
    propertyId,
    (p) => {
      if (role === "owner") return p.ownerContactId === contactId ? { ownerContactId: null } : null;
      return p.interestedContactIds.includes(contactId)
        ? { interestedContactIds: p.interestedContactIds.filter((x) => x !== contactId) }
        : null;
    },
    now
  );
}

/** Egy ügyfél ingatlanai: amelyeknek tulajdonosa, és amelyek iránt érdeklődik. */
export function propertiesOfContact(data: RealEstateData, contactId: Id) {
  return {
    owned: data.properties.filter((p) => p.ownerContactId === contactId),
    interested: data.properties.filter((p) => p.interestedContactIds.includes(contactId)),
  };
}

/* ---------- Ingatlan ↔ üzlet ---------- */

export const propertyOfDeal = (data: RealEstateData, dealId: Id) =>
  data.properties.find((p) => p.dealIds.includes(dealId));

/** Üzlet hozzárendelése egy ingatlanhoz (egy üzlet legfeljebb egy ingatlanhoz tartozik). */
export function linkDeal(
  data: RealEstateData,
  dealId: Id,
  propertyId: Id | null,
  now = new Date()
): RealEstateData {
  let next = data;
  for (const p of data.properties) {
    if (p.dealIds.includes(dealId) && p.id !== propertyId) {
      next = patchProperty(
        next,
        p.id,
        (x) => ({ dealIds: x.dealIds.filter((d) => d !== dealId) }),
        now
      );
    }
  }
  if (propertyId) {
    next = patchProperty(
      next,
      propertyId,
      (x) => (x.dealIds.includes(dealId) ? null : { dealIds: [...x.dealIds, dealId] }),
      now
    );
  }
  return next;
}

/** Az alapértelmezett „foglalt” fázisok (a pipeline-ban a foglaló beérkezése). */
export const DEFAULT_RESERVED_STAGES = ["deposit"];

/**
 * Az üzlet fázisa alapján az ingatlan státuszának igazítása:
 * - megnyert fázis → eladva / kiadva;
 * - „foglalt” fázis (alapból `deposit`) → foglalt (ha aktív vagy előkészítés alatt);
 * - elvesztett fázis → ha foglalt volt, és nincs más foglaló/nyert üzlete → újra aktív.
 * Kézzel beállított lezárt státuszt (pl. visszavonva) nem ír felül.
 */
export function syncPropertyFromDeal(
  data: RealEstateData,
  core: CrmData,
  dealId: Id,
  stages: Stage[],
  reservedStages: string[] = DEFAULT_RESERVED_STAGES,
  now = new Date()
): RealEstateData {
  const property = propertyOfDeal(data, dealId);
  const deal = core.deals.find((d) => d.id === dealId);
  if (!property || !deal) return data;
  const kindOf = (d: Deal) => stages.find((s) => s.id === d.stageId)?.kind ?? "open";
  const isReserving = (d: Deal) => kindOf(d) === "open" && reservedStages.includes(d.stageId);

  let status: PropertyStatus | null = null;
  const kind = kindOf(deal);
  if (kind === "won") {
    if (property.status !== "withdrawn") {
      status = property.listingType === "rent" ? "rented" : "sold";
    }
  } else if (isReserving(deal)) {
    if (property.status === "active" || property.status === "draft") status = "reserved";
  } else if (property.status === "reserved") {
    const others = core.deals.filter((d) => d.id !== dealId && property.dealIds.includes(d.id));
    if (!others.some((d) => isReserving(d) || kindOf(d) === "won")) status = "active";
  }
  if (!status || status === property.status) return data;
  return patchProperty(data, property.id, () => ({ status }), now);
}

/* ---------- Megtekintések ---------- */

/**
 * Megtekintés mentése. Ha ügyfél és ingatlan is van, az ügyfél az ingatlan
 * érdeklődői közé kerül (ha nem ő a tulajdonos).
 */
export function saveViewing(
  data: RealEstateData,
  input: NewViewing,
  id: Id | null,
  now = new Date()
): RealEstateData {
  const ts = now.toISOString();
  let next: RealEstateData;
  if (id) {
    if (!data.viewings.some((v) => v.id === id))
      throw new Error(`Megtekintés nem található: ${id}`);
    next = {
      ...data,
      viewings: data.viewings.map((v) => (v.id === id ? { ...v, ...input, id, updatedAt: ts } : v)),
    };
  } else {
    const viewing: Viewing = { ...input, id: newId(), createdAt: ts, updatedAt: ts };
    next = { ...data, viewings: [viewing, ...data.viewings] };
  }
  const { propertyId, contactId } = input;
  const property = propertyId ? next.properties.find((p) => p.id === propertyId) : undefined;
  if (property && contactId && property.ownerContactId !== contactId) {
    next = linkContact(next, property.id, contactId, "interested", now);
  }
  return next;
}

export function removeViewing(data: RealEstateData, id: Id): RealEstateData {
  return { ...data, viewings: data.viewings.filter((v) => v.id !== id) };
}

const byAt = (a: Viewing, b: Viewing) => a.at.localeCompare(b.at);

/** Visszajelzésre vár: tervezett, de az időpontja már elmúlt. */
export const needsFeedback = (v: Viewing, now = new Date()) =>
  v.status === "scheduled" && new Date(v.at).getTime() < now.getTime();

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

/** Megtekintések csoportosítva a listanézethez. */
export function viewingGroups(viewings: Viewing[], now = new Date()) {
  const today = dayKey(now);
  const pending = viewings.filter((v) => needsFeedback(v, now)).sort(byAt);
  const future = viewings.filter((v) => v.status === "scheduled" && !needsFeedback(v, now));
  return {
    pending,
    today: future.filter((v) => dayKey(new Date(v.at)) === today).sort(byAt),
    upcoming: future.filter((v) => dayKey(new Date(v.at)) !== today).sort(byAt),
    past: viewings.filter((v) => v.status !== "scheduled").sort((a, b) => b.at.localeCompare(a.at)),
  };
}

/* ---------- Jutalék ---------- */

/** Jutalék egy adott árra: fix összeg, vagy az ár százaléka; ha egyik sincs, null. */
export function commissionOf(
  p: Pick<Property, "commissionFixed" | "commissionPct" | "price">,
  basePrice = p.price
): number | null {
  if (p.commissionFixed !== null && p.commissionFixed !== undefined) return p.commissionFixed;
  if (p.commissionPct === null || p.commissionPct === undefined) return null;
  return Math.round((basePrice * p.commissionPct) / 100);
}

/**
 * A lezárt ügylet ára: a hozzá tartozó megnyert üzlet értéke, ha van,
 * különben az ingatlan ára.
 */
export function closingPrice(p: Property, core: CrmData, stages: Stage[]): number {
  const won = core.deals.find(
    (d) => p.dealIds.includes(d.id) && stages.find((s) => s.id === d.stageId)?.kind === "won"
  );
  return won && won.value > 0 ? won.value : p.price;
}

/** Realizált jutalék: csak eladott / kiadott ingatlannál. */
export function realizedCommission(p: Property, core: CrmData, stages: Stage[]): number | null {
  if (p.status !== "sold" && p.status !== "rented") return null;
  return commissionOf(p, closingPrice(p, core, stages));
}

/* ---------- Ár-előzmények, piacon töltött idő ---------- */

const DAY = 24 * 60 * 60 * 1000;

/** Hány napja van a piacon (lezártnál a lezárásig); előkészítésnél null. */
export function daysOnMarket(p: Property, now = new Date()): number | null {
  if (!p.listedAt) return null;
  const end = CLOSED_STATUSES.includes(p.status) ? new Date(p.statusChangedAt) : now;
  return Math.max(0, Math.floor((end.getTime() - new Date(p.listedAt).getTime()) / DAY));
}

/** Ár-előzmény lépésenkénti változással (legújabb elöl). */
export function priceSteps(p: Property) {
  return p.priceHistory
    .map((pt, i) => {
      const prev = p.priceHistory[i - 1];
      const diff = prev ? pt.price - prev.price : 0;
      const pct = prev && prev.price ? (diff / prev.price) * 100 : 0;
      return { ...pt, diff, pct, initial: !prev };
    })
    .reverse();
}

/** Teljes árváltozás a kezdő árhoz képest (százalék); ha nem változott, null. */
export function totalPriceChange(p: Property): number | null {
  const first = p.priceHistory[0];
  if (!first || p.priceHistory.length < 2 || !first.price) return null;
  return ((p.price - first.price) / first.price) * 100;
}

/* ---------- Párosítás ---------- */

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[.,]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

function cityMatches(property: Property, wanted: string): boolean {
  const w = norm(wanted);
  if (!w) return true;
  const city = norm(property.city);
  const full = norm(`${property.city} ${property.district}`);
  return city === w || full === w || full.startsWith(`${w} `);
}

/**
 * Megfelel-e egy (aktív) ingatlan egy (aktív) keresési igénynek.
 * Üres feltétel = nincs megkötés.
 */
export function matches(search: BuyerSearch, property: Property): boolean {
  if (!search.active || property.status !== "active") return false;
  if (search.listingType !== property.listingType) return false;
  if (search.propertyTypes.length && !search.propertyTypes.includes(property.propertyType)) {
    return false;
  }
  if (search.cities.length && !search.cities.some((c) => cityMatches(property, c))) return false;
  if (search.priceMin !== null && property.price < search.priceMin) return false;
  if (search.priceMax !== null && property.price > search.priceMax) return false;
  if (search.areaMin !== null && (property.areaSize ?? 0) < search.areaMin) return false;
  if (search.roomsMin !== null && (property.roomCount ?? 0) < search.roomsMin) return false;
  return true;
}

export const matchingSearches = (data: RealEstateData, property: Property) =>
  data.searches.filter((s) => matches(s, property));

export const matchingProperties = (data: RealEstateData, search: BuyerSearch) =>
  data.properties.filter((p) => matches(search, p));

/* ---------- Összesítők ---------- */

const sameMonth = (iso: string, now: Date) => {
  const d = new Date(iso);
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
};

/**
 * Áttekintő számok. A jutalékhoz a mag adatai és a pipeline is kell (a
 * lezárt ügylet ára a megnyert üzletből jön); nélkülük az ingatlan árával számol.
 */
export function stats(
  data: RealEstateData,
  core?: CrmData,
  stages: Stage[] = [],
  now = new Date()
) {
  const active = data.properties.filter((p) => p.status === "active");
  const activeSearches = data.searches.filter((s) => s.active);
  const weekAhead = now.getTime() + 7 * DAY;
  const closedThisMonth = data.properties.filter(
    (p) => (p.status === "sold" || p.status === "rented") && sameMonth(p.statusChangedAt, now)
  );
  return {
    active: active.length,
    portfolioSaleValue: active
      .filter((p) => p.listingType === "sale")
      .reduce((sum, p) => sum + p.price, 0),
    activeSearches: activeSearches.length,
    matchPairs: activeSearches.reduce((n, s) => n + active.filter((p) => matches(s, p)).length, 0),
    upcomingViewings: data.viewings.filter((v) => {
      const t = new Date(v.at).getTime();
      return v.status === "scheduled" && t >= now.getTime() && t <= weekAhead;
    }).length,
    pendingFeedback: data.viewings.filter((v) => needsFeedback(v, now)).length,
    expectedCommission: data.properties
      .filter((p) => p.status === "active" || p.status === "reserved")
      .reduce((sum, p) => sum + (commissionOf(p) ?? 0), 0),
    commissionThisMonth: closedThisMonth.reduce(
      (sum, p) =>
        sum + (core ? (realizedCommission(p, core, stages) ?? 0) : (commissionOf(p) ?? 0)),
      0
    ),
  };
}

/** Realizált jutalék hónaponként (a lezárás hónapja szerint). */
export function commissionByMonth(
  data: RealEstateData,
  core: CrmData,
  stages: Stage[],
  months: string[]
): number[] {
  const index = new Map(months.map((m, i) => [m, i]));
  const values = months.map(() => 0);
  for (const p of data.properties) {
    const amount = realizedCommission(p, core, stages);
    if (!amount) continue;
    const d = new Date(p.statusChangedAt);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const i = index.get(key);
    if (i !== undefined) values[i] += amount;
  }
  return values;
}

/** Rövid cím megjelenítéshez (rejtett címnél utca nélkül). */
export function shortAddress(p: Property, withStreet = true): string {
  const place = [p.city, p.district].filter(Boolean).join(" ");
  const street =
    withStreet && !p.hideAddress ? [p.street, p.houseNumber].filter(Boolean).join(" ") : "";
  return [place, street].filter(Boolean).join(", ");
}
