/*
 * A Dokumentumok bővítmény logikája (tiszta, unit-tesztelt): sablonok és
 * dokumentumok kezelése, a {{változók}} kitöltése és a nyomtatható HTML
 * összeállítása a közös fejléccel.
 */
import { createRecord, newId } from "@/src/crm/operations";
import type { Collection, CrmData, Id } from "@/src/crm/types";
import {
  DOC_KINDS,
  DOC_STATUSES,
  FIELD_TYPES,
  type CrmDocument,
  type DocKind,
  type DocTemplate,
  type DocumentsData,
  type FieldType,
  type Letterhead,
  type Provider,
  type TemplateField,
} from "./types";

export const emptyDocuments = (): DocumentsData => ({ templates: [], documents: [], provider: {} });

const str = (v: unknown, fallback = "") => (typeof v === "string" ? v : fallback);
const oneOf = <T extends string>(v: unknown, list: readonly T[], fallback: T): T =>
  list.includes(v as T) ? (v as T) : fallback;

/** Változókulcs: betű, szám, pont, aláhúzás (pl. „fee”, „client.name”). */
export const isFieldKey = (key: string) => /^[A-Za-z][\w]*$/.test(key);

function normalizeField(raw: unknown): TemplateField | null {
  const f = (raw ?? {}) as Partial<TemplateField>;
  const key = str(f.key).trim();
  if (!key) return null;
  return {
    key,
    label: str(f.label, key) || key,
    type: oneOf<FieldType>(f.type, FIELD_TYPES, "text"),
    default: f.default === undefined || f.default === null ? "" : String(f.default),
  };
}

const normalizeFields = (raw: unknown): TemplateField[] =>
  (Array.isArray(raw) ? raw : []).map(normalizeField).filter((f): f is TemplateField => !!f);

export function normalizeTemplate(raw: unknown, now = new Date()): DocTemplate {
  const t = (raw ?? {}) as Partial<DocTemplate>;
  const ts = now.toISOString();
  return {
    id: str(t.id) || newId(),
    name: str(t.name),
    kind: oneOf<DocKind>(t.kind, DOC_KINDS, "other"),
    title: str(t.title),
    headerMeta: str(t.headerMeta),
    fields: normalizeFields(t.fields),
    body: str(t.body),
    createdAt: str(t.createdAt, ts) || ts,
    updatedAt: str(t.updatedAt, ts) || ts,
  };
}

export function normalizeDocuments(raw: unknown): DocumentsData {
  const v = (raw ?? {}) as Partial<DocumentsData>;
  const templates = Array.isArray(v.templates) ? v.templates : [];
  const documents = Array.isArray(v.documents) ? v.documents : [];
  return {
    provider: normalizeProvider(v.provider),
    templates: templates.map((t) => normalizeTemplate(t)),
    documents: documents.map((d) => {
      const base = normalizeTemplate(d);
      const values = (d.values ?? {}) as Record<string, unknown>;
      return {
        id: base.id,
        templateId: d.templateId ?? null,
        name: base.name,
        kind: base.kind,
        title: base.title,
        headerMeta: base.headerMeta,
        fields: base.fields,
        values: Object.fromEntries(Object.entries(values).map(([k, x]) => [k, String(x ?? "")])),
        body: base.body,
        date: str(d.date) || base.createdAt.slice(0, 10),
        status: oneOf(d.status, DOC_STATUSES, "draft"),
        contactId: d.contactId ?? null,
        companyId: d.companyId ?? null,
        dealId: d.dealId ?? null,
        documents: Array.isArray(d.documents) ? d.documents : [],
        createdAt: base.createdAt,
        updatedAt: base.updatedAt,
      };
    }),
  };
}

/** Szöveges kulcs–érték párok (a számok szöveggé alakulnak, a többi kimarad). */
export function normalizeProvider(raw: unknown): Provider {
  if (!raw || typeof raw !== "object") return {};
  return Object.fromEntries(
    Object.entries(raw as Record<string, unknown>)
      .filter(([, v]) => typeof v === "string" || typeof v === "number")
      .map(([k, v]) => [k, String(v)])
  );
}

/** A CRM-ben megadott adatok felülírják a config alapértékeit (az üresek nem). */
export const mergeProvider = (base: Provider, own: Provider): Provider => ({
  ...base,
  ...Object.fromEntries(Object.entries(own).filter(([, v]) => v.trim() !== "")),
});

