/*
 * Ingatlanos bővítmény.
 * Bekapcsolás a crm.config.ts-ben: `addons: ["real-estate"]`
 * Részletek: modules/real-estate/README.md
 */
import { CalendarClockIcon, HouseIcon, SearchCheckIcon } from "lucide-react";
import crmConfig from "@/crm.config";
import { defineAddon } from "@/src/crm/addons";
import { monthLabel } from "./format";
import { DealPropertyPanel } from "./components/DealPanel";
import { RealEstateContactPanel, RealEstateDashboardWidget } from "./components/Widgets";
import { rt } from "./i18n";
import {
  commissionByMonth,
  emptyRealEstate,
  normalizeRealEstate,
  onCoreRemove,
  propertiesOfContact,
  shortAddress,
  syncPropertyFromDeal,
} from "./logic";
import { seedRealEstate } from "./seed";
import { reservedStages } from "./settings";
import { ADDON_ID, type RealEstateData } from "./types";

export default defineAddon<RealEstateData>({
  id: ADDON_ID,
  name: "Ingatlan",
  group: "business",
  nav: () => [
    { id: "properties", href: "/properties", label: rt("nav.properties"), icon: HouseIcon },
    { id: "searches", href: "/searches", label: rt("nav.searches"), icon: SearchCheckIcon },
    { id: "viewings", href: "/viewings", label: rt("nav.viewings"), icon: CalendarClockIcon },
  ],
  emptyData: emptyRealEstate,
  normalize: normalizeRealEstate,
  seed: (core) => seedRealEstate(core),
  onCoreRemove,
  // Az üzlet fázisváltása az ingatlan státuszát is lépteti (foglalt, eladva, kiadva).
  onCoreSave: (data, collection, id, core) =>
    collection === "deals"
      ? syncPropertyFromDeal(data, core, id, crmConfig.pipeline, reservedStages())
      : data,
  relatedLabel: (data, ref) => {
    if (ref.type !== "property") return undefined;
    const p = data.properties.find((x) => x.id === ref.id);
    return p ? `${p.title} (${shortAddress(p, false)})` : undefined;
  },
  relatedHref: (ref) =>
    ref.type === "property" ? `/properties?id=${encodeURIComponent(ref.id)}` : undefined,
  summary: (data) => [
    { label: rt("nav.properties"), count: data.properties.length },
    { label: rt("nav.searches"), count: data.searches.length },
    { label: rt("nav.viewings"), count: data.viewings.length },
  ],
  recordStats: (data, _core, ref) => {
    if (ref.type !== "contact") return [];
    const { owned, interested } = propertiesOfContact(data, ref.id);
    return [
      { label: rt("panel.owned"), count: owned.length },
      { label: rt("panel.interested"), count: interested.length },
      {
        label: rt("nav.viewings"),
        count: data.viewings.filter((v) => v.contactId === ref.id).length,
      },
    ];
  },
  charts: (data, core, months) => [
    {
      id: "real-estate-commission",
      title: rt("chart.commission"),
      description: rt("chart.commissionHint"),
      kind: "column",
      unit: "money",
      categories: months,
      categoryLabels: months.map(monthLabel),
      series: [
        {
          id: "commission",
          label: rt("commission.realized"),
          values: commissionByMonth(data, core, crmConfig.pipeline, months),
        },
      ],
    },
  ],
  DashboardWidget: RealEstateDashboardWidget,
  ContactPanel: RealEstateContactPanel,
  DealPanel: DealPropertyPanel,
});
