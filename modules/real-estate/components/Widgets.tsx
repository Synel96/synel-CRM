import {
  BanknoteIcon,
  CalendarClockIcon,
  HandCoinsIcon,
  HandshakeIcon,
  HouseIcon,
  LinkIcon,
  PlusIcon,
  SearchCheckIcon,
  XIcon,
} from "lucide-react";
import { useState } from "react";
import { navigate } from "vike/client/router";
import { recordHref } from "@/components/crm/useUrlTarget";
import crmConfig from "@/crm.config";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/input";
import { KpiCard, KpiGrid, type KpiTone } from "@/components/crm/Page";
import { formatMoney } from "@/src/crm/i18n";
import type { Id } from "@/src/crm/types";
import { rt } from "../i18n";
import {
  linkContact,
  matchingProperties,
  propertiesOfContact,
  stats,
  unlinkContact,
  type ContactRole,
} from "../logic";
import type { Property } from "../types";
import { useRealEstate } from "../useRealEstate";
import { formatPrice } from "../format";
import { StatusBadge } from "./PropertyCard";
import { PropertyDialog, type PropertyTarget } from "./PropertySheet";
import { Section } from "./PropertySections";
import { SearchDialog, type SearchTarget } from "./SearchSheet";
import { ViewingList } from "./ViewingList";
import { ViewingDialog, type ViewingTarget } from "./ViewingSheet";

/** Áttekintés oldali KPI-sor. */
export function RealEstateDashboardWidget() {
  const { data, re } = useRealEstate();
  const s = stats(re, data, crmConfig.pipeline);
  const kpis: {
    label: string;
    value: string;
    href: string;
    icon: typeof HouseIcon;
    hint?: string;
    tone?: KpiTone;
    valueTone?: KpiTone;
  }[] = [
    { label: rt("widget.active"), value: String(s.active), href: "/properties", icon: HouseIcon },
    {
      label: rt("widget.portfolio"),
      value: formatMoney(s.portfolioSaleValue),
      href: "/properties",
      icon: BanknoteIcon,
      tone: "success",
      valueTone: s.portfolioSaleValue > 0 ? "success" : "muted",
    },
    {
      label: rt("commission.expected"),
      value: formatMoney(s.expectedCommission),
      href: "/properties",
      icon: HandCoinsIcon,
      tone: "success",
      valueTone: s.expectedCommission > 0 ? "success" : "muted",
      hint: `${rt("commission.thisMonth")}: ${formatMoney(s.commissionThisMonth)}`,
    },
    {
      label: rt("widget.viewings"),
      value: String(s.upcomingViewings),
      href: "/viewings",
      icon: CalendarClockIcon,
      hint: s.pendingFeedback ? `${s.pendingFeedback} ${rt("widget.pendingFeedback")}` : undefined,
      tone: s.pendingFeedback ? "danger" : undefined,
    },
    {
      label: rt("widget.searches"),
      value: String(s.activeSearches),
      href: "/searches",
      icon: SearchCheckIcon,
    },
    {
      label: rt("widget.matches"),
      value: String(s.matchPairs),
      href: "/searches",
      icon: HandshakeIcon,
    },
  ];
  return (
    <KpiGrid count={kpis.length}>
      {kpis.map((k) => (
        <KpiCard key={k.label} {...k} />
      ))}
    </KpiGrid>
  );
}

function PropertyRow({
  property: p,
  onOpen,
  onUnlink,
}: {
  property: Property;
  onOpen: () => void;
  onUnlink: () => void;
}) {
  return (
    <li className="flex items-center justify-between gap-3 py-1.5">
      <button type="button" onClick={onOpen} className="min-w-0 truncate text-left hover:underline">
        {p.title}
      </button>
      <span className="flex shrink-0 items-center gap-2">
        <span className="tabular-nums">{formatPrice(p)}</span>
        <StatusBadge status={p.status} />
        <Button
          variant="ghost"
          size="icon"
          className="size-7"
          title={rt("panel.unlink")}
          aria-label={`${rt("panel.unlink")}: ${p.title}`}
          onClick={onUnlink}
        >
          <XIcon className="size-4" />
        </Button>
      </span>
    </li>
  );
}

