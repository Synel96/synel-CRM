import {
  CircleAlertIcon,
  CircleCheckIcon,
  PlusIcon,
  ReceiptIcon,
  WalletCardsIcon,
} from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { KpiCard, KpiGrid } from "@/components/crm/Page";
import { isPaid, isRunning, isUpcoming, periodOf, withPaid } from "@/src/crm/billing";
import { formatMoney } from "@/src/crm/i18n";
import { xt } from "../i18n";
import { expenseStats, expensesOf, updateExpense } from "../logic";
import { ExpenseSheet, type ExpenseTarget } from "./ExpenseSheet";
import type { Id } from "@/src/crm/types";
import type { Expense } from "../types";
import { useExpenses } from "../useExpenses";

/** „5 000 Ft/hó” */
export const amountLabel = (e: Expense) =>
  typeof e.fee === "number" ? `${formatMoney(e.fee)}${xt(`per.${e.billing}`)}` : "—";

/** Az aktuális időszak (e havi / idei / egyszeri) „kifizetve” pipája. */
export function ThisPeriodCheckbox({ item }: { item: Expense }) {
  const { update } = useExpenses();
  const today = new Date();
  const hasFee = typeof item.fee === "number" && item.fee > 0;
  if ((item.billing !== "once" && !hasFee) || !isRunning(item, today)) return null;
  const period = periodOf(item.billing, today);
  const paid = isPaid(item, period);
  return (
    <label className="flex items-center gap-1.5 text-xs whitespace-nowrap">
      <input
        type="checkbox"
        checked={paid}
        onChange={(e) =>
          update((d) => updateExpense(d, item.id, (x) => withPaid(x, period, e.target.checked)))
        }
        className="size-4 accent-(--crm-accent)"
        aria-label={`${xt("paid")}: ${item.name}`}
      />
      <span className={paid ? "text-emerald-600" : "text-muted-foreground"}>
        {paid ? xt("paid") : xt("unpaid")}
      </span>
    </label>
  );
}

export function StatusBadge({ item }: { item: Expense }) {
  const today = new Date();
  if (isUpcoming(item, today)) return <Badge variant="accent">{xt("status.upcoming")}</Badge>;
  if (isRunning(item, today)) return <Badge variant="outline">{xt("status.active")}</Badge>;
  return <Badge variant="outline">{xt(`status.${item.status}`)}</Badge>;
}

/** Áttekintés (és a Kiadások oldal teteje). */
export function ExpensesDashboardWidget() {
  const { expenses } = useExpenses();
  if (expenses.expenses.length === 0) return null;
  const s = expenseStats(expenses, new Date());
  return (
    <KpiGrid count={4}>
      <KpiCard
        label={xt("widget.monthly")}
        value={formatMoney(s.monthly)}
        icon={WalletCardsIcon}
        hint={
          s.upcomingMonthly > 0
            ? `+ ${formatMoney(s.upcomingMonthly)} ${xt("widget.upcoming")}`
            : undefined
        }
        href="/expenses"
      />
      <KpiCard
        label={xt("widget.outstanding")}
        value={formatMoney(s.outstanding)}
        icon={s.outstanding > 0 ? CircleAlertIcon : CircleCheckIcon}
        tone={s.outstanding > 0 ? "danger" : "success"}
        valueTone={s.outstanding > 0 ? "danger" : "muted"}
        hint={s.unpaid.length > 0 ? `${s.unpaid.length} ${xt("widget.items")}` : undefined}
        href="/expenses?filter=unpaid"
      />
      <KpiCard
        label={xt("widget.paid")}
        value={formatMoney(s.paidAmount)}
        icon={CircleCheckIcon}
        tone="muted"
        hint={s.expected > 0 ? `${xt("widget.ofDue")} ${formatMoney(s.expected)}` : undefined}
        href="/expenses"
      />
      <KpiCard
        label={xt("widget.active")}
        value={String(s.active)}
        icon={ReceiptIcon}
        hint={s.upcoming.length > 0 ? `+ ${s.upcoming.length} ${xt("widget.upcoming")}` : undefined}
        href="/expenses"
      />
    </KpiGrid>
  );
}

/** „Kiadások” szekció a kapcsolat és a cég ablakában. */
export function ClientExpenses({ contactId, companyId }: { contactId?: Id; companyId?: Id }) {
  const { expenses } = useExpenses();
  const [target, setTarget] = useState<ExpenseTarget | null>(null);
  const items = expensesOf(expenses, { contactId, companyId });
  return (
    <section className="flex flex-col gap-2 border-t pt-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold">
          {xt("panelTitle")}{" "}
          <span className="text-muted-foreground font-normal">({items.length})</span>
        </h3>
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            setTarget({
              mode: "new",
              defaults: { contactId: contactId ?? null, companyId: companyId ?? null },
            })
          }
        >
          <PlusIcon /> {xt("new")}
        </Button>
      </div>
      {items.length > 0 && (
        <ul className="flex flex-col divide-y text-sm">
          {items.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5">
              <button
                type="button"
                onClick={() => setTarget({ mode: "edit", id: e.id })}
                className="min-w-0 flex-1 truncate text-left hover:text-(--crm-accent) hover:underline"
              >
                {e.name}
              </button>
              <span className="tabular-nums">{amountLabel(e)}</span>
              <ThisPeriodCheckbox item={e} />
              <StatusBadge item={e} />
            </li>
          ))}
        </ul>
      )}
      <ExpenseSheet target={target} onClose={() => setTarget(null)} />
    </section>
  );
}

export const ContactExpenses = ({ contactId }: { contactId: Id }) => (
  <ClientExpenses contactId={contactId} />
);
export const CompanyExpenses = ({ companyId }: { companyId: Id }) => (
  <ClientExpenses companyId={companyId} />
);
