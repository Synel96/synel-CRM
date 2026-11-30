import { Badge } from "@/components/ui/badge";
import { billableState, type Billable, type BillableState } from "@/src/crm/billing";
import { t } from "@/src/crm/i18n";

const VARIANT: Record<BillableState, "success" | "warning" | "danger" | "outline"> = {
  active: "success",
  upcoming: "warning",
  late: "danger",
  ended: "danger",
  paused: "outline",
};

/** Állapot: aktív (zöld), hamarosan (sárga), késésben / lezárt (piros), szünetel (szürke). */
export function BillableStatusBadge({ item }: { item: Billable }) {
  const state = billableState(item, new Date());
  return <Badge variant={VARIANT[state]}>{t(`billing.state.${state}`)}</Badge>;
}

/** A „fizetve” jelölés felirata: kifizetve zöld címke, különben semleges szöveg. */
export function PaidLabel({
  paid,
  paidText,
  unpaidText,
}: {
  paid: boolean;
  paidText: string;
  unpaidText: string;
}) {
  return paid ? (
    <Badge variant="success">{paidText}</Badge>
  ) : (
    <span className="text-muted-foreground">{unpaidText}</span>
  );
}