export const setProvider = (data: DocumentsData, provider: Provider): DocumentsData => ({
  ...data,
  provider: normalizeProvider(provider),
});

// ─── Sablonok ──────────────────────────────────────────────────────────

export type TemplateEntry = DocTemplate & {
  /** A configban megadott alapsablon (törölni nem, csak visszaállítani lehet). */
  builtIn: boolean;
  /** Alapsablon, amit a CRM-ben átírtak. */
  modified: boolean;
};

/** A config alapsablonjai, normalizálva (fix azonosítóval). */
export function parseBuiltIns(raw: unknown): DocTemplate[] {
  const epoch = new Date(0);
  return (Array.isArray(raw) ? raw : [])
    .filter((t) => typeof (t as { id?: unknown })?.id === "string")
    .map((t) => normalizeTemplate(t, epoch));
}

/** Alapsablonok + saját sablonok; az átírt alapsablon a mentett változat. */
export function allTemplates(data: DocumentsData, builtIns: DocTemplate[]): TemplateEntry[] {
  const stored = new Map(data.templates.map((t) => [t.id, t]));
  const builtInIds = new Set(builtIns.map((t) => t.id));
  return [
    ...builtIns.map((b) => {
      const own = stored.get(b.id);
      return { ...(own ?? b), builtIn: true, modified: !!own };
    }),
    ...data.templates
      .filter((t) => !builtInIds.has(t.id))
      .map((t) => ({ ...t, builtIn: false, modified: false })),
  ].sort((a, b) => a.name.localeCompare(b.name));
}

export type TemplateInput = Omit<DocTemplate, "id" | "createdAt" | "updatedAt">;

/** Mentés: új sablon, saját sablon módosítása, vagy alapsablon átírása (azonos id-vel). */
export function saveTemplate(
  data: DocumentsData,
  input: TemplateInput,
  id: Id | null,
  now = new Date()
): { data: DocumentsData; template: DocTemplate } {
  const ts = now.toISOString();
  const existing = id ? data.templates.find((t) => t.id === id) : undefined;
  const template: DocTemplate = {
    ...input,
    fields: normalizeFields(input.fields),
    id: id ?? newId(),
    createdAt: existing?.createdAt ?? ts,
    updatedAt: ts,
  };
  return {
    template,
    data: {
      ...data,
      templates: existing
        ? data.templates.map((t) => (t.id === template.id ? template : t))
        : [...data.templates, template],
    },
  };
}

/** Saját sablon törlése; alapsablonnál ez a visszaállítás. */
export const removeTemplate = (data: DocumentsData, id: Id): DocumentsData => ({
  ...data,
  templates: data.templates.filter((t) => t.id !== id),
});

// ─── Dokumentumok ──────────────────────────────────────────────────────

const pad = (n: number) => String(n).padStart(2, "0");
const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/**
 * Dátummező alapértéke: üres, YYYY-MM-DD, vagy a kelthez képest relatív
 * („+6m” = hat hónap múlva, „+30d” = 30 nap múlva).
 */
export function resolveDateDefault(value: string, date: string): string {
  const m = /^\+(\d+)([dm])$/.exec(value.trim());
  if (!m) return value;
  const d = new Date(`${date}T00:00:00`);
  if (Number.isNaN(d.getTime())) return "";
  const n = Number(m[1]);
  if (m[2] === "d") d.setDate(d.getDate() + n);
  else {
    const day = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + n);
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(day, last));
  }
  return isoDay(d);
}

export const defaultValues = (fields: TemplateField[], date: string) =>
  Object.fromEntries(
    fields.map((f) => [f.key, f.type === "date" ? resolveDateDefault(f.default, date) : f.default])
  );

export type ClientRef = { contactId?: Id | null; companyId?: Id | null; dealId?: Id | null };

/** Új dokumentum egy sablonból (a sablon szövege és mezői átmásolódnak). */
export function documentFromTemplate(
  template: DocTemplate,
  ref: ClientRef,
  name: string,
  now = new Date()
): CrmDocument {
  const ts = now.toISOString();
  const date = isoDay(now);
  return {
    id: newId(),
    templateId: template.id,
    name: name.trim() || template.name,
    kind: template.kind,
    title: template.title,
    headerMeta: template.headerMeta,
    fields: template.fields.map((f) => ({ ...f })),
    values: defaultValues(template.fields, date),
    body: template.body,
    date,
    status: "draft",
    contactId: ref.contactId ?? null,
    companyId: ref.companyId ?? null,
    dealId: ref.dealId ?? null,
    documents: [],
    createdAt: ts,
    updatedAt: ts,
  };
}

