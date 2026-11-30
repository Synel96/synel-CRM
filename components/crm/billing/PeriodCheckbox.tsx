import { checkablePeriod, isPaid, periodOf, type Billable } from "@/src/crm/billing";
import { periodLabel } from "./Payments";
import { PaidLabel } from "./StatusBadge";

/**
 * „Fizetve” pipa a listákban: futó tételnél a mostani időszakra, hamarosan
 * indulónál az elsőre (ilyenkor az időszak neve is látszik, pl. „2026. december”).
 */
export function PeriodCheckbox({
  item,
  paidText,
  unpaidText,
  onChange,
}: {
  item: Billable;
  paidText: string;
  unpaidText: string;
  onChange: (period: string, paid: boolean) => void;
}) {
  const today = new Date();
  const period = checkablePeriod(item, today);
  if (!period) return null;
  const paid = isPaid(item, period);
  const other = period !== periodOf(item.billing, today);
  return (
    <label className="flex items-center gap-1.5 text-xs whitespace-nowrap">
      <input
        type="checkbox"
        checked={paid}
        onChange={(e) => onChange(period, e.target.checked)}
        className="size-4 accent-(--crm-accent)"
        aria-label={`${paidText}: ${item.name}${other ? ` (${periodLabel(period)})` : ""}`}
      />
      <PaidLabel paid={paid} paidText={paidText} unpaidText={unpaidText} />
      {other && (
        <span className="text-muted-foreground hidden sm:inline">({periodLabel(period)})</span>
      )}
    </label>
  );
}
