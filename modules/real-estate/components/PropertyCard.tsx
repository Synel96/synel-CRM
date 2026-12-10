import {
  BedDoubleIcon,
  ClockIcon,
  HouseIcon,
  MapPinIcon,
  RulerIcon,
  TrendingDownIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { altOf, imageUrl } from "@/src/crm/media";
import { rt } from "../i18n";
import { formatPct, formatPrice } from "../format";
import { daysOnMarket, shortAddress, totalPriceChange } from "../logic";
import type { Property, PropertyStatus } from "../types";

const STATUS_VARIANT: Record<PropertyStatus, "accent" | "success" | "outline" | "default"> = {
  draft: "outline",
  active: "accent",
  reserved: "default",
  sold: "success",
  rented: "success",
  withdrawn: "outline",
};

export function StatusBadge({ status }: { status: PropertyStatus }) {
  return <Badge variant={STATUS_VARIANT[status]}>{rt(`status.${status}`)}</Badge>;
}

type Props = { property: Property; matchCount: number; onOpen: () => void };

export function PropertyCard({ property: p, matchCount, onOpen }: Props) {
  const cover = p.photos[0];
  const days = daysOnMarket(p);
  const change = totalPriceChange(p);
  const rooms = (p.roomCount ?? 0) + (p.halfRoomCount ? ` + ${p.halfRoomCount}` : "");
  return (
    <li className="bg-card flex flex-col overflow-hidden rounded-xl border shadow-xs">
      <button
        type="button"
        onClick={onOpen}
        className="group flex flex-1 flex-col text-left"
        aria-label={p.title}
      >
        <div className="bg-muted relative aspect-[16/10] overflow-hidden">
          {cover ? (
            <img
              src={imageUrl(cover.url, { width: 640, height: 400 })}
              alt={altOf(cover, p.title)}
              loading="lazy"
              className="size-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
          ) : (
            <div className="text-muted-foreground flex size-full flex-col items-center justify-center gap-1 text-xs">
              <HouseIcon className="size-8 opacity-40" />
              {rt("list.noPhoto")}
            </div>
          )}
          <span className="absolute top-2 left-2 flex gap-1">
            <StatusBadge status={p.status} />
            <Badge className="bg-background/90">{rt(`listing.${p.listingType}`)}</Badge>
          </span>
          {matchCount > 0 && (
            <Badge variant="success" className="absolute top-2 right-2 bg-emerald-600 text-white">
              {matchCount} {rt("match.count")}
            </Badge>
          )}
        </div>
        <div className="flex flex-1 flex-col gap-1.5 p-3">
          <p className="flex flex-wrap items-center gap-2">
            <span className="text-base font-semibold tabular-nums">{formatPrice(p)}</span>
            {change !== null && change < 0 && (
              <Badge variant="success" className="gap-1" title={rt("price.reduced")}>
                <TrendingDownIcon className="size-3" /> {formatPct(change)}
              </Badge>
            )}
          </p>
          <p className="line-clamp-2 text-sm font-medium group-hover:text-(--crm-accent)">
            {p.title}
          </p>
          <p className="text-muted-foreground flex items-center gap-1 text-xs">
            <MapPinIcon className="size-3.5 shrink-0" />
            <span className="truncate">{shortAddress(p, false) || "—"}</span>
          </p>
          <div className="text-muted-foreground mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs">
            <span>{rt(`type.${p.propertyType}`)}</span>
            {p.areaSize !== null && (
              <span className="flex items-center gap-1">
                <RulerIcon className="size-3.5" /> {p.areaSize} m²
              </span>
            )}
            {p.roomCount !== null && (
              <span className="flex items-center gap-1">
                <BedDoubleIcon className="size-3.5" /> {rooms} {rt("list.rooms")}
              </span>
            )}
            {days !== null && (
              <span className="flex items-center gap-1" title={rt("price.daysOnMarket")}>
                <ClockIcon className="size-3.5" /> {days} {rt("price.days")}
              </span>
            )}
            <span className="ml-auto font-mono text-[10px]">{p.ownId}</span>
          </div>
        </div>
      </button>
    </li>
  );
}
