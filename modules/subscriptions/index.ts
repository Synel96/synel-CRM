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
import { emptySubscriptions, normalizeSubscriptions, onCoreRemove, stats } from "./logic";
import { ADDON_ID, type SubscriptionsData } from "./types";

export default defineAddon<SubscriptionsData>({
  id: ADDON_ID,
  name: st("plural"),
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
  DashboardWidget: SubscriptionsDashboardWidget,
  ContactPanel: ContactSubscriptions,
  CompanyPanel: CompanySubscriptions,
});
