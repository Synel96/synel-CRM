import crmConfig from "@/crm.config";
import { contactName } from "@/src/crm/operations";
import { formatMoney } from "@/src/crm/i18n";
import type { CrmData } from "@/src/crm/types";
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

const shortMonth = new Intl.DateTimeFormat(crmConfig.locale === "hu" ? "hu-HU" : "en-GB", {
  year: "numeric",
  month: "short",
});
/** Diagram-felirat egy hónap-kulcshoz („2026-11” → „2026. nov.”). */
export function monthLabel(key: string): string {
  const [y, m] = key.split("-").map(Number);
  return shortMonth.format(new Date(y, m - 1, 1));
}
