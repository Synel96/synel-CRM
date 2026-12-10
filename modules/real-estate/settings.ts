import crmConfig from "@/crm.config";
import { DEFAULT_RESERVED_STAGES } from "./logic";
import { ADDON_ID } from "./types";

/**
 * Mely pipeline-fázisokban legyen az ügylet ingatlana „foglalt”.
 * Beállítás: addonSettings: { "real-estate": { reservedStages: ["deposit"] } }
 */
export function reservedStages(): string[] {
  const v = crmConfig.addonSettings[ADDON_ID]?.reservedStages;
  return Array.isArray(v) && v.every((x) => typeof x === "string")
    ? (v as string[])
    : DEFAULT_RESERVED_STAGES;
}
