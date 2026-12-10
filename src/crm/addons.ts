/*
 * Bővítmény (addon) interfész. Egy bővítmény egy önálló mappa a modules/
 * alatt, ami ezt az objektumot exportálja. Bekapcsolás:
 *   1. src/crm/addon-registry.ts – felvenni az elérhetők közé (egyszer)
 *   2. crm.config.ts – `addons: ["<id>"]`
 * A bővítmény oldalai (`+Page.tsx` + `+route.ts`) a saját mappájában élnek.
 */
import type { LucideIcon } from "lucide-react";
import type { ComponentType } from "react";
import type { ChartSeries, ChartSpec } from "./charts";
import type { CrmConfig } from "./config";
import type { Collection, CrmData, Id, RelatedRef } from "./types";

/** Menücsoport: üzleti rész vagy tartalomkezelés (blog, galéria, …). */
export type AddonGroup = "business" | "content";

export type AddonNavItem = {
  href: string;
  /** Felülírja a bővítmény csoportját ennél a menüpontnál. */
  group?: AddonGroup;
  /** Menüpont azonosító – a config `labels` mezőjével átnevezhető. */
  id: string;
  label: string;
  icon: LucideIcon;
};

export interface CrmAddon<D = unknown> {
  id: string;
  name: string;
  /**
   * Hová tartozik a menüben és az Áttekintésen: "business" (alapértelmezés,
   * pl. ingatlanok) vagy "content" (tartalomkezelés: blog, galéria, …).
   */
  group?: AddonGroup;
  /**
   * Jogosultsági terület (src/crm/permissions.ts): alapból a csoportja
   * ("content" → content, különben business); a pénzügyi bővítményeknél
   * "finance" (pl. szerződések, kiadások).
   */
  area?: "business" | "finance" | "content";
  /** Menüpontok (a bővítmény csoportjába kerülnek). */
  nav: () => AddonNavItem[];

  /** Üres kezdőállapot. */
  emptyData: () => D;
  /** Betöltött/importált adat normalizálása (hiányzó mezők pótlása). */
  normalize?: (raw: unknown) => D;
  /** Mintaadatok – a mag mintaadataira (pl. kapcsolatokra) hivatkozhat. */
  seed?: (core: CrmData, config: CrmConfig) => D;

  /** Mag-rekord törlésekor (pl. kapcsolat) a bővítmény adatainak takarítása. */
  onCoreRemove?: (data: D, collection: Collection, id: Id) => D;
  /**
   * Mag-rekord létrehozása vagy módosítása után (pl. egy ügylet fázist vált):
   * a bővítmény a saját adatait igazíthatja hozzá (pl. az ingatlan státuszát).
   * A `core` már a módosított mag-adat.
   */
  onCoreSave?: (data: D, collection: Collection, id: Id, core: CrmData) => D;
  /** Tevékenységek/feladatok hivatkozásának olvasható neve (pl. ingatlan címe). */
  relatedLabel?: (data: D, ref: RelatedRef) => string | undefined;
  /** Link a hivatkozott rekord szerkesztőjére (pl. „/properties?id=…”), ha van. */
  relatedHref?: (ref: RelatedRef) => string | undefined;
  /** Rövid összesítő a Beállítások oldalra (pl. „12 ingatlan”). */
  summary?: (data: D) => { label: string; count: number }[];

  /** Bevételi adatsor(ok) a Diagramok „Bevétel havonta” diagramjába (hónapok szerint). */
  revenue?: (data: D, core: CrmData, months: string[]) => ChartSeries[];
  /** Kiadási adatsor(ok) a „Bevétel és kiadás havonta” diagramba (hónapok szerint). */
  expenses?: (data: D, core: CrmData, months: string[]) => ChartSeries[];
  /** Saját diagramok a Diagramok oldalra. */
  charts?: (data: D, core: CrmData, months: string[]) => ChartSpec[];

  /** Widget az Áttekintés oldalra. */
  DashboardWidget?: ComponentType;
  /**
   * Számok egy kapcsolat / cég / üzlet áttekintő nézetének tetejére
   * (pl. „2 aktív szolgáltatás”). Csak a 0-nál nagyobbak jelennek meg.
   */
  recordStats?: (data: D, core: CrmData, ref: RelatedRef) => { label: string; count: number }[];
  /** Panel a kapcsolat szerkesztőjében (pl. a kapcsolat ingatlanai). */
  ContactPanel?: ComponentType<{ contactId: Id }>;
  /** Panel a cég szerkesztőjében (pl. a cég szerződései). */
  CompanyPanel?: ComponentType<{ companyId: Id }>;
  /** Panel az üzlet szerkesztőjében (pl. az üzlethez tartozó ingatlan). */
  DealPanel?: ComponentType<{ dealId: Id }>;
}

/**
 * Típushelyes bővítmény-definíció. A belső adattípus (D) a definíción belül
 * ellenőrzött; kifelé általános CrmAddon-ként kezeljük (a registry így
 * különböző bővítményeket tarthat egy listában).
 */
export function defineAddon<D>(addon: CrmAddon<D>): CrmAddon {
  return addon as unknown as CrmAddon;
}
