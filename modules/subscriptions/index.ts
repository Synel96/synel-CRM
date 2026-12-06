/*
 * Szerződések bővítmény: az ügyfelek által igénybe vett szolgáltatások
 * (pl. „Weblap karbantartás, 25 000 Ft/hó”), havi „fizetve” pipával és a
 * szerződések feltöltésével. A kapcsolat és a cég ablakában is megjelenik.
 *
 * Bekapcsolás: crm.config.ts → addons: [..., "subscriptions"]
 * Szolgáltatás választása egy tartalmi bővítményből (alapból "services"):
 *   addonSettings: { subscriptions: { serviceAddon: "services" } }
 * A dokumentumok backendes módban védetten tárolódnak (lásd README).
 */
import { FileSignatureIcon } from "lucide-react";
import { defineAddon } from "@/src/crm/addons";
import {
  CompanySubscriptions,
  ContactSubscriptions,
  SubscriptionsDashboardWidget,
} from "./components/Widgets";
import { st } from "./i18n";
import {
  emptySubscriptions,
  feesByMonth,
  normalizeSubscriptions,
  onCoreRemove,
  receivedByMonth,
  stats,
  subscriptionsOf,
} from "./logic";
import { isPaid, isRunning, periodOf } from "@/src/crm/billing";
import { monthLabel } from "./format";
import { ADDON_ID, type SubscriptionsData } from "./types";

export default defineAddon<SubscriptionsData>({
  id: ADDON_ID,
  name: st("plural"),
  area: "finance",
  group: "business",
  nav: () => [
    {
      id: "subscriptions",
      href: "/subscriptions",
      label: st("nav.subscriptions"),
      icon: FileSignatureIcon,
    },
  ],
  emptyData: emptySubscriptions,
  normalize: normalizeSubscriptions,
  onCoreRemove,
  relatedLabel: (data, ref) =>
    ref.type === "subscription" ? data.subscriptions.find((s) => s.id === ref.id)?.name : undefined,
  relatedHref: (ref) =>
    ref.type === "subscription" ? `/subscriptions?id=${encodeURIComponent(ref.id)}` : undefined,
  summary: (data) => [
    { label: st("plural"), count: data.subscriptions.length },
    { label: st("widget.active"), count: stats(data, new Date()).active },
  ],
  revenue: (data, _core, months) => [
    { id: "subscription-fees", label: st("chart.received"), values: receivedByMonth(data, months) },
  ],
  charts: (data, _core, months) => {
    const fees = feesByMonth(data, months, new Date());
    return [
      {
        id: "subscription-fees",
        title: st("chart.title"),
        description: st("chart.description"),
        kind: "column",
        unit: "money",
        stacked: true,
        categories: months,
        categoryLabels: months.map(monthLabel),
        series: [
          { id: "paid", label: st("paid"), values: fees.paid },
          { id: "unpaid", label: st("widget.outstanding"), values: fees.unpaid },
        ],
      },
    ];
  },
  recordStats: (data, _core, ref) => {
    const today = new Date();
    const list = subscriptionsOf(data, {
      contactId: ref.type === "contact" ? ref.id : undefined,
      companyId: ref.type === "company" ? ref.id : undefined,
    });
    if (ref.type !== "contact" && ref.type !== "company") return [];
    return [
      { label: st("stats.active"), count: list.filter((s) => isRunning(s, today)).length },
      {
        label: st("widget.outstanding"),
        count: list.filter(
          (s) =>
            isRunning(s, today) &&
            typeof s.fee === "number" &&
            s.fee > 0 &&
            !isPaid(s, periodOf(s.billing, today))
        ).length,
      },
    ];
  },
  DashboardWidget: SubscriptionsDashboardWidget,
  ContactPanel: ContactSubscriptions,
  CompanyPanel: CompanySubscriptions,
});
