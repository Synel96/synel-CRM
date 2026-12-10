import { useEffect, useSyncExternalStore } from "react";
import crmConfig from "@/crm.config";
import { activeAddons, availableAddons } from "./addon-registry";
import { applyCoreRemove, applyCoreSave, ensureAddonData } from "./addon-data";
import type { CrmAddon } from "./addons";
import type { CrmConfig } from "./config";
import { createDemoData } from "./seed";
import * as ops from "./operations";
import { t } from "./i18n";
import { can, collectionArea, permissionsOf } from "./permissions";
import { apiAdapter, getApiClient, patchCollections, SyncError, type RemoteRecord } from "./remote";
import { localStorageAdapter, type StorageAdapter } from "./storage";
import { emptyData, type Collection, type CrmData, type Id, type NewRecord } from "./types";

type State = {
  status: "loading" | "ready" | "error";
  data: CrmData;
  error?: string;
  /** Tájékoztatás (pl. ütközés: a rekordot közben más módosította). */
  notice?: string;
};

type StoreOptions = {
  config: CrmConfig;
  addons: CrmAddon[];
  /**
   * Törléskor ezek a bővítmények is rendbe teszik az adataikat – a kikapcsoltak
   * is, ha van tőlük megmaradt adat, így visszakapcsoláskor nincs bennük
   * hivatkozás törölt rekordra. Alapból: `addons`.
   */
  cleanupAddons?: CrmAddon[];
  /** Üres tárolónál mintaadatokkal induljon-e. */
  seedDemoData: boolean;
  /** Backendes tárolás: nincs mintaadat, törlés és teljes csere. */
  remote?: boolean;
};

