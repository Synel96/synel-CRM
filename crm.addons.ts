/*
 * ─── ÜGYFÉLSPECIFIKUS BŐVÍTMÉNYEK ────────────────────────────────────────
 * Az ügyfélrepó saját bővítményei (a modules/ alatt, pl. modules/ugyfel-riport). Itt veszed fel
 * őket, a mag (src/crm/addon-registry.ts) módosítása nélkül; bekapcsolni
 * ugyanúgy a crm.config.ts `addons` listájában kell.
 *
 *   import myAddon from "./modules/ugyfel-riport";
 *   export default function clientAddons() { return [myAddon]; }
 *
 * Függvény, nem tömb: így a bővítmény ↔ store ↔ registry import-kör nem
 * okoz gondot (a lista csak első használatkor épül).
 */
import type { CrmAddon } from "./src/crm/addons";

export default function clientAddons(): CrmAddon[] {
  return [];
}
