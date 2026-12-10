import {
  BanknoteIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  FileSignatureIcon,
  PlusIcon,
  WalletIcon,
} from "lucide-react";
import { useState } from "react";
import { PeriodCheckbox } from "@/components/crm/billing/PeriodCheckbox";
import { BillableStatusBadge } from "@/components/crm/billing/StatusBadge";
import { Button } from "@/components/ui/button";
import { KpiCard, KpiGrid } from "@/components/crm/Page";
import { formatMoney } from "@/src/crm/i18n";
import type { Id } from "@/src/crm/types";
import { st } from "../i18n";
import { setPaid, stats, subscriptionsOf } from "../logic";
import { feeLabel } from "../format";
import type { Subscription } from "../types";
import { useSubscriptions } from "../useSubscriptions";
import { navigate } from "vike/client/router";
import { recordHref } from "@/components/crm/useUrlTarget";
import { SubscriptionDialog, type SubscriptionTarget } from "./SubscriptionSheet";

/** Az aktuális időszak (e havi / idei / egyszeri) „fizetve” pipája. */
export function ThisPeriodCheckbox({ item }: { item: Subscription }) {
  const { update } = useSubscriptions();
  return (
    <PeriodCheckbox
      item={item}
      paidText={st("paid")}
      unpaidText={st("unpaid")}
      onChange={(period, paid) => update((d) => setPaid(d, item.id, period, paid))}
    />
  );
}

export function StatusBadge({ item }: { item: Subscription }) {
  return <BillableStatusBadge item={item} />;
}

/** Áttekintés (és a Szerződések oldal teteje): bevétel, utalásra váró és befolyt összeg. */
export function SubscriptionsDashboardWidget() {
  const { subs } = useSubscriptions();
  const s = stats(subs, new Date());
  if (subs.subscriptions.length === 0) return null;
  const soon = s.upcoming.length;
  return (
    <KpiGrid count={4}>
      <KpiCard
        label={st("widget.revenue")}
        value={formatMoney(s.monthlyRevenue)}
        icon={WalletIcon}
        tone="success"
        valueTone={s.monthlyRevenue > 0 ? "success" : "muted"}
        hint={
          s.upcomingMonthly > 0
            ? `+ ${formatMoney(s.upcomingMonthly)} ${st("widget.upcoming")}`
            : undefined
        }
        href="/subscriptions"
      />
      <KpiCard
        label={st("widget.outstanding")}
        value={formatMoney(s.outstanding)}
        icon={s.outstanding > 0 ? CircleAlertIcon : CircleCheckIcon}
        tone={s.outstanding > 0 ? "danger" : "success"}
        valueTone={s.outstanding > 0 ? "danger" : "muted"}
        hint={s.unpaid.length > 0 ? `${s.unpaid.length} ${st("widget.items")}` : undefined}
        href="/subscriptions?filter=unpaid"
      />
      <KpiCard
        label={st("widget.received")}
        value={formatMoney(s.received)}
        icon={BanknoteIcon}
        tone="success"
        valueTone={s.received > 0 ? "success" : "muted"}
        hint={s.expected > 0 ? `${st("widget.ofDue")} ${formatMoney(s.expected)}` : undefined}
        href="/subscriptions"
      />
      <KpiCard
        label={st("widget.active")}
        value={String(s.active)}
        icon={FileSignatureIcon}
        hint={soon > 0 ? `+ ${soon} ${st("widget.upcoming")}` : undefined}
        href="/subscriptions"
      />
    </KpiGrid>
  );
}

/** „Szolgáltatások” szekció a kapcsolat és a cég ablakában. */
export function ClientSubscriptions({ contactId, companyId }: { contactId?: Id; companyId?: Id }) {
  const { subs } = useSubscriptions();
  const [target, setTarget] = useState<SubscriptionTarget | null>(null);
  const items = subscriptionsOf(subs, { contactId, companyId });
  return (
    <section className="flex flex-col gap-2 border-t pt-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold">
          {st("panelTitle")}{" "}
          <span className="text-muted-foreground font-normal">({items.length})</span>
        </h3>
        <span className="flex flex-wrap gap-1.5">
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
            <PlusIcon /> {st("new")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              setTarget({
                mode: "new",
                defaults: {
                  contactId: contactId ?? null,
                  companyId: companyId ?? null,
                  billing: "once",
                },
              })
            }
          >
            <PlusIcon /> {st("newOneOff")}
          </Button>
        </span>
      </div>
      {items.length > 0 && (
        <ul className="flex flex-col divide-y text-sm">
          {items.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5">
              <button
                type="button"
                onClick={() => void navigate(recordHref("/subscriptions", s.id))}
                className="min-w-0 flex-1 truncate text-left hover:text-(--crm-accent) hover:underline"
              >
                {s.name}
              </button>
              <span className="tabular-nums">{feeLabel(s)}</span>
              <ThisPeriodCheckbox item={s} />
              <StatusBadge item={s} />
            </li>
          ))}
        </ul>
      )}
      <SubscriptionDialog target={target} onClose={() => setTarget(null)} />
    </section>
  );
}

export const ContactSubscriptions = ({ contactId }: { contactId: Id }) => (
  <ClientSubscriptions contactId={contactId} />
);
export const CompanySubscriptions = ({ companyId }: { companyId: Id }) => (
  <ClientSubscriptions companyId={companyId} />
);
