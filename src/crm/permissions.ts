/*
 * Jogosultságok backendes módban. A backend a bejelentkezett felhasználóhoz
 * adja meg (GET /crm-api/auth/me/ → user.permissions), és minden mentésnél
 * ő is ellenőrzi; a CRM ez alapján rejti el, amihez nincs joga.
 *
 * Az adatok három területre oszlanak:
 *   business – kapcsolatok, cégek, ajánlatok, feladatok, tevékenységek,
 *              és az üzleti bővítmények (pl. dokumentumok, ingatlanok)
 *   finance  – pénzügyi bővítmények (szerződések, kiadások) és a Diagramok
 *   content  – a weboldal tartalma (a „content” csoport bővítményei)
 * Szintek: none (nem is látszik), edit (megnézheti, létrehozhat, módosíthat),
 * full (törölhet is). A mag csak az admint ismeri; a többi szerep
 * (üzletvezető, alkalmazott, tartalomszerkesztő) választható alapbeállítás,
 * amit a backend ad meg telepítésenként.
 */
import { createContext, useContext, useSyncExternalStore } from "react";
import type { CrmAddon } from "./addons";
import { getApiClient, type AuthState } from "./remote";

export type Area = "business" | "finance" | "content";
export type Level = "none" | "edit" | "full";
export type Permissions = {
  role: string;
  areas: Record<Area, Level>;
  export: boolean;
  users: boolean;
  /** Láthatja-e a naplót (régi backendnél hiányzik: nem). */
  log?: boolean;
};

/** Böngészős tárolásnál, és ha a backend nem küld jogosultságot: minden szabad. */
export const FULL_ACCESS: Permissions = {
  role: "admin",
  areas: { business: "full", finance: "full", content: "full" },
  export: true,
  users: true,
  log: true,
};

export const STANDARD_ROLES = ["admin", "manager", "employee", "editor"] as const;

export function permissionsOf(auth: AuthState | null | undefined): Permissions {
  return auth?.status === "authenticated" && auth.user.permissions
    ? auth.user.permissions
    : FULL_ACCESS;
}

export const addonArea = (addon: Pick<CrmAddon, "area" | "group">): Area =>
  addon.area ?? (addon.group === "content" ? "content" : "business");

/** Egy gyűjtemény területe ("contacts", "addon:blog:items", "addon:blog" …). */
export function collectionArea(collection: string, addons: CrmAddon[]): Area {
  if (!collection.startsWith("addon:")) return "business";
  const addon = addons.find((a) => a.id === collection.split(":")[1]);
  return addon ? addonArea(addon) : "business";
}

export type Operation = "read" | "edit" | "delete";

export function can(permissions: Permissions, area: Area, op: Operation): boolean {
  const level = permissions.areas[area] ?? "none";
  if (op === "read") return level !== "none";
  if (op === "edit") return level === "edit" || level === "full";
  return level === "full";
}

/** Melyik területhez tartozik egy oldal (null: mindenkié, pl. Áttekintés, Beállítások). */
export function pathArea(pathname: string, addons: CrmAddon[]): Area | null {
  const under = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  if (under("/charts")) return "finance";
  if (["/contacts", "/companies", "/deals", "/tasks"].some(under)) return "business";
  for (const addon of addons) {
    if (addon.nav().some((n) => under(n.href))) return addonArea(addon);
  }
  return null;
}

const noop = () => () => {};

/** A bejelentkezett felhasználó jogosultságai (böngészős módban: minden). */
export function usePermissions(): Permissions {
  const client = getApiClient();
  const auth = useSyncExternalStore(
    client?.subscribeAuth ?? noop,
    client?.getAuth ?? (() => null),
    () => null
  );
  return permissionsOf(auth);
}

/** Az aktuális oldal területe (az AppShell adja meg). */
export const PageAreaContext = createContext<Area>("business");

/** Szabad-e az aktuális oldal területén (pl. törlés gomb megjelenítése). */
export function useCan(op: Operation, area?: Area): boolean {
  const pageArea = useContext(PageAreaContext);
  return can(usePermissions(), area ?? pageArea, op);
}
