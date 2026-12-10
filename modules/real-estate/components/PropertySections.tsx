import { PlusIcon, TrendingDownIcon, TrendingUpIcon, XIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import crmConfig from "@/crm.config";
import { Badge } from "@/components/ui/badge";
import { ContactActions } from "@/components/crm/ContactActions";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/input";
import { formatDate, formatMoney, t } from "@/src/crm/i18n";
import { contactName } from "@/src/crm/operations";
import type { Id } from "@/src/crm/types";
import { formatPct } from "../format";
import { rt } from "../i18n";
import {
  closingPrice,
  commissionOf,
  daysOnMarket,
  linkContact,
  priceSteps,
  realizedCommission,
  unlinkContact,
} from "../logic";
import type { Property } from "../types";
import { useRealEstate } from "../useRealEstate";
import { ViewingList } from "./ViewingList";
import { ViewingSheet, type ViewingTarget } from "./ViewingSheet";

export function Section({
  title,
  count,
  action,
  children,
}: {
  title: string;
  count?: number;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2 border-t pt-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">
          {title}{" "}
          {count !== undefined && (
            <span className="text-muted-foreground font-normal">({count})</span>
          )}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="bg-muted/40 rounded-lg border p-2.5">
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className="text-sm font-semibold tabular-nums">{value}</p>
      {hint && <p className="text-muted-foreground text-[11px]">{hint}</p>}
    </div>
  );
}

/** Jutalék és piacon töltött idő. */
export function CommissionSummary({ property: p }: { property: Property }) {
  const { data } = useRealEstate();
  const realized = realizedCommission(p, data, crmConfig.pipeline);
  const expected = commissionOf(p);
  const days = daysOnMarket(p);
  const base =
    p.commissionFixed !== null
      ? rt("f.commissionFixed")
      : p.commissionPct !== null
        ? `${p.commissionPct}% · ${rt("commission.base")}: ${formatMoney(
            realized !== null ? closingPrice(p, data, crmConfig.pipeline) : p.price
          )}`
        : undefined;
  return (
    <Section title={rt("commission.title")}>
      <div className="grid grid-cols-2 gap-2">
        {realized !== null ? (
          <Stat label={rt("commission.realized")} value={formatMoney(realized)} hint={base} />
        ) : (
          <Stat
            label={rt("commission.expected")}
            value={expected !== null ? formatMoney(expected) : "—"}
            hint={expected !== null ? base : rt("commission.none")}
          />
        )}
        <Stat
          label={rt("price.daysOnMarket")}
          value={days !== null ? `${days} ${rt("price.daysTotal")}` : "—"}
          hint={p.listedAt ? formatDate(p.listedAt) : undefined}
        />
      </div>
    </Section>
  );
}

/** Ár-előzmények: minden árváltozás a változás mértékével. */
export function PriceHistory({ property }: { property: Property }) {
  const steps = priceSteps(property);
  if (steps.length < 2) return null;
  return (
    <Section title={rt("price.history")} count={steps.length - 1}>
      <ul className="divide-y text-sm">
        {steps.map((s) => (
          <li key={s.at} className="flex items-center justify-between gap-3 py-1.5">
            <span className="text-muted-foreground">{formatDate(s.at)}</span>
            <span className="flex items-center gap-2">
              <span className="tabular-nums">{formatMoney(s.price)}</span>
              {s.initial ? (
                <Badge variant="outline">{rt("price.initial")}</Badge>
              ) : (
                <Badge variant={s.diff < 0 ? "success" : "default"} className="gap-1">
                  {s.diff < 0 ? (
                    <TrendingDownIcon className="size-3" />
                  ) : (
                    <TrendingUpIcon className="size-3" />
                  )}
                  {formatPct(s.pct)}
                </Badge>
              )}
            </span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** Kézzel vagy megtekintésből hozzákapcsolt érdeklődő ügyfelek. */
export function InterestedContacts({ property }: { property: Property }) {
  const { data, update } = useRealEstate();
  const [adding, setAdding] = useState(false);
  const name = (id: Id) => {
    const c = data.contacts.find((x) => x.id === id);
    return c ? contactName(c, crmConfig.locale) : t("common.none");
  };
  const contactOf = (id: Id) => data.contacts.find((x) => x.id === id);
  const candidates = data.contacts
    .filter(
      (c) => c.id !== property.ownerContactId && !property.interestedContactIds.includes(c.id)
    )
    .map((c) => ({ id: c.id, label: contactName(c, crmConfig.locale) }))
    .sort((a, b) => a.label.localeCompare(b.label, crmConfig.locale));

  return (
    <Section
      title={rt("panel.interestedContacts")}
      count={property.interestedContactIds.length}
      action={
        <Button variant="outline" size="sm" onClick={() => setAdding((v) => !v)}>
          <PlusIcon /> {rt("panel.addInterested")}
        </Button>
      }
    >
      {adding && (
        <NativeSelect
          autoFocus
          defaultValue=""
          aria-label={rt("panel.addInterested")}
          onChange={(e) => {
            const id = e.target.value;
            if (!id) return;
            update((d) => linkContact(d, property.id, id, "interested"));
            setAdding(false);
          }}
        >
          <option value="">{rt("panel.chooseContact")}</option>
          {candidates.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </NativeSelect>
      )}
      {property.interestedContactIds.length > 0 && (
        <ul className="divide-y text-sm">
          {property.interestedContactIds.map((id) => (
            <li key={id} className="flex items-center justify-between gap-3 py-1">
              <a
                href={`/contacts?id=${encodeURIComponent(id)}`}
                className="truncate hover:underline"
              >
                {name(id)}
              </a>
              <span className="flex shrink-0 items-center">
                <ContactActions phone={contactOf(id)?.phone} email={contactOf(id)?.email} compact />
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7"
                  title={rt("panel.unlink")}
                  aria-label={`${rt("panel.unlink")}: ${name(id)}`}
                  onClick={() => update((d) => unlinkContact(d, property.id, id, "interested"))}
                >
                  <XIcon className="size-4" />
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

/** Az ingatlan megtekintései, új felvételével. */
export function PropertyViewings({ property }: { property: Property }) {
  const { re } = useRealEstate();
  const [target, setTarget] = useState<ViewingTarget | null>(null);
  const list = re.viewings
    .filter((v) => v.propertyId === property.id)
    .sort((a, b) => b.at.localeCompare(a.at));
  return (
    <Section
      title={rt("nav.viewings")}
      count={list.length}
      action={
        <Button
          variant="outline"
          size="sm"
          onClick={() => setTarget({ mode: "new", propertyId: property.id })}
        >
          <PlusIcon /> {rt("viewings.new")}
        </Button>
      }
    >
      {list.length > 0 && (
        <ViewingList
          viewings={list}
          show="contact"
          onOpen={(v) => setTarget({ mode: "edit", id: v.id })}
        />
      )}
      <ViewingSheet target={target} onClose={() => setTarget(null)} />
    </Section>
  );
}

/** Az ingatlanhoz kötött ügyletek (üzletek) a fázisukkal. */
export function PropertyDeals({ property }: { property: Property }) {
  const { data } = useRealEstate();
  const deals = data.deals.filter((d) => property.dealIds.includes(d.id));
  if (!crmConfig.modules.deals) return null;
  return (
    <Section title={rt("deal.related")} count={deals.length}>
      {deals.length === 0 ? (
        <p className="text-muted-foreground text-sm">{rt("deal.noDeals")}</p>
      ) : (
        <ul className="divide-y text-sm">
          {deals.map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-3 py-1.5">
              <a
                href={`/deals?id=${encodeURIComponent(d.id)}`}
                className="truncate hover:underline"
              >
                {d.title}
              </a>
              <span className="flex shrink-0 items-center gap-2">
                <span className="tabular-nums">{formatMoney(d.value)}</span>
                <Badge variant="outline">
                  {crmConfig.pipeline.find((s) => s.id === d.stageId)?.label ?? d.stageId}
                </Badge>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
