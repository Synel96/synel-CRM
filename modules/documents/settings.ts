/*
 * A config beállításai (crm.config → addonSettings.documents) és a
 * dokumentum HTML-jének előállítása:
 *   letterhead: { brand, tagline, footer, background, foreground, gradient, accent,
 *                 wordmarkFont, bodyFont, fonts: [{ family, src, weight }] }
 *   provider:   { name, address, taxNumber, … }  → {{provider.name}} …
 *   templates:  [{ id, name, kind, title, headerMeta, fields, body }]  (alapsablonok)
 */
import crmConfig from "@/crm.config";
import { formatMoney } from "@/src/crm/i18n";
import { contactName } from "@/src/crm/operations";
import { renderMarkdown } from "@/src/crm/markdown";
import type { CrmData } from "@/src/crm/types";
import { dt, type DocKey } from "./i18n";
import {
  defaultValues,
  mergeProvider,
  normalizeProvider,
  documentHtml,
  documentVariables,
  fillPlaceholders,
  parseBuiltIns,
  parseLetterhead,
  type Formatters,
} from "./logic";
import { PROVIDER_KEYS, type DocumentsData } from "./types";
import type { CrmDocument, DocTemplate, Provider, TemplateField } from "./types";

const settings = () => (crmConfig.addonSettings.documents ?? {}) as Record<string, unknown>;

export const letterhead = () => parseLetterhead(settings().letterhead, crmConfig.brand.name);

/** A config alapértékei (opcionális; a CRM-ben megadottak felülírják). */
export const configProvider = (): Provider => normalizeProvider(settings().provider);

/** A kiállító adatai: config + a CRM-ben megadottak. */
export const provider = (data: DocumentsData): Provider =>
  mergeProvider(configProvider(), data.provider);

/** A kiállító szerkeszthető mezői: az alapkulcsok + a config sajátjai. */
export const providerKeys = (): string[] => [
  ...new Set([...PROVIDER_KEYS, ...Object.keys(configProvider())]),
];

let builtInCache: DocTemplate[] | null = null;
export function builtInTemplates(): DocTemplate[] {
  builtInCache ??= parseBuiltIns(settings().templates);
  return builtInCache;
}

const longDate = new Intl.DateTimeFormat(crmConfig.locale === "hu" ? "hu-HU" : "en-GB", {
  year: "numeric",
  month: "long",
  day: "numeric",
});

export const formatters: Formatters = {
  date: (iso) => longDate.format(new Date(`${iso}T00:00:00`)),
  money: formatMoney,
  contactName: (c) => contactName(c, crmConfig.locale),
};

/** A kiállító egy mezőjének felirata (ismeretlen kulcsnál maga a kulcs). */
export const providerLabel = (key: string) =>
  (PROVIDER_KEYS as readonly string[]).includes(key) ? dt(`provider.${key}` as DocKey) : key;

/** A beépített változók (a szerkesztő súgójához), csoportonként. */
export function variableCatalog(fields: TemplateField[]) {
  const builtIn = (keys: string[]) =>
    keys.map((key) => ({ key, label: dt(`var.${key}` as DocKey) }));
  const customOf = (kind: "company" | "contact", prefix: string) =>
    crmConfig.customFields[kind].map((f) => ({ key: `${prefix}.${f.key}`, label: f.label }));
  return [
    { group: dt("group.document"), vars: builtIn(["date"]) },
    {
      group: dt("group.client"),
      vars: [
        ...builtIn([
          "client.name",
          "client.address",
          "client.email",
          "client.phone",
          "client.website",
        ]),
        ...customOf("company", "client"),
      ],
    },
    {
      group: dt("group.contact"),
      vars: [
        ...builtIn(["contact.name", "contact.email", "contact.phone", "contact.jobTitle"]),
        ...customOf("contact", "contact"),
      ],
    },
    { group: dt("group.deal"), vars: builtIn(["deal.title", "deal.value"]) },
    {
      group: dt("group.provider"),
      vars: providerKeys().map((k) => ({ key: `provider.${k}`, label: providerLabel(k) })),
    },
    { group: dt("group.fields"), vars: fields.map((f) => ({ key: f.key, label: f.label })) },
  ].filter((g) => g.vars.length > 0);
}

/** Változókulcs olvasható neve (a hiányzó értékek jelöléséhez). */
export function variableLabel(fields: TemplateField[]) {
  const labels = new Map(
    variableCatalog(fields).flatMap((g) => g.vars.map((v) => [v.key, v.label] as const))
  );
  return (key: string) => labels.get(key) ?? key;
}

/** A dokumentum teljes, nyomtatható HTML-je. */
export async function renderDocument(
  doc: CrmDocument,
  core: CrmData,
  data: DocumentsData
): Promise<string> {
  const vars = documentVariables(doc, core, provider(data), formatters);
  const label = variableLabel(doc.fields);
  const fill = (s: string) => fillPlaceholders(s, vars, label);
  const bodyHtml = await renderMarkdown(fill(doc.body));
  // A cím sima szöveg (a fejlécben és az oldalak tetején): a hiányzó változó kulcsa marad.
  const title = doc.title.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_a, k: string) => vars[k] || "");
  return documentHtml({
    letterhead: letterhead(),
    title,
    metaHtml: doc.headerMeta.split("\n").map((line) => fill(escape(line.trim()))),
    bodyHtml,
    documentTitle: doc.name,
    lang: crmConfig.locale,
    origin: typeof window === "undefined" ? "" : window.location.origin,
  });
}

/** Sablon előnézete: üres ügyféllel, a mezők alapértékeivel. */
export function templateAsDocument(t: DocTemplate): CrmDocument {
  const today = new Date().toISOString().slice(0, 10);
  return {
    id: t.id,
    templateId: t.id,
    name: t.name,
    kind: t.kind,
    title: t.title,
    headerMeta: t.headerMeta,
    fields: t.fields,
    values: defaultValues(t.fields, today),
    body: t.body,
    date: today,
    status: "draft",
    contactId: null,
    companyId: null,
    dealId: null,
    documents: [],
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  };
}

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