export function createCrmStore(adapter: StorageAdapter, options: StoreOptions) {
  const { config, addons } = options;
  const cleanupAddons = options.cleanupAddons ?? addons;
  let state: State = { status: "loading", data: emptyData() };
  const listeners = new Set<() => void>();
  let started = false;

  const emit = () => listeners.forEach((l) => l());
  const set = (next: State) => {
    state = next;
    emit();
  };

  const commit = (data: CrmData) => {
    set({ status: "ready", data });
    adapter.save(data).then(
      () => {
        if (state.error) set({ ...state, error: undefined });
      },
      (err) => {
        console.error("CRM mentés sikertelen", err);
        set({ ...state, error: err instanceof SyncError ? err.message : "A mentés nem sikerült" });
      }
    );
  };

  // Ütközés: a szerver változata kerül az adatba, és szólunk róla.
  adapter.onConflict?.((items, messages) => {
    set({
      ...state,
      data: patchCollections(
        state.data,
        items.map((i) => ({ ...i, record: i.record as RemoteRecord | null }))
      ),
      notice: `${messages.join(" · ")}. ${t("common.conflictHint")}`,
    });
  });

  const normalize = (data: CrmData) => ensureAddonData(data, addons, config, { seed: false });
  let refreshing = false;

  /** Friss adat a szerverről (backendes mód); a helyi, még el nem mentett módosítások megmaradnak. */
  async function refresh() {
    if (!adapter.refresh || state.status !== "ready" || refreshing) return;
    refreshing = true;
    try {
      const result = await adapter.refresh(normalize, () => state.data);
      if (!result) return;
      if (result.dirty) commit(result.data);
      else if (JSON.stringify(result.data) !== JSON.stringify(state.data))
        set({ ...state, data: result.data });
    } catch (err) {
      console.warn("CRM frissítés sikertelen", err);
    } finally {
      refreshing = false;
    }
  }

  const demoData = () => ensureAddonData(createDemoData(config), addons, config, { seed: true });

  async function start() {
    if (started) return;
    started = true;
    try {
      const loaded = await adapter.load();
      const data = loaded
        ? // Utólag bekapcsolt bővítmény: demó módban mintaadatot kap, egyébként üresen indul.
          ensureAddonData(loaded, addons, config, { seed: options.seedDemoData })
        : options.seedDemoData
          ? demoData()
          : ensureAddonData(emptyData(), addons, config, { seed: false });
      if (!loaded) await adapter.save(data);
      else adapter.markSynced?.(data);
      set({ status: "ready", data });
    } catch (err) {
      set({ status: "error", data: emptyData(), error: String(err) });
    }
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      void start();
      return () => listeners.delete(listener);
    },
    getState: () => state,
    start,
    refresh,
    dismissNotice() {
      if (state.notice) set({ ...state, notice: undefined });
    },
    remote: options.remote === true,

    create<C extends Collection>(collection: C, input: NewRecord<C>) {
      const res = ops.createRecord(state.data, collection, input);
      commit(applyCoreSave(res.data, addons, collection, res.record.id));
      return res.record;
    },
    update<C extends Collection>(collection: C, id: Id, patch: Partial<NewRecord<C>>) {
      commit(
        applyCoreSave(ops.updateRecord(state.data, collection, id, patch), addons, collection, id)
      );
    },
    remove(collection: Collection, id: Id) {
      commit(
        applyCoreRemove(ops.removeRecord(state.data, collection, id), cleanupAddons, collection, id)
      );
    },
    moveDeal(dealId: Id, stageId: string) {
      commit(
        applyCoreSave(
          ops.moveDealToStage(state.data, dealId, stageId, config.pipeline),
          addons,
          "deals",
          dealId
        )
      );
    },

    /** Bővítmény adatának olvasása (a bővítmény saját hook-ja csomagolja). */
    addonData<D>(addonId: string): D {
      return state.data.addons[addonId] as D;
    },
    /**
     * Bővítmény adatának módosítása tiszta függvénnyel. A függvény a mag
     * adatait is módosíthatja (pl. tevékenységek takarítása törléskor).
     */
    updateAddon<D>(addonId: string, fn: (data: D, core: CrmData) => D | [D, CrmData]) {
      const result = fn(state.data.addons[addonId] as D, state.data);
      const [addonData, core] = Array.isArray(result) ? result : [result, state.data];
      commit({ ...core, addons: { ...core.addons, [addonId]: addonData } });
    },

    replaceAll(data: CrmData) {
      if (options.remote) throw new Error("Backendes módban nem cserélhető le minden adat.");
      commit(ensureAddonData(data, addons, config, { seed: false }));
    },
    async resetToDemo() {
      if (options.remote) throw new Error("Backendes módban nincs mintaadat.");
      commit(demoData());
    },
    async clearAll() {
      if (options.remote) throw new Error("Backendes módban nem törölhető minden adat.");
      commit(ensureAddonData(emptyData(), addons, config, { seed: false }));
    },
  };
}

export type CrmStore = ReturnType<typeof createCrmStore>;

let instance: CrmStore | null = null;
// Az API-kliens a remote.ts-ben él (a képfeltöltés is használja).
export { getApiClient };

/** Az alkalmazás egyetlen store-példánya (CSR – csak böngészőben fut). */
export function getCrmStore(): CrmStore {
  if (!instance) {
    const client = getApiClient();
    instance = createCrmStore(
      client
        ? apiAdapter(client, (change) =>
            can(
              permissionsOf(client.getAuth()),
              collectionArea(change.collection, activeAddons()),
              change.op === "delete" ? "delete" : "edit"
            )
          )
        : localStorageAdapter(crmConfig.storageKey),
      {
        config: crmConfig,
        addons: activeAddons(),
        cleanupAddons: availableAddons(),
        seedDemoData: client ? false : crmConfig.seedDemoData,
        remote: client !== null,
      }
    );
  }
  return instance;
}

export function useCrm() {
  const store = getCrmStore();
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);
  return { ...state, store };
}

export const REFRESH_MS = 60_000;

/**
 * Backendes módban percenként, és amikor a lap újra látható lesz, frissíti
 * az adatokat a szerverről, így a többiek módosításai is megjelennek.
 */
export function useAutoRefresh(enabled: boolean) {
  useEffect(() => {
    if (!enabled || !getApiClient()) return;
    const store = getCrmStore();
    const tick = () => {
      if (document.visibilityState === "visible") void store.refresh();
    };
    const timer = setInterval(tick, REFRESH_MS);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("focus", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("focus", tick);
    };
  }, [enabled]);
}