export function saveDocument(data: DocumentsData, doc: CrmDocument, now = new Date()) {
  const next = { ...doc, updatedAt: now.toISOString() };
  const exists = data.documents.some((d) => d.id === doc.id);
  return {
    ...data,
    documents: exists
      ? data.documents.map((d) => (d.id === doc.id ? next : d))
      : [...data.documents, next],
  };
}

export const updateDocument = (
  data: DocumentsData,
  id: Id,
  fn: (d: CrmDocument) => CrmDocument
): DocumentsData => ({
  ...data,
  documents: data.documents.map((d) => (d.id === id ? fn(d) : d)),
});

export const removeDocument = (data: DocumentsData, id: Id): DocumentsData => ({
  ...data,
  documents: data.documents.filter((d) => d.id !== id),
});

/** Egy ügyfél (kapcsolat / cég / üzlet) dokumentumai, a legújabb elöl. */
export const documentsOf = (data: DocumentsData, ref: ClientRef) =>
  data.documents
    .filter(
      (d) =>
        (ref.contactId && d.contactId === ref.contactId) ||
        (ref.companyId && d.companyId === ref.companyId) ||
        (ref.dealId && d.dealId === ref.dealId)
    )
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));

/** Kapcsolat / cég / üzlet törlésekor a hivatkozás kiürül (a dokumentum megmarad). */
export function onCoreRemove(data: DocumentsData, collection: Collection, id: Id): DocumentsData {
  const key =
    collection === "contacts"
      ? "contactId"
      : collection === "companies"
        ? "companyId"
        : collection === "deals"
          ? "dealId"
          : null;
  if (!key) return data;
  return {
    ...data,
    documents: data.documents.map((d) => (d[key] === id ? { ...d, [key]: null } : d)),
  };
}

// ─── Új ügyfél az űrlapból ─────────────────────────────────────────────

export type NewClientInput = {
  company: { name: string; address: string; website: string; custom: Record<string, string> };
  contact: { lastName: string; firstName: string; jobTitle: string; email: string; phone: string };
};

export const emptyNewClient = (): NewClientInput => ({
  company: { name: "", address: "", website: "", custom: {} },
  contact: { lastName: "", firstName: "", jobTitle: "", email: "", phone: "" },
});

/** Van-e mit menteni (cégnév vagy a kapcsolattartó neve). */
export const hasNewClient = (c: NewClientInput) =>
  !!(c.company.name.trim() || c.contact.lastName.trim() || c.contact.firstName.trim());

const trimAll = <T extends Record<string, string>>(o: T): T =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.trim()])) as T;

/**
 * Új ügyfél felvétele a dokumentum űrlapjából: cég (ha van cégnév) és
 * kapcsolattartó (ha van név), a kapcsolattartó a céghez kötve.
 */
export function addClient(
  core: CrmData,
  input: NewClientInput,
  now = new Date()
): { core: CrmData; companyId: Id | null; contactId: Id | null } {
  let data = core;
  let companyId: Id | null = null;
  let contactId: Id | null = null;
  const company = trimAll({
    name: input.company.name,
    address: input.company.address,
    website: input.company.website,
  });
  if (company.name) {
    const custom = Object.fromEntries(
      Object.entries(trimAll(input.company.custom)).filter(([, v]) => v !== "")
    );
    const res = createRecord(
      data,
      "companies",
      { ...company, email: "", phone: "", industry: "", notes: "", custom },
      now
    );
    data = res.data;
    companyId = res.record.id;
  }
  const contact = trimAll(input.contact);
  if (contact.lastName || contact.firstName) {
    const res = createRecord(
      data,
      "contacts",
      { ...contact, companyId, tags: [], notes: "", custom: {} },
      now
    );
    data = res.data;
    contactId = res.record.id;
  }
  return { core: data, companyId, contactId };
}

// ─── Változók ──────────────────────────────────────────────────────────

export type Formatters = {
  date: (iso: string) => string;
  money: (n: number) => string;
  contactName: (c: CrmData["contacts"][number]) => string;
};

