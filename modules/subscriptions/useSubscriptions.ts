import { useCrm } from "@/src/crm/store";
import type { CrmData } from "@/src/crm/types";
import { emptySubscriptions } from "./logic";
import { ADDON_ID, type SubscriptionsData } from "./types";

type Updater = (
  data: SubscriptionsData,
  core: CrmData
) => SubscriptionsData | [SubscriptionsData, CrmData];

/** A bővítmény adatai + módosító függvény (a CRM store-ra épül). */
export function useSubscriptions() {
  const crm = useCrm();
  const subs = (crm.data.addons[ADDON_ID] as SubscriptionsData | undefined) ?? emptySubscriptions();
  const update = (fn: Updater) => crm.store.updateAddon<SubscriptionsData>(ADDON_ID, fn);
  return { ...crm, subs, update };
}
