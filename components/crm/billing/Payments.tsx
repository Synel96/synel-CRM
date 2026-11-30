import { useState } from "react";
import {
  checkablePeriod,
  duePeriods,
  invoicesOf,
  isPaid,
  isPastPeriod,
  periodParts,
  withInvoice,
  withoutInvoice,
  withPaid,
  type Billable,
} from "@/src/crm/billing";
import { formatDate, locale, t } from "@/src/crm/i18n";
import { DocumentChip, UploadButton } from "./Documents";

const monthFmt = new Intl.DateTimeFormat(locale, { year: "numeric", month: "long" });

/** „2026. november”, „2026” vagy „Egyszeri”. */
export function periodLabel(period: string): string {
  if (period === "once") return t("billing.once");
  const { year, month } = periodParts(period);
  return month ? monthFmt.format(new Date(year, month - 1, 1)) : String(year);
}

/**
 * Időszakonként „fizetve” pipa és számlafeltöltés (havi tételnél az utolsó
 * 12 hónap, évesnél az évek, egyszerinél egy sor).
 */
export function Payments<T extends Billable>({
  item,
  invoiceFolder,
  onChange,
  hint,
}: {
  item: T;
  invoiceFolder: string;
  /** A tétel módosítása (pl. store-frissítés). */
  onChange: (fn: (item: T) => T) => void;
  hint?: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const today = new Date();
  const periods = duePeriods(item, today);
  // Hamarosan induló tételnél az első időszak is jelölhető (előre utalás).
  const first = checkablePeriod(item, today);
  if (first && !periods.includes(first)) periods.unshift(first);
  return (
    <section className="flex flex-col gap-2 border-t pt-4">
      <div>
        <h3 className="text-sm font-semibold">{t("billing.payments")}</h3>
        <p className="text-muted-foreground text-xs">{hint ?? t("billing.paymentsHint")}</p>
      </div>
      <ul className="flex flex-col divide-y text-sm">
        {periods.map((period) => {
          const paid = isPaid(item, period);
          const invoices = invoicesOf(item, period);
          return (
            <li key={period} className="flex flex-col gap-1.5 py-2">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={paid}
                    onChange={(e) => onChange((s) => withPaid(s, period, e.target.checked))}
                    className="size-4 accent-(--crm-accent)"
                  />
                  <span className="first-letter:uppercase">{periodLabel(period)}</span>
                </label>
                <span className="flex items-center gap-2">
                  <span
                    className={
                      paid
                        ? "text-xs text-emerald-600 dark:text-emerald-400"
                        : isPastPeriod(item, period, today)
                          ? "text-destructive text-xs"
                          : "text-muted-foreground text-xs"
                    }
                  >
                    {paid
                      ? `${t("billing.paidOn")}: ${formatDate(item.payments[period]?.paidAt ?? null)}`
                      : t("billing.unpaid")}
                  </span>
                  <UploadButton
                    compact
                    folder={invoiceFolder}
                    label={t("billing.invoice")}
                    onUploaded={(doc) => onChange((s) => withInvoice(s, period, doc))}
                    onError={setError}
                  />
                </span>
              </div>
              {invoices.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pl-6">
                  {invoices.map((doc) => (
                    <DocumentChip
                      key={doc.id}
                      doc={doc}
                      onError={setError}
                      onRemove={() => onChange((s) => withoutInvoice(s, period, doc.id))}
                    />
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {error && (
        <p role="alert" className="text-destructive text-xs">
          {error}
        </p>
      )}
    </section>
  );
}