/** Egy mező értéke megjelenítve (dátum hosszan, összeg pénznemmel). */
export function displayField(field: TemplateField, value: string, fmt: Formatters): string {
  const v = value.trim();
  if (!v) return "";
  if (field.type === "date" && /^\d{4}-\d{2}-\d{2}$/.test(v)) return fmt.date(v);
  if (field.type === "money") {
    const n = Number(v.replace(/\s/g, "").replace(",", "."));
    return Number.isFinite(n) ? fmt.money(n) : v;
  }
  return v;
}

const customEntries = (custom: Record<string, unknown> | undefined, prefix: string) =>
  Object.entries(custom ?? {})
    .filter(([, v]) => v !== null && v !== undefined && v !== "")
    .map(([k, v]) => [`${prefix}.${k}`, Array.isArray(v) ? v.join(", ") : String(v)] as const);

/**
 * Egy dokumentum összes változója: kelt, ügyfél (cég, különben a
 * kapcsolat), kapcsolattartó, üzlet, kiállító és a sablon saját mezői.
 * Az ügyfél és a kapcsolattartó egyedi mezői is elérhetők (client.<kulcs>).
 */
export function documentVariables(
  doc: CrmDocument,
  core: CrmData,
  provider: Provider,
  fmt: Formatters
): Record<string, string> {
  const company = doc.companyId ? core.companies.find((c) => c.id === doc.companyId) : undefined;
  const deal = doc.dealId ? core.deals.find((d) => d.id === doc.dealId) : undefined;
  const contact = doc.contactId
    ? core.contacts.find((c) => c.id === doc.contactId)
    : company
      ? core.contacts.find((c) => c.companyId === company.id)
      : undefined;
  const vars: Record<string, string> = {
    date: doc.date ? fmt.date(doc.date) : "",
    ...Object.fromEntries(Object.entries(provider).map(([k, v]) => [`provider.${k}`, v])),
  };
  if (contact) {
    Object.assign(vars, {
      "contact.name": fmt.contactName(contact),
      "contact.email": contact.email,
      "contact.phone": contact.phone,
      "contact.jobTitle": contact.jobTitle,
      ...Object.fromEntries(customEntries(contact.custom, "contact")),
    });
  }
  if (company) {
    Object.assign(vars, {
      "client.name": company.name,
      "client.address": company.address,
      "client.email": company.email,
      "client.phone": company.phone,
      "client.website": company.website,
      ...Object.fromEntries(customEntries(company.custom, "client")),
    });
  } else if (contact) {
    Object.assign(vars, {
      "client.name": fmt.contactName(contact),
      "client.email": contact.email,
      "client.phone": contact.phone,
      ...Object.fromEntries(customEntries(contact.custom, "client")),
    });
  }
  if (deal) {
    Object.assign(vars, {
      "deal.title": deal.title,
      "deal.value": deal.value ? fmt.money(deal.value) : "",
    });
  }
  for (const f of doc.fields) vars[f.key] = displayField(f, doc.values[f.key] ?? "", fmt);
  return vars;
}

export const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const PLACEHOLDER = /\{\{\s*([A-Za-z][\w.]*)\s*\}\}/g;

/** A szövegben használt változók kulcsai (ismétlés nélkül). */
export const placeholdersIn = (text: string) => [
  ...new Set([...text.matchAll(PLACEHOLDER)].map((m) => m[1])),
];

/**
 * {{kulcs}} → érték (HTML-ként escape-elve). Az üres vagy ismeretlen
 * változó kiemelve marad a helyén, hogy nyomtatás előtt látszódjon.
 */
export function fillPlaceholders(
  text: string,
  vars: Record<string, string>,
  label: (key: string) => string = (k) => k
): string {
  return text.replace(PLACEHOLDER, (_all, key: string) => {
    const v = vars[key];
    return v ? escapeHtml(v) : `<mark class="missing">[${escapeHtml(label(key))}]</mark>`;
  });
}

// ─── Nyomtatható HTML ──────────────────────────────────────────────────

export const DEFAULT_LETTERHEAD: Letterhead = {
  brand: "",
  tagline: "",
  footer: "",
  background: "#0b0f19",
  foreground: "#f4f5f7",
  gradient: ["#f59e0b", "#f43f5e", "#f59e0b"],
  accent: "#f43f5e",
  wordmarkFont: "",
  bodyFont: "",
  fonts: [],
};

