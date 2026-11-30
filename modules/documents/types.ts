import type { StoredDocument } from "@/src/crm/billing";
import type { Id } from "@/src/crm/types";

export const ADDON_ID = "documents";

export type DocKind = "offer" | "contract" | "other";
export const DOC_KINDS: DocKind[] = ["offer", "contract", "other"];

export type DocStatus = "draft" | "sent" | "accepted" | "rejected";
export const DOC_STATUSES: DocStatus[] = ["draft", "sent", "accepted", "rejected"];

export type FieldType = "text" | "textarea" | "date" | "money";
export const FIELD_TYPES: FieldType[] = ["text", "textarea", "date", "money"];

/** A sablon saját kitöltendő mezője, pl. {{fee}} → „Havi díj”. */
export interface TemplateField {
  key: string;
  label: string;
  type: FieldType;
  /** Alapérték új dokumentumnál (dátumnál YYYY-MM-DD, pénznél szám szövegként). */
  default: string;
}

/** Dokumentumsablon: Markdown törzs {{változókkal}}, közös fejléccel nyomtatva. */
export interface DocTemplate {
  id: Id;
  name: string;
  kind: DocKind;
  /** A fejléc jobb oldalán, nagybetűvel (pl. „Árajánlat”). */
  title: string;
  /** A cím alatti sorok a fejlécben (soronként; változók használhatók). */
  headerMeta: string;
  fields: TemplateField[];
  body: string;
  createdAt: string;
  updatedAt: string;
}

/** Egy ügyfélnek kiállított dokumentum (sablonból, szabadon átírható). */
export interface CrmDocument {
  id: Id;
  templateId: Id | null;
  name: string;
  kind: DocKind;
  title: string;
  headerMeta: string;
  fields: TemplateField[];
  /** A mezők kitöltött értékei (kulcs → érték). */
  values: Record<string, string>;
  body: string;
  /** Kelt (YYYY-MM-DD). */
  date: string;
  status: DocStatus;
  contactId: Id | null;
  companyId: Id | null;
  dealId: Id | null;
  /** Feltöltött fájlok (pl. az aláírt példány). */
  documents: StoredDocument[];
  createdAt: string;
  updatedAt: string;
}

export interface DocumentsData {
  /** Saját sablonok és az alapsablonok átírt változatai (azonos azonosítóval). */
  templates: DocTemplate[];
  documents: CrmDocument[];
  /**
   * A kiállító (saját cég) adatai, a CRM-ben szerkesztve – így az adószám,
   * bankszámla stb. az adatbázisban van, nem a (nyilvános) kódban.
   */
  provider: Provider;
}

/** A nyomtatott fejléc beállításai (crm.config → addonSettings.documents.letterhead). */
export interface Letterhead {
  /** Szóvédjegy a fejléc bal oldalán. */
  brand: string;
  tagline: string;
  /** Lábléc bal oldala (jobbra az oldalszám kerül). */
  footer: string;
  background: string;
  foreground: string;
  /** A szóvédjegy és a fejléc alatti csík színátmenete. */
  gradient: string[];
  /** Hangsúlyszín (listajelek, keretek). */
  accent: string;
  wordmarkFont: string;
  bodyFont: string;
  /** Betöltendő betűtípusok (a CRM saját címéről, pl. /fonts/…). */
  fonts: { family: string; src: string; weight: number }[];
}

/** A kiállító (saját cég) adatai: {{provider.name}} stb. */
export type Provider = Record<string, string>;

/** A kiállító szerkeszthető mezői (a config `provider` kulcsai is hozzájönnek). */
export const PROVIDER_KEYS = [
  "name",
  "shortName",
  "address",
  "taxNumber",
  "registrationNumber",
  "bankAccount",
  "email",
  "phone",
  "website",
] as const;
