import { formatMoney, locale } from "@/src/crm/i18n";
import { rt } from "./i18n";
import type { Property } from "./types";

/** Ár megjelenítése; kiadónál „/hó” utótaggal. */
export function formatPrice(p: Pick<Property, "price" | "listingType">) {
  return formatMoney(p.price) + (p.listingType === "rent" ? rt("list.perMonth") : "");
}

/** Százalékos változás előjellel, egy tizedesre („−5,2%”). */
export function formatPct(pct: number) {
  const s = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(Math.abs(pct));
  return `${pct > 0 ? "+" : pct < 0 ? "−" : ""}${s}%`;
}

const shortMonth = new Intl.DateTimeFormat(locale, { year: "numeric", month: "short" });
/** Diagram-felirat egy hónap-kulcshoz („2026-11” → „2026. nov.”). */
export function monthLabel(key: string): string {
  const [y, m] = key.split("-").map(Number);
  return shortMonth.format(new Date(y, m - 1, 1));
}

const timeFmt = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" });
export const formatTime = (iso: string) => timeFmt.format(new Date(iso));