export function parseLetterhead(raw: unknown, brandName: string): Letterhead {
  const v = (raw ?? {}) as Partial<Letterhead>;
  const fonts = Array.isArray(v.fonts)
    ? v.fonts
        .filter((f) => f && typeof f.family === "string" && typeof f.src === "string")
        .map((f) => ({ family: f.family, src: f.src, weight: Number(f.weight) || 400 }))
    : [];
  const gradient =
    Array.isArray(v.gradient) && v.gradient.every((c) => typeof c === "string") && v.gradient.length
      ? v.gradient
      : DEFAULT_LETTERHEAD.gradient;
  return {
    ...DEFAULT_LETTERHEAD,
    brand: str(v.brand) || brandName,
    tagline: str(v.tagline),
    footer: str(v.footer) || str(v.brand) || brandName,
    background: str(v.background) || DEFAULT_LETTERHEAD.background,
    foreground: str(v.foreground) || DEFAULT_LETTERHEAD.foreground,
    gradient,
    accent: str(v.accent) || DEFAULT_LETTERHEAD.accent,
    wordmarkFont: str(v.wordmarkFont),
    bodyFont: str(v.bodyFont),
    fonts,
  };
}

/** CSS-szövegben (content: "…") biztonságos idézett szöveg. */
const cssString = (s: string) =>
  `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, " ")}"`;
const cssFont = (family: string, fallback: string) =>
  family ? `${cssString(family)}, ${fallback}` : fallback;

