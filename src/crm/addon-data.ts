import type { CrmAddon } from "./addons";
import type { CrmConfig } from "./config";
import type { Collection, CrmData, Id } from "./types";

/**
 * Minden aktív bővítménynek legyen (normalizált) adata. Ha hiányzik:
 * mintaadatos indulásnál a bővítmény seed-je, egyébként üres állapot.
 */
export function ensureAddonData(
  data: CrmData,
  addons: CrmAddon[],
  config: CrmConfig,
  { seed }: { seed: boolean }
): CrmData {
  const next = { ...data.addons };
  // A seed csak a most bekapcsolt bővítmények adatait látja (egy kikapcsolt
  // bővítmény megmaradt adataira nem hivatkozhat).
  const visible = () =>
    Object.fromEntries(
      addons.filter((x) => next[x.id] !== undefined).map((x) => [x.id, next[x.id]])
    );
  for (const a of addons) {
    const raw = next[a.id];
    if (raw === undefined) {
      // A seed a korábban előkészített bővítmények adatait is látja (pl. egy
      // vélemény hivatkozhat egy szolgáltatásra) – a registry sorrendje számít.
      next[a.id] = seed && a.seed ? a.seed({ ...data, addons: visible() }, config) : a.emptyData();
    } else if (a.normalize) {
      next[a.id] = a.normalize(raw);
    }
  }
  return { ...data, addons: next };
}

/** Mag-rekord törlése után a bővítmények saját takarítása. */
export function applyCoreRemove(
  data: CrmData,
  addons: CrmAddon[],
  collection: Collection,
  id: Id
): CrmData {
  const next = { ...data.addons };
  for (const a of addons) {
    if (a.onCoreRemove && next[a.id] !== undefined) {
      // Kikapcsolt bővítmény régi adata is lehet: előbb a mostani formára hozzuk.
      const current = a.normalize ? a.normalize(next[a.id]) : next[a.id];
      next[a.id] = a.onCoreRemove(current, collection, id);
    }
  }
  return { ...data, addons: next };
}

/** Mag-rekord létrehozása/módosítása után a bővítmények saját igazítása. */
export function applyCoreSave(
  data: CrmData,
  addons: CrmAddon[],
  collection: Collection,
  id: Id
): CrmData {
  let next = data.addons;
  for (const a of addons) {
    if (!a.onCoreSave || next[a.id] === undefined) continue;
    const before = next[a.id];
    const after = a.onCoreSave(before, collection, id, data);
    if (after !== before) next = { ...next, [a.id]: after };
  }
  return next === data.addons ? data : { ...data, addons: next };
}
