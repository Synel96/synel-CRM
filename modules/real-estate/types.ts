import type { MediaImage } from "@/src/crm/media";
import type { BaseRecord, Id } from "@/src/crm/types";

export const ADDON_ID = "real-estate";

export const LISTING_TYPES = ["sale", "rent"] as const;
export const PROPERTY_TYPES = [
  "flat",
  "house",
  "plot",
  "office",
  "commercial",
  "garage",
  "holiday",
  "other",
] as const;
export const PROPERTY_STATUSES = [
  "draft",
  "active",
  "reserved",
  "sold",
  "rented",
  "withdrawn",
] as const;
export const CONDITIONS = [
  "new",
  "renovated",
  "good",
  "average",
  "needs_renovation",
  "shell",
] as const;
export const HEATING_TYPES = [
  "gas_boiler",
  "gas_convector",
  "district",
  "electric",
  "heat_pump",
  "other",
] as const;

/** Megtekintés állapota. */
export const VIEWING_STATUSES = ["scheduled", "done", "cancelled", "no_show"] as const;
/** Az érdeklődő visszajelzése a megtekintés után. */
export const VIEWING_FEEDBACK = ["liked", "neutral", "disliked", "offer"] as const;

export type ListingType = (typeof LISTING_TYPES)[number];
export type PropertyType = (typeof PROPERTY_TYPES)[number];
export type PropertyStatus = (typeof PROPERTY_STATUSES)[number];
export type ViewingStatus = (typeof VIEWING_STATUSES)[number];
export type ViewingFeedback = (typeof VIEWING_FEEDBACK)[number];

/** Lezárt státuszok: a hirdetés már nincs a piacon. */
export const CLOSED_STATUSES: readonly PropertyStatus[] = ["sold", "rented", "withdrawn"];

/** Egy pont az ár-előzményekben. */
export interface PricePoint {
  at: string; // ISO
  price: number;
}

/** Ingatlan.com: legfeljebb 30 fotó hirdetésenként. */
export const MAX_PHOTOS = 30;

/** Ingatlanfotó – a közös képtípus (src/crm/media.ts). */
export type PropertyPhoto = MediaImage;

export interface Property extends BaseRecord {
  /**
   * Saját hirdetésazonosító. Formátuma megegyezik az ingatlan.com
   * Automata betöltés `ownId`-jával (max. 15 karakter, A-Z a-z 0-9 _ -),
   * így később portálszinkronnál változtatás nélkül használható.
   */
  ownId: string;
  title: string;
  listingType: ListingType;
  propertyType: PropertyType;
  status: PropertyStatus;
  statusChangedAt: string; // ISO
  /** Mikor lett először aktív (a piacon töltött napokhoz); előkészítésnél null. */
  listedAt: string | null;
  /** Eladásnál teljes ár, kiadásnál havi díj. */
  price: number;
  /** Árváltozások időrendben (az első elem a kezdő ár). A rendszer vezeti. */
  priceHistory: PricePoint[];

  city: string;
  district: string; // pl. "XI." – Budapesten
  street: string;
  houseNumber: string;
  hideAddress: boolean;

  areaSize: number | null; // m²
  lotSize: number | null; // m²
  roomCount: number | null;
  halfRoomCount: number | null;
  floor: string;
  condition: (typeof CONDITIONS)[number] | null;
  heating: (typeof HEATING_TYPES)[number] | null;
  hasElevator: boolean;
  hasBalcony: boolean;

  description: string;
  photos: PropertyPhoto[];

  /** Eladó / bérbeadó (kapcsolat). */
  ownerContactId: Id | null;
  /** Érdeklődő ügyfelek (vevő / bérlő jelöltek), kézzel vagy megtekintésből. */
  interestedContactIds: Id[];
  /** A hozzá tartozó üzletek / ügyletek (a mag `deals` gyűjteményéből). */
  dealIds: Id[];
  /** Jutalék az ár százalékában (kiadónál a havi díjéban). */
  commissionPct: number | null;
  /** Fix jutalék (Ft) – ha meg van adva, a százalék helyett ez számít. */
  commissionFixed: number | null;
  exclusive: boolean;
  notes: string;
}

/** Vevő / bérlő keresési igénye – ez alapján párosít az ingatlanokkal. */
export interface BuyerSearch extends BaseRecord {
  contactId: Id | null;
  listingType: ListingType;
  propertyTypes: string[]; // üres = bármilyen
  cities: string[]; // üres = bárhol; településnév vagy pl. "Budapest XI."
  priceMin: number | null;
  priceMax: number | null;
  areaMin: number | null;
  roomsMin: number | null;
  active: boolean;
  notes: string;
}

/** Megtekintés: egy ingatlan bemutatása egy érdeklődőnek. */
export interface Viewing extends BaseRecord {
  propertyId: Id | null;
  contactId: Id | null;
  at: string; // ISO
  status: ViewingStatus;
  feedback: ViewingFeedback | null;
  notes: string;
}

export interface RealEstateData {
  properties: Property[];
  searches: BuyerSearch[];
  viewings: Viewing[];
}
