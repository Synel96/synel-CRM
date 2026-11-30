/*
 * Egy rekord áttekintő (olvasható) nézete: felül a fontos számok (pl.
 * „3 kapcsolat · 2 aktív szolgáltatás”), alatta a kitöltött mezők. A
 * szerkesztés külön gombbal nyílik (lásd EntitySheet).
 */
import { displayValue, type FormField } from "@/src/crm/fields";
import { formatDate, formatDateTime, formatMoney } from "@/src/crm/i18n";
import { cn } from "@/lib/utils";

export type RecordStat = { label: string; count: number; href?: string };

export function RecordStats({ stats }: { stats: RecordStat[] }) {
  const shown = stats.filter((s) => s.count > 0);
  if (!shown.length) return null;
  return (
    <ul className="flex flex-wrap gap-2">
      {shown.map((s) => {
        const body = (
          <>
            <span className="text-muted-foreground text-xs">{s.label}</span>
            <span className="text-base font-semibold tabular-nums">{s.count}</span>
          </>
        );
        return (
          <li key={s.label}>
            {s.href ? (
              <a
                href={s.href}
                className="bg-muted/60 hover:bg-muted flex items-baseline gap-1.5 rounded-lg px-3 py-1.5"
              >
                {body}
              </a>
            ) : (
              <span className="bg-muted/60 flex items-baseline gap-1.5 rounded-lg px-3 py-1.5">
                {body}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

const FORMATS = { money: formatMoney, date: formatDate, dateTime: formatDateTime };

export function RecordView({
  fields,
  record,
}: {
  fields: FormField[];
  record: Record<string, unknown>;
}) {
  const rows = fields
    .map((f) => ({ f, v: displayValue(f, record, FORMATS) }))
    .filter((r): r is { f: FormField; v: NonNullable<typeof r.v> } => r.v !== null);
  return (
    <dl className="grid grid-cols-1 gap-x-4 gap-y-3 text-sm sm:grid-cols-2">
      {rows.map(({ f, v }) => (
        <div
          key={f.name}
          className={cn(
            "flex min-w-0 flex-col gap-0.5",
            (f.wide || f.type === "textarea") && "sm:col-span-2"
          )}
        >
          <dt className="text-muted-foreground text-xs">{f.label}</dt>
          <dd className={cn("min-w-0 break-words", f.type === "textarea" && "whitespace-pre-line")}>
            {v.href ? (
              <a
                href={v.href}
                className="text-(--crm-accent) hover:underline"
                {...(f.type === "url" ? { target: "_blank", rel: "noopener noreferrer" } : {})}
              >
                {v.text}
              </a>
            ) : (
              v.text
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}
