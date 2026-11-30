/* Az áttekintő nézet számai a mag rekordjaihoz (kapcsolat, cég, üzlet). */
import type { CrmConfig } from "./config";
import { t } from "./i18n";
import type { CrmData, Id, RelatedRef } from "./types";

export type CoreStat = { label: string; count: number };

const openDealsLabel = () => `${t("stats.openDeals")} ${t("nav.deals").toLowerCase()}`;

function openDeals(
  data: CrmData,
  config: CrmConfig,
  match: (d: CrmData["deals"][number]) => boolean
) {
  const closed = new Set(config.pipeline.filter((s) => s.kind !== "open").map((s) => s.id));
  return data.deals.filter((d) => !closed.has(d.stageId) && match(d)).length;
}

const openTasks = (data: CrmData, ref: RelatedRef) =>
  data.tasks.filter((x) => !x.done && x.related?.type === ref.type && x.related.id === ref.id)
    .length;

export function companyStats(data: CrmData, config: CrmConfig, id: Id): CoreStat[] {
  return [
    { label: t("nav.contacts"), count: data.contacts.filter((c) => c.companyId === id).length },
    ...(config.modules.deals
      ? [{ label: openDealsLabel(), count: openDeals(data, config, (d) => d.companyId === id) }]
      : []),
    ...(config.modules.tasks
      ? [{ label: t("stats.openTasks"), count: openTasks(data, { type: "company", id }) }]
      : []),
  ];
}

export function contactStats(data: CrmData, config: CrmConfig, id: Id): CoreStat[] {
  return [
    ...(config.modules.deals
      ? [{ label: openDealsLabel(), count: openDeals(data, config, (d) => d.contactId === id) }]
      : []),
    ...(config.modules.tasks
      ? [{ label: t("stats.openTasks"), count: openTasks(data, { type: "contact", id }) }]
      : []),
  ];
}

export function dealStats(data: CrmData, config: CrmConfig, id: Id): CoreStat[] {
  return config.modules.tasks
    ? [{ label: t("stats.openTasks"), count: openTasks(data, { type: "deal", id }) }]
    : [];
}