export function documentCss(lh: Letterhead, title: string, origin = ""): string {
  const gradient = `linear-gradient(120deg, ${lh.gradient
    .map(
      (c, i, all) =>
        `${c}${i > 0 && i < all.length - 1 ? ` ${Math.round((i / (all.length - 1)) * 100 + 12)}%` : ""}`
    )
    .join(", ")})`;
  const faces = lh.fonts
    .map(
      (f) =>
        `@font-face { font-family: ${cssString(f.family)}; src: url(${cssString(
          /^https?:|^data:/.test(f.src) ? f.src : origin + f.src
        )}); font-weight: ${f.weight}; font-display: block; }`
    )
    .join("\n");
  const small = `font-family: ${cssFont(lh.bodyFont, "system-ui, sans-serif")}; font-size: 7.5pt; color: #8a90a6;`;
  return `${faces}
@page { size: A4; margin: 16mm 0 16mm 0;
  @top-left { content: ${cssString(lh.brand.toUpperCase())}; ${small} letter-spacing: 0.14em; padding-left: 16mm; }
  @top-right { content: ${cssString(title)}; ${small} padding-right: 16mm; }
  @bottom-left { content: ${cssString(lh.footer)}; ${small} padding-left: 16mm; }
  @bottom-right { content: counter(page) " / " counter(pages); ${small} padding-right: 16mm; }
}
@page :first { margin-top: 0; @top-left { content: none; } @top-right { content: none; } }
* { box-sizing: border-box; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; font-family: ${cssFont(lh.bodyFont, "system-ui, sans-serif")}; color: #1b2030; font-size: 10pt; line-height: 1.45; background: #fff; }
.band { background: ${lh.background}; color: ${lh.foreground}; padding: 9mm 16mm 8mm; display: flex; align-items: center; justify-content: space-between; gap: 8mm; }
.word { font-family: ${cssFont(lh.wordmarkFont, "inherit")}; font-weight: 600; font-size: 20pt; line-height: 1; text-transform: uppercase; letter-spacing: 0.14em;
  background: ${gradient}; -webkit-background-clip: text; background-clip: text; color: transparent; filter: drop-shadow(0 0 6px ${lh.accent}73); }
.tag { opacity: 0.7; font-size: 8.5pt; margin-top: 2mm; letter-spacing: 0.02em; }
.meta { text-align: right; font-size: 9pt; opacity: 0.9; }
.meta b { display: block; font-size: 13pt; letter-spacing: 0.08em; text-transform: uppercase; margin-bottom: 0.5mm; }
.stripe { height: 1.6mm; background: ${gradient}; }
main { padding: 8mm 16mm 0; }
h1 { font-size: 20pt; line-height: 1.2; margin: 0 0 3mm; letter-spacing: -0.01em; }
h2 { font-size: 12.5pt; margin: 5mm 0 2mm; padding-bottom: 1.5mm; border-bottom: 0.3mm solid #e4e6ee; break-after: avoid; }
h3 { font-size: 10.5pt; margin: 3.5mm 0 1mm; break-after: avoid; }
p { margin: 1.5mm 0; }
ul, ol { margin: 1mm 0 2mm; padding-left: 5mm; }
li { margin: 0.5mm 0; }
li::marker { color: ${lh.accent}; }
ol > li::marker { font-weight: 700; }
a { color: inherit; }
table { width: 100%; border-collapse: collapse; margin: 2mm 0 3mm; font-size: 10pt; }
th { text-align: left; font-size: 8.5pt; text-transform: uppercase; letter-spacing: 0.06em; color: #6a7088; padding: 2mm 3mm; border-bottom: 0.4mm solid #1b2030; }
td { padding: 1.8mm 3mm; border-bottom: 0.3mm solid #e4e6ee; vertical-align: top; }
td strong { white-space: nowrap; font-size: 11pt; }
td del, td s { display: block; color: #8a90a6; font-weight: 400; font-size: 9pt; }
table.plain td, table.plain th { border: 0; padding: 0.6mm 3mm 0.6mm 0; }
table.plain td:first-child { color: #6a7088; white-space: nowrap; width: 1%; padding-right: 6mm; }
blockquote { margin: 0 0 4mm; font-size: 11pt; background: #fff7ec; border-left: 1.2mm solid ${lh.gradient[0]}; padding: 3mm 5mm; border-radius: 1.5mm; }
blockquote p { margin: 0; }
.box { margin: 2mm 0; padding: 2.5mm 4mm; border-radius: 1.5mm; background: #f4f5f9; border-left: 1.2mm solid #c5c9d6; }
.box.success { background: #ecfdf3; border-left-color: #16a34a; }
.box.warning { background: #fff7ec; border-left-color: ${lh.gradient[0]}; }
.box.dark { background: ${lh.background}; color: ${lh.foreground}; border-left: 0; border-radius: 2mm; padding: 4mm 5mm; font-size: 10.5pt; }
.box > :first-child { margin-top: 0; } .box > :last-child { margin-bottom: 0; }
.note { font-size: 9pt; color: #6a7088; }
.nw { white-space: nowrap; }
.signatures { display: grid; grid-template-columns: 1fr 1fr; gap: 16mm; margin-top: 18mm; text-align: center; break-inside: avoid; }
.signatures > div { border-top: 0.3mm solid #1b2030; padding-top: 2mm; font-size: 9.5pt; }
.page-break { break-before: page; }
table, li, blockquote, .box, tr { break-inside: avoid; }
mark.missing { background: #fde68a; color: #92400e; border-radius: 1mm; padding: 0 1mm; }
@media screen { body { width: 210mm; min-height: 297mm; margin: 0 auto; padding-bottom: 16mm; } }`;
}

/** A teljes, nyomtatható HTML-dokumentum (fejléc + kitöltött törzs). */
export function documentHtml(opts: {
  letterhead: Letterhead;
  /** A cím (pl. „Árajánlat”) – már kitöltve, sima szövegként. */
  title: string;
  /** A fejléc sorai (HTML, már kitöltve). */
  metaHtml: string[];
  /** A törzs HTML-je (Markdownból renderelve, tisztítva). */
  bodyHtml: string;
  documentTitle: string;
  lang: string;
  origin?: string;
}): string {
  const lh = opts.letterhead;
  const meta = [
    opts.title ? `<b>${escapeHtml(opts.title)}</b>` : "",
    opts.metaHtml.filter(Boolean).join("<br>"),
  ].join("");
  return `<!doctype html>
<html lang="${escapeHtml(opts.lang)}"><head><meta charset="utf-8">
<title>${escapeHtml(opts.documentTitle)}</title>
<style>${documentCss(lh, opts.title, opts.origin)}</style></head>
<body>
<header class="band"><div><div class="word">${escapeHtml(lh.brand)}</div>${
    lh.tagline ? `<div class="tag">${escapeHtml(lh.tagline)}</div>` : ""
  }</div><div class="meta">${meta}</div></header>
<div class="stripe"></div>
<main>${opts.bodyHtml}</main>
</body></html>`;
}
