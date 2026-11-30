/*
 * Egyszerű, függőségmentes SVG-diagram a Diagramok oldalhoz: oszlop (idősor,
 * halmozva vagy csoportosítva) és vízszintes sáv (kategóriák). Minden érték
 * elérhető hover/fókusz nélkül is: jelmagyarázat + táblázatos nézet.
 * Színek: --series-1… (fix sorrendben, világos és sötét módra külön).
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { ChartSpec } from "@/src/crm/charts";
import { t } from "@/src/crm/i18n";

const SERIES_COLORS = ["var(--series-1)", "var(--series-2)", "var(--series-3)", "var(--series-4)"];
const colorOf = (i: number) => SERIES_COLORS[i % SERIES_COLORS.length];

const BAR_MAX = 24;
const GAP = 2;
const RADIUS = 4;

type Props = {
  spec: ChartSpec;
  /** Teljes érték (tooltip, táblázat), pl. „300 000 Ft”. */
  format: (value: number) => string;
  /** Rövid tengelyfelirat, pl. „300 E”. */
  formatAxis: (value: number) => string;
};

/** Szép felső határ és osztások a tengelyhez (0 / 100 / 200 …). */
export function niceTicks(max: number, count = 4, integer = false): number[] {
  if (max <= 0) return [0, 1];
  const raw = integer ? Math.max(1, max / count) : max / count;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= raw) ?? raw;
  const top = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  return ticks;
}

/** Oszlop útvonala: felül lekerekített, az alapvonalon szögletes. */
function columnPath(x: number, y: number, w: number, h: number, round: boolean): string {
  if (h <= 0) return "";
  const r = round ? Math.min(RADIUS, w / 2, h) : 0;
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

/** Vízszintes sáv: a végén lekerekített, a kezdetén szögletes. */
function barPath(x: number, y: number, w: number, h: number): string {
  if (w <= 0) return "";
  const r = Math.min(RADIUS, h / 2, w);
  return `M${x},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x}Z`;
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

export function Chart({ spec, format, formatAxis }: Props) {
  const [table, setTable] = useState(false);
  const empty = spec.series.every((s) => s.values.every((v) => v === 0));
  return (
    <Card className="gap-3">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="min-w-0">
          <CardTitle>{spec.title}</CardTitle>
          {spec.description && (
            <p className="text-muted-foreground mt-0.5 text-xs">{spec.description}</p>
          )}
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs"
          aria-pressed={table}
          onClick={() => setTable((v) => !v)}
        >
          {table ? t("charts.showChart") : t("charts.showTable")}
        </Button>
      </div>
      {spec.series.length > 1 && <Legend spec={spec} />}
      {empty ? (
        <p className="text-muted-foreground py-10 text-center text-sm">{t("charts.empty")}</p>
      ) : table ? (
        <DataTableView spec={spec} format={format} />
      ) : spec.kind === "bar" ? (
        <BarChart spec={spec} format={format} />
      ) : (
        <ColumnChart spec={spec} format={format} formatAxis={formatAxis} />
      )}
    </Card>
  );
}

function Legend({ spec }: { spec: ChartSpec }) {
  return (
    <ul className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-xs">
      {spec.series.map((s, i) => (
        <li key={s.id} className="flex items-center gap-1.5">
          <span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: colorOf(i) }} />
          {s.label}
        </li>
      ))}
    </ul>
  );
}

function Tooltip({
  spec,
  index,
  format,
  style,
}: {
  spec: ChartSpec;
  index: number;
  format: (v: number) => string;
  style: React.CSSProperties;
}) {
  const total = spec.series.reduce((sum, s) => sum + s.values[index], 0);
  return (
    <div
      role="status"
      className="bg-popover text-popover-foreground pointer-events-none absolute z-10 min-w-36 rounded-lg border px-3 py-2 text-xs shadow-(--shadow-raised)"
      style={style}
    >
      <p className="text-muted-foreground mb-1 font-medium">{spec.categoryLabels[index]}</p>
      <ul className="flex flex-col gap-0.5">
        {spec.series.map((s, i) => (
          <li key={s.id} className="flex items-center gap-2">
            <span
              aria-hidden
              className="h-0.5 w-3 rounded-full"
              style={{ background: colorOf(i) }}
            />
            <span className="font-semibold tabular-nums">{format(s.values[index])}</span>
            {spec.series.length > 1 && <span className="text-muted-foreground">{s.label}</span>}
          </li>
        ))}
      </ul>
      {spec.stacked && spec.series.length > 1 && (
        <p className="mt-1 border-t pt-1">
          <span className="font-semibold tabular-nums">{format(total)}</span>{" "}
          <span className="text-muted-foreground">{t("charts.total")}</span>
        </p>
      )}
    </div>
  );
}

const describe = (spec: ChartSpec, i: number, format: (v: number) => string) =>
  `${spec.categoryLabels[i]}: ${spec.series.map((s) => `${s.label} ${format(s.values[i])}`).join(", ")}`;

