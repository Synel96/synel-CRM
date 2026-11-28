import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { t } from "@/src/crm/i18n";
import { EmptyState } from "./Page";

export type Column<T> = {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  /** Kisebb képernyőn elrejthető oszlop. */
  hideOnMobile?: boolean;
  className?: string;
};

type Props<T extends { id: string }> = {
  rows: T[];
  columns: Column<T>[];
  onOpen: (row: T) => void;
  /** Az első oszlop szövege, a gomb akadálymentes neve. */
  rowLabel: (row: T) => string;
  filtered?: boolean;
};

export function DataTable<T extends { id: string }>({
  rows,
  columns,
  onOpen,
  rowLabel,
  filtered,
}: Props<T>) {
  if (rows.length === 0) {
    return <EmptyState>{filtered ? t("common.noResults") : t("common.empty")}</EmptyState>;
  }
  return (
    <div className="bg-card overflow-x-auto rounded-2xl border shadow-(--shadow-card)">
      <table className="w-full text-sm">
        <thead className="text-muted-foreground border-b text-left text-[11px] tracking-wider uppercase">
          <tr>
            {columns.map((c) => (
              <th
                key={c.key}
                scope="col"
                className={cn(
                  "px-4 py-3 font-semibold whitespace-nowrap",
                  c.hideOnMobile && "hidden md:table-cell",
                  c.className
                )}
              >
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((row) => (
            <tr key={row.id} className="hover:bg-muted/50 transition-colors">
              {columns.map((c, i) => (
                <td
                  key={c.key}
                  className={cn(
                    "px-4 py-3 align-middle",
                    c.hideOnMobile && "hidden md:table-cell",
                    c.className
                  )}
                >
                  {i === 0 ? (
                    <button
                      type="button"
                      onClick={() => onOpen(row)}
                      className="text-foreground text-left font-medium underline-offset-4 hover:text-(--crm-accent) hover:underline"
                      aria-label={`${t("common.edit")}: ${rowLabel(row)}`}
                    >
                      {c.cell(row)}
                    </button>
                  ) : (
                    c.cell(row)
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
