import crmConfig from "@/crm.config";
import { contactName } from "@/src/crm/operations";
import { formatMoney } from "@/src/crm/i18n";
import type { CrmData } from "@/src/crm/types";
import { periodParts } from "./logic";
import { st } from "./i18n";
import type { Subscription } from "./types";

/** „25 000 Ft/hó” */
export function feeLabel(s: Pick<Subscription, "fee" | "billing">): string {
  if (typeof s.fee !== "number") return "—";
  return `${formatMoney(s.fee)}${st(`per.${s.billing}`)}`;
}

/** Az ügyfél neve: kapcsolattartó és/vagy cég. */
export function clientLabel(core: CrmData, s: Subscription): string {
  const contact = core.contacts.find((c) => c.id === s.contactId);
  const company = core.companies.find((c) => c.id === s.companyId);
  return [contact ? contactName(contact, crmConfig.locale) : "", company?.name ?? ""]
    .filter(Boolean)
    .join(" · ");
}

const monthFmt = new Intl.DateTimeFormat(crmConfig.locale === "hu" ? "hu-HU" : "en-GB", {
  year: "numeric",
  month: "long",
});

/** „2026. november”, „2026” vagy „Egyszeri díj”. */
export function periodLabel(period: string): string {
  if (period === "once") return st("once");
  const { year, month } = periodParts(period);
  return month ? monthFmt.format(new Date(year, month - 1, 1)) : String(year);
}

export function fileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace(".", crmConfig.locale === "hu" ? "," : ".")} MB`;
}

const shortMonth = new Intl.DateTimeFormat(crmConfig.locale === "hu" ? "hu-HU" : "en-GB", {
  year: "numeric",
  month: "short",
});
/** Diagram-felirat egy hónap-kulcshoz („2026-11” → „2026. nov.”). */
export function monthLabel(key: string): string {
  const [y, m] = key.split("-").map(Number);
  return shortMonth.format(new Date(y, m - 1, 1));
}