/** Meglévő ingatlan hozzákapcsolása az ügyfélhez, szereppel. */
function LinkPropertyForm({ contactId, onDone }: { contactId: Id; onDone: () => void }) {
  const { re, update } = useRealEstate();
  const [propertyId, setPropertyId] = useState("");
  const [role, setRole] = useState<ContactRole>("interested");
  const options = [...re.properties].sort((a, b) =>
    a.title.localeCompare(b.title, crmConfig.locale)
  );
  return (
    <form
      className="bg-muted/40 flex flex-col gap-2 rounded-lg border p-2.5 sm:flex-row sm:items-center"
      onSubmit={(e) => {
        e.preventDefault();
        if (!propertyId) return;
        update((d) => linkContact(d, propertyId, contactId, role));
        onDone();
      }}
    >
      <NativeSelect
        autoFocus
        value={propertyId}
        onChange={(e) => setPropertyId(e.target.value)}
        aria-label={rt("panel.linkProperty")}
        className="sm:flex-1"
      >
        <option value="">{rt("deal.choose")}</option>
        {options.map((p) => (
          <option key={p.id} value={p.id}>
            {p.title} ({p.ownId})
          </option>
        ))}
      </NativeSelect>
      <NativeSelect
        value={role}
        onChange={(e) => setRole(e.target.value as ContactRole)}
        aria-label={rt("panel.linkRole")}
        className="sm:w-auto"
      >
        <option value="interested">{rt("panel.roleInterested")}</option>
        <option value="owner">{rt("panel.roleOwner")}</option>
      </NativeSelect>
      <Button type="submit" size="sm" disabled={!propertyId}>
        {rt("panel.linkAction")}
      </Button>
    </form>
  );
}

/** Panel a kapcsolat szerkesztőjében: ingatlanai, érdeklődései, keresései, megtekintései. */
export function RealEstateContactPanel({ contactId }: { contactId: Id }) {
  const { re, update } = useRealEstate();
  const [propertyTarget, setPropertyTarget] = useState<PropertyTarget | null>(null);
  const [searchTarget, setSearchTarget] = useState<SearchTarget | null>(null);
  const [viewingTarget, setViewingTarget] = useState<ViewingTarget | null>(null);
  const [linking, setLinking] = useState(false);
  const { owned, interested } = propertiesOfContact(re, contactId);
  const searches = re.searches.filter((s) => s.contactId === contactId);
  const viewings = re.viewings
    .filter((v) => v.contactId === contactId)
    .sort((a, b) => b.at.localeCompare(a.at));
  const unlink = (p: Property, role: ContactRole) =>
    update((d) => unlinkContact(d, p.id, contactId, role));

  return (
    <>
      <Section
        title={rt("panel.owned")}
        count={owned.length}
        action={
          <span className="flex gap-1.5">
            <Button variant="outline" size="sm" onClick={() => setLinking((v) => !v)}>
              <LinkIcon /> {rt("panel.link")}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPropertyTarget({ mode: "new", ownerContactId: contactId })}
            >
              <PlusIcon /> {rt("panel.newProperty")}
            </Button>
          </span>
        }
      >
        {linking && <LinkPropertyForm contactId={contactId} onDone={() => setLinking(false)} />}
        {owned.length > 0 && (
          <ul className="divide-y text-sm">
            {owned.map((p) => (
              <PropertyRow
                key={p.id}
                property={p}
                onOpen={() => void navigate(recordHref("/properties", p.id))}
                onUnlink={() => unlink(p, "owner")}
              />
            ))}
          </ul>
        )}
      </Section>

      {interested.length > 0 && (
        <Section title={rt("panel.interested")} count={interested.length}>
          <ul className="divide-y text-sm">
            {interested.map((p) => (
              <PropertyRow
                key={p.id}
                property={p}
                onOpen={() => void navigate(recordHref("/properties", p.id))}
                onUnlink={() => unlink(p, "interested")}
              />
            ))}
          </ul>
        </Section>
      )}

      <Section
        title={rt("panel.searches")}
        count={searches.length}
        action={
          <Button
            variant="outline"
            size="sm"
            onClick={() => setSearchTarget({ mode: "new", contactId })}
          >
            <PlusIcon /> {rt("panel.newSearch")}
          </Button>
        }
      >
        {searches.length > 0 && (
          <ul className="divide-y text-sm">
            {searches.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 py-1.5">
                <button
                  type="button"
                  onClick={() => void navigate(recordHref("/searches", s.id))}
                  className="min-w-0 truncate text-left hover:underline"
                >
                  {rt(`listing.${s.listingType}`)} · {s.cities.join(", ") || rt("list.anywhere")}
                </button>
                <span className="text-muted-foreground shrink-0 text-xs">
                  {matchingProperties(re, s).length} {rt("match.count")}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section
        title={rt("nav.viewings")}
        count={viewings.length}
        action={
          <Button
            variant="outline"
            size="sm"
            onClick={() => setViewingTarget({ mode: "new", contactId })}
          >
            <PlusIcon /> {rt("viewings.new")}
          </Button>
        }
      >
        {viewings.length > 0 && (
          <ViewingList
            viewings={viewings}
            show="property"
            onOpen={(v) => void navigate(recordHref("/viewings", v.id))}
          />
        )}
      </Section>

      <PropertyDialog target={propertyTarget} onClose={() => setPropertyTarget(null)} />
      <SearchDialog target={searchTarget} onClose={() => setSearchTarget(null)} />
      <ViewingDialog target={viewingTarget} onClose={() => setViewingTarget(null)} />
    </>
  );
}