function ColumnChart({ spec, format, formatAxis }: Props) {
  const [ref, width] = useWidth();
  const [active, setActive] = useState<number | null>(null);
  const height = 220;
  const n = spec.categories.length;
  const totals = spec.categories.map((_, i) =>
    spec.stacked
      ? spec.series.reduce((sum, s) => sum + s.values[i], 0)
      : Math.max(...spec.series.map((s) => s.values[i]))
  );
  // Darabszámnál egész lépések (nincs „0,25 ajánlat”).
  const ticks = niceTicks(Math.max(...totals), 4, spec.unit === "count");
  const top = ticks[ticks.length - 1];
  const margin = { top: 8, right: 4, bottom: 24, left: 52 };
  const innerW = Math.max(0, width - margin.left - margin.right);
  const innerH = height - margin.top - margin.bottom;
  const band = n ? innerW / n : 0;
  const y = (v: number) => margin.top + innerH - (v / top) * innerH;
  const groups = spec.stacked ? 1 : spec.series.length;
  const barW = Math.max(2, Math.min(BAR_MAX, (band * 0.7 - GAP * (groups - 1)) / groups));
  const groupW = barW * groups + GAP * (groups - 1);
  // Ahány hónapfelirat elfér egymás mellett.
  const labelStep = Math.max(1, Math.ceil((n * 46) / Math.max(1, innerW)));

  return (
    <div ref={ref} className="relative" onPointerLeave={() => setActive(null)}>
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={spec.title} className="block">
          {ticks.map((v) => (
            <g key={v}>
              <line
                x1={margin.left}
                x2={width - margin.right}
                y1={y(v)}
                y2={y(v)}
                className="stroke-border"
                strokeWidth={1}
              />
              <text
                x={margin.left - 8}
                y={y(v)}
                dy="0.32em"
                textAnchor="end"
                className="fill-muted-foreground text-[11px] tabular-nums"
              >
                {formatAxis(v)}
              </text>
            </g>
          ))}
          {spec.categories.map((key, i) => {
            const x0 = margin.left + band * i + (band - groupW) / 2;
            let stackY = y(0);
            const segments = spec.series.map((s, si) => {
              const v = s.values[i];
              if (spec.stacked) {
                const h = (v / top) * innerH;
                const isTop = spec.series.slice(si + 1).every((o) => o.values[i] === 0);
                // A szegmensek között 2 px rés (a felső szegmens alatt hagyjuk ki).
                const gap = si > 0 && h > GAP ? GAP : 0;
                const seg = {
                  d: columnPath(x0, stackY - h, barW, h - gap, isTop),
                  color: colorOf(si),
                };
                stackY -= h;
                return seg;
              }
              const h = (v / top) * innerH;
              return {
                d: columnPath(x0 + si * (barW + GAP), y(0) - h, barW, h, true),
                color: colorOf(si),
              };
            });
            return (
              <g
                key={key}
                tabIndex={0}
                role="img"
                aria-label={describe(spec, i, format)}
                onPointerEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
                className="outline-none"
              >
                <rect
                  x={margin.left + band * i}
                  y={margin.top}
                  width={band}
                  height={innerH}
                  className={active === i ? "fill-muted/70" : "fill-transparent"}
                />
                {segments.map((seg, si) => (
                  <path key={si} d={seg.d} fill={seg.color} />
                ))}
                {i % labelStep === (n - 1) % labelStep && (
                  <text
                    x={margin.left + band * i + band / 2}
                    y={height - 6}
                    textAnchor="middle"
                    className="fill-muted-foreground text-[11px]"
                  >
                    {spec.categoryLabels[i]}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      )}
      {active !== null && width > 0 && (
        <Tooltip
          spec={spec}
          index={active}
          format={format}
          style={{
            top: margin.top,
            ...(margin.left + band * (active + 0.5) > width / 2
              ? { right: width - (margin.left + band * active) + 6 }
              : { left: margin.left + band * (active + 1) + 6 }),
          }}
        />
      )}
    </div>
  );
}

/** Vízszintes sávok (pl. fázisonkénti érték): az érték a sáv végén. */
function BarChart({ spec, format }: { spec: ChartSpec; format: (v: number) => string }) {
  const values = spec.series[0]?.values ?? [];
  const max = Math.max(1, ...values);
  return (
    <ul className="flex flex-col gap-2.5">
      {spec.categories.map((key, i) => (
        <li
          key={key}
          className="grid grid-cols-[7rem_1fr] items-center gap-x-3 text-sm sm:grid-cols-[10rem_1fr]"
        >
          <span className="truncate">{spec.categoryLabels[i]}</span>
          <span className="flex min-w-0 items-center gap-2">
            <svg
              aria-hidden
              className="h-4 min-w-0 flex-1 overflow-visible"
              preserveAspectRatio="none"
              viewBox="0 0 100 16"
            >
              <path d={barPath(0, 2, (values[i] / max) * 100, 12)} fill={colorOf(0)} />
            </svg>
            <span className="text-muted-foreground w-28 shrink-0 text-right text-xs tabular-nums">
              {format(values[i])}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function DataTableView({ spec, format }: { spec: ChartSpec; format: (v: number) => string }) {
  const showTotal = spec.stacked && spec.series.length > 1;
  const cell = (children: ReactNode, head = false, right = false) => {
    const Tag = head ? "th" : "td";
    return (
      <Tag
        className={cn("px-3 py-1.5", right && "text-right tabular-nums", head && "font-semibold")}
      >
        {children}
      </Tag>
    );
  };
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-muted-foreground border-b text-left text-xs">
          <tr>
            {cell(spec.kind === "bar" ? "" : t("charts.month"), true)}
            {spec.series.map((s) => (
              <th key={s.id} className="px-3 py-1.5 text-right font-semibold">
                {s.label}
              </th>
            ))}
            {showTotal && cell(t("charts.total"), true, true)}
          </tr>
        </thead>
        <tbody className="divide-y">
          {spec.categories.map((key, i) => (
            <tr key={key}>
              {cell(spec.categoryLabels[i])}
              {spec.series.map((s) => (
                <td key={s.id} className="px-3 py-1.5 text-right tabular-nums">
                  {format(s.values[i])}
                </td>
              ))}
              {showTotal &&
                cell(format(spec.series.reduce((sum, s) => sum + s.values[i], 0)), false, true)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
