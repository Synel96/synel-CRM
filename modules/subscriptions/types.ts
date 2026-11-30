import type { Id } from "@/src/crm/types";

export const ADDON_ID = "subscriptions";

/** Számlázás: havi, éves vagy egyszeri díj. */
export type Billing = "monthly" | "yearly" | "once";
export type SubscriptionStatus = "active" | "paused" | "ended";

/** Feltöltött dokumentum (pl. aláírt szerződés). */
export interface StoredDocument {
  id: Id;
  name: string;
  /** Nyilvános URL, vagy privát tárolásnál üres (megnyitáskor kér linket). */
  url: string;
  /** Cloudinary public_id (privát vagy nyilvános fájlnál). */
  publicId: string | null;
  /** Privát tárolás: megnyitáshoz a backend ad rövid ideig érvényes linket. */
  private: boolean;
  size: number;
  uploadedAt: string;
}

/** Egy számlázási időszak: mikor fizették, és a hozzá feltöltött számlák. */
export interface PeriodRecord {
  /** A fizetés ideje (ISO); null, ha még nincs fizetve. */
  paidAt: string | null;
  invoices: StoredDocument[];
}

/** Egy ügyfél egy igénybe vett szolgáltatása (szerződése) vagy egyszeri tétele. */
export interface Subscription {
  id: Id;
  createdAt: string;
  updatedAt: string;
  /** A szolgáltatás neve, pl. „Weblap karbantartás”. */
  name: string;
  /** Kapcsolódó tartalmi elem (pl. a Szolgáltatások egyike), ha van. */
  serviceId: Id | null;
  contactId: Id | null;
  companyId: Id | null;
  fee: number | null;
  billing: Billing;
  /** YYYY-MM-DD */
  startDate: string | null;
  endDate: string | null;
  status: SubscriptionStatus;
  /** Időszak („2026-11” havi, „2026” éves, „once” egyszeri) → fizetés és számlák. */
  payments: Record<string, PeriodRecord>;
  documents: StoredDocument[];
  notes: string;
}

export interface SubscriptionsData {
  subscriptions: Subscription[];
}
