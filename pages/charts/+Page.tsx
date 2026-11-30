import { useState } from "react";
import crmConfig from "@/crm.config";
import { NativeSelect } from "@/components/ui/input";
import { Chart } from "@/components/crm/Chart";
import { CrmPage } from "@/components/crm/Page";
import { activeAddons } from "@/src/crm/addon-registry";
import { buildCharts, lastMonths, type ChartSpec } from "@/src/crm/charts";
import { formatMoney, locale, t } from "@/src/crm/i18n";
import { useCrm } from "@/src/crm/store";

const RANGES = [6, 12, 24];

const shortMonth = new Intl.DateTimeFormat(locale, { month: "short" });
const monthYear = new Intl.DateTimeFormat(locale, { year: "numeric", month: "short" });
/** „nov.”, az év első hónapjánál és a tartomány elején évvel: „2026. jan.” */
function monthLabel(key: string, first: boolean) {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(y, m - 1, 1);
  return first || m === 1 ? monthYear.format(d) : shortMonth.format(d);
}

const compact = new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 });
const count = new Intl.NumberFormat(locale);

export default function Page() {
  const { data } = useCrm();
  const [range, setRange] = useState(12);
  const months = lastMonths(new Date(), range);
  const charts = buildCharts(data, crmConfig, activeAddons(), months, {
    month: (key) => monthLabel(key, key === months[0]),
    cashflow: t("charts.cashflow"),
    cashflowDescription: t("charts.cashflowDescription"),
    income: t("charts.income"),
    expense: t("charts.expense"),
    revenue: t("charts.revenue"),
    revenueDescription: t("charts.revenueDescription"),
    wonDeals: t("charts.wonDeals"),
    outcomes: t("charts.outcomes"),
    won: t("charts.won"),
    lost: t("charts.lost"),
    newContacts: t("charts.newContacts"),
    openPipeline: t("charts.openPipeline"),
    openPipelineDescription: t("charts.openPipelineDescription"),
    value: t("charts.value"),
  });
  const formatOf = (spec: ChartSpec) => (spec.unit === "money" ? formatMoney : count.format);

  return (
    <CrmPage title={t("nav.charts")} enabled={crmConfig.modules.charts}>
      {/* A szűrő minden diagramra vonatkozik (egy sorban, felül). */}
      <div className="flex items-center gap-2">
        <label htmlFor="chart-range" className="text-muted-foreground text-sm">
          {t("charts.range")}
        </label>
        <NativeSelect
          id="chart-range"
          value={range}
          onChange={(e) => setRange(Number(e.target.value))}
          className="w-auto"
        >
          {RANGES.map((r) => (
            <option key={r} value={r}>
              {r} {t("charts.months")}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {charts.map((spec) => (
          <div
            key={spec.id}
            className={["cashflow", "revenue"].includes(spec.id) ? "lg:col-span-2" : undefined}
          >
            <Chart
              spec={spec}
              format={formatOf(spec)}
              formatAxis={spec.unit === "money" ? (v) => compact.format(v) : count.format}
            />
          </div>
        ))}
      </div>
    </CrmPage>
  );
}
