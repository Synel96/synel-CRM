/*
 * A napló (GET /crm-api/log/) bejegyzéseinek olvasható alakja: melyik
 * gyűjtemény, mely mezők változtak, és hova mutasson a link.
 */
import type { CrmAddon } from "./addons";
import type { CrmConfig, EntityType } from "./config";
import { fieldsFor } from "./fields";
import { navLabel, t, type MessageKey } from "./i18n";
import { relatedHref } from "./related";
import type { LogEntry } from "./remote";
import type { CrmData } from "./types";

const CORE: Record<string, { entity?: EntityType; nav: MessageKey; type: string }> = {
  contacts: { entity: "contact", nav: "nav.contacts", type: "contact" },
  companies: { entity: "company", nav: "nav.companies", type: "company" },
  deals: { entity: "deal", nav: "nav.deals", type: "deal" },
  tasks: { entity: "task", nav: "nav.tasks", type: "task" },
};

const EXTRA_FIELDS: Record<string, MessageKey> = {
  done: "log.field.done",
  closedAt: "log.field.closedAt",
  related: "field.related",
  body: "log.field.body",
  kind: "log.field.kind",
  at: "log.field.at",
  author: "log.field.author",
  notes: "field.notes",
};

function addonOf(collection: string, addons: CrmAddon[]) {
  if (!collection.startsWith("addon:")) return undefined;
  return addons.find((a) => a.id === collection.split(":")[1]);
}

/** A gyűjtemény neve a felületen (pl. "Üzletek", "Blog"). */
export function collectionLabel(collection: string, addons: CrmAddon[]): string {
  const core = CORE[collection];
  if (core) return t(core.nav);
  if (collection === "activities") return t("log.activities");
  const addon = addonOf(collection, addons);
  if (addon) {
    const nav = addon.nav()[0];
    return nav ? navLabel(nav.id, nav.label) : addon.name;
  }
  return collection;
}

/** "seoTitle" → "seo title" (ha nincs ismert felirat). */
const humanize = (key: string) =>
  key
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .toLocaleLowerCase();

/** A megváltozott mezők feliratai, a mag és az egyedi mezők szerint. */
export function fieldLabels(
  collection: string,
  fields: string[],
  config: CrmConfig,
  data: CrmData
): string[] {
  const entity = CORE[collection]?.entity;
  const known = new Map<string, string>(
    entity ? fieldsFor(entity, config, data).map((f) => [f.name, f.label]) : []
  );
  return fields.map((key) => {
    const label = known.get(key);
    if (label) return label;
    if (EXTRA_FIELDS[key]) return t(EXTRA_FIELDS[key]);
    return humanize(key.replace(/^custom\./, ""));
  });
}

/** Link a bejegyzés rekordjához (törölt rekordhoz nincs). */
export function entryHref(entry: LogEntry, addons: CrmAddon[], data: CrmData): string | undefined {
  if (entry.action === "delete" || entry.action === "login") return undefined;
  if (entry.collection === "activities") {
    const ref = entry.detail.related;
    return ref ? relatedHref(ref) : undefined;
  }
  const core = CORE[entry.collection];
  if (core) {
    const list = data[entry.collection as keyof typeof CORE & keyof CrmData] as { id: string }[];
    if (!list.some((r) => r.id === entry.recordId)) return undefined;
    return relatedHref({ type: core.type, id: entry.recordId });
  }
  const addon = addonOf(entry.collection, addons);
  const nav = addon?.nav()[0];
  return nav && entry.collection.split(":").length === 3
    ? `${nav.href}?id=${encodeURIComponent(entry.recordId)}`
    : undefined;
}

/** Napra bontás a listához (helyi idő szerint, a legújabb nap elöl). */
export function groupByDay(entries: LogEntry[]): { day: string; entries: LogEntry[] }[] {
  const groups: { day: string; entries: LogEntry[] }[] = [];
  for (const entry of entries) {
    const d = new Date(entry.at);
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const last = groups.at(-1);
    if (last?.day === day) last.entries.push(entry);
    else groups.push({ day, entries: [entry] });
  }
  return groups;
}
