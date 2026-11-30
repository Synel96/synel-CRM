import { useEffect, type ComponentType, type ReactNode } from "react";
import crmConfig from "@/crm.config";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { t } from "@/src/crm/i18n";
import { useCrm } from "@/src/crm/store";

type Props = {
  title: string;
  actions?: ReactNode;
  /** Ha a modul ki van kapcsolva a configban, üzenetet mutat. */
  enabled?: boolean;
  children: ReactNode;
};

/** Oldalkeret: cím, akciógombok, betöltési állapot, kikapcsolt modul. */
export function CrmPage({ title, actions, enabled = true, children }: Props) {
  const { status } = useCrm();

  useEffect(() => {
    document.title = `${title} | ${crmConfig.brand.name}`;
  }, [title]);

  return (
    <div className="flex flex-col gap-6 md:gap-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[1.75rem] leading-tight font-semibold tracking-tight">{title}</h1>
        {enabled && status === "ready" && actions && (
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
        )}
      </div>
      {!enabled ? (
        <p className="text-muted-foreground">{t("common.moduleDisabled")}</p>
      ) : status === "loading" ? (
        <p className="text-muted-foreground">{t("common.loading")}</p>
      ) : (
        children
      )}
    </div>
  );
}

export function EmptyState({ children }: { children?: ReactNode }) {
  return (
    <div className="text-muted-foreground bg-card/50 rounded-2xl border border-dashed p-10 text-center text-sm">
      {children ?? t("common.empty")}
    </div>
  );
}

/**
 * KPI-dobozok rácsa: az oszlopszám a dobozok számához igazodik, így a sor
 * mindig kitöltött (pl. kikapcsolt Üzletek modulnál sem marad üres hely,
 * és 6 doboz sem tör 5 + 1-re).
 */
export function KpiGrid({ count, children }: { count: number; children: ReactNode }) {
  const cols = Math.max(1, Math.min(count, 6));
  return (
    <div
      style={{ ["--kpi-cols" as string]: cols }}
      className={
        cols <= 4
          ? "grid grid-cols-2 gap-3 lg:grid-cols-[repeat(var(--kpi-cols),minmax(0,1fr))] [&>*:last-child:nth-child(odd)]:col-span-2 lg:[&>*:last-child:nth-child(odd)]:col-span-1"
          : "grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-[repeat(var(--kpi-cols),minmax(0,1fr))] max-md:[&>*:last-child:nth-child(odd)]:col-span-2"
      }
    >
      {children}
    </div>
  );
}

/** Egy KPI-doboz: felirat + érték (hosszú összeg kis helyen sem lóg ki). */
export function KpiCard({
  label,
  value,
  icon: Icon,
  tone = "accent",
  valueTone,
  hint,
  className,
  href,
}: {
  label: string;
  value: string;
  icon?: ComponentType<{ className?: string }>;
  /** Az ikon színe (pl. pénz: success, lejárt: danger). */
  tone?: KpiTone;
  /** A szám színe; alapból semleges. Pénzösszegnél: success. */
  valueTone?: KpiTone;
  /** Rövid magyarázat a szám alatt (pl. „2 tétel”). */
  hint?: string;
  className?: string;
  /** Kattintásra ide visz (pl. a részletes listára). */
  href?: string;
}) {
  // Container query: a betűméret a doboz szélességéhez igazodik, így a
  // hosszú összeg (pl. „19 000 000 Ft”) keskeny dobozban sem törik és nem lóg ki.
  const card = (
    <Card
      className={cn(
        "@container min-w-0 gap-3",
        href && "h-full transition-shadow group-hover:shadow-(--shadow-raised)",
        !href && className
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-muted-foreground text-[13px] leading-snug font-medium">{label}</p>
        {Icon && (
          <span
            aria-hidden
            className={cn(
              "flex size-6 shrink-0 items-center justify-center rounded-md @[9rem]:size-7 @[9rem]:rounded-lg @[12rem]:size-8",
              TONES[tone]
            )}
          >
            <Icon className="size-3 @[9rem]:size-3.5 @[12rem]:size-4" />
          </span>
        )}
      </div>
      <p
        className={cn(
          "mt-auto text-lg font-semibold tracking-tight whitespace-nowrap tabular-nums @[9rem]:text-xl @[12rem]:text-2xl",
          valueTone && VALUE_TONES[valueTone]
        )}
      >
        {value}
      </p>
      {hint && <p className="text-muted-foreground -mt-2 text-xs">{hint}</p>}
    </Card>
  );
  return href ? (
    <a
      href={href}
      className={cn("group min-w-0 rounded-2xl focus-visible:outline-2", className)}
      aria-label={`${label}: ${value}`}
    >
      {card}
    </a>
  ) : (
    card
  );
}

export type KpiTone = "accent" | "success" | "danger" | "muted";

const VALUE_TONES: Record<KpiTone, string> = {
  accent: "text-(--crm-accent)",
  success: "text-emerald-600 dark:text-emerald-400",
  danger: "text-destructive",
  muted: "text-muted-foreground",
};

const TONES = {
  accent: "bg-(--crm-accent)/10 text-(--crm-accent)",
  success: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  danger: "bg-destructive/10 text-destructive",
  muted: "bg-muted text-muted-foreground",
};

export const accentButton =
  "bg-(--crm-accent) text-white shadow-[0_1px_2px_rgb(0_0_0/0.12),inset_0_1px_0_rgb(255_255_255/0.15)] hover:bg-(--crm-accent)/90";
