/*
 * Az elérhető bővítmények listája. Új közös bővítmény: importáld és vedd fel
 * az alábbi tömbbe; ügyfélspecifikus bővítmény: a crm.addons.ts-be. Utána
 * kapcsold be a crm.config.ts `addons` listájában.
 * Nem használt bővítmény törlésekor a mappáját és az itteni sort kell
 * eltávolítani.
 */
import crmConfig from "@/crm.config";
import clientAddons from "@/crm.addons";
import realEstate from "@/modules/real-estate";
import services from "@/modules/services";
import projects from "@/modules/projects";
import testimonials from "@/modules/testimonials";
import blog from "@/modules/blog";
import gallery from "@/modules/gallery";
import menu from "@/modules/menu";
import offers from "@/modules/offers";
import subscriptions from "@/modules/subscriptions";
import expenses from "@/modules/expenses";
import documents from "@/modules/documents";
import type { CrmAddon } from "./addons";
import type { CrmData } from "./types";

// Függvényben, nem modulszinten: így a körkörös importok (bővítmény →
// store → registry) nem okoznak gondot, a lista csak első használatkor épül.
/** Minden elérhető bővítmény (bekapcsolt és kikapcsolt is). */
export function availableAddons(): CrmAddon[] {
  // A sorrend számít: a mintaadatokban a projektek a szolgáltatásokra, az
  // ajánlatok az étlapra, a vélemények a szolgáltatásokra és projektekre
  // hivatkoznak; a menüben is ebben a sorrendben jelennek meg.
  // Az ügyfélrepó saját bővítményei (crm.addons.ts) a közösek után jönnek.
  const all = [
    realEstate,
    subscriptions,
    expenses,
    documents,
    services,
    projects,
    menu,
    offers,
    testimonials,
    blog,
    gallery,
  ];
  const own = clientAddons();
  const clash = own.filter((a) => all.some((b) => b.id === a.id));
  if (clash.length) {
    throw new Error(
      `Az ügyfél-bővítmény azonosítója foglalt: ${clash.map((a) => a.id).join(", ")}`
    );
  }
  return [...all, ...own];
}

let active: CrmAddon[] | null = null;

export function activeAddons(): CrmAddon[] {
  if (!active) {
    const all = availableAddons();
    const unknown = crmConfig.addons.filter((id) => !all.some((a) => a.id === id));
    if (unknown.length) {
      throw new Error(
        `Ismeretlen bővítmény a crm.config-ban: ${unknown.join(", ")}. ` +
          `Elérhető: ${all.map((a) => a.id).join(", ")}`
      );
    }
    active = all.filter((a) => crmConfig.addons.includes(a.id));
  }
  return active;
}

/**
 * Csak tesztekhez: a bekapcsolt bővítmények listája az ügyfél configjától
 * függetlenül (null: vissza a confighoz). Így a mag tesztjei bármilyen
 * ügyfélrepóban zöldek.
 */
export function setActiveAddonsForTests(addons: CrmAddon[] | null) {
  active = addons;
}

export function isAddonActive(id: string): boolean {
  return activeAddons().some((a) => a.id === id);
}

/**
 * Egy MÁSIK bővítmény adatai – csak ha az be van kapcsolva. Kikapcsolt
 * bővítmény adatai megmaradnak (visszakapcsoláskor minden visszajön), de
 * más modulokban nem jelenhetnek meg. Bővítmények közti hivatkozáshoz
 * mindig ezt használd, ne a `data.addons[id]`-t.
 */
export function activeAddonData<D>(data: CrmData, id: string): D | undefined {
  return isAddonActive(id) ? (data.addons[id] as D | undefined) : undefined;
}
