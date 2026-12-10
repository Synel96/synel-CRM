/*
 * Közvetlen hívás / e-mail linkek egy kapcsolathoz vagy céghez. Csak akkor
 * adnak linket, ha a megadott adat használhatónak tűnik.
 */

/** `tel:` link: szóközök, kötőjelek, zárójelek nélkül; a + csak elöl maradhat. */
export function telHref(phone: string | null | undefined): string | null {
  const raw = (phone ?? "").trim();
  if (!raw) return null;
  const digits = raw.replace(/[^\d]/g, "");
  if (digits.length < 3) return null;
  return `tel:${raw.startsWith("+") ? "+" : ""}${digits}`;
}

/** `mailto:` link, ha az e-mail cím formailag rendben van. */
export function mailHref(email: string | null | undefined): string | null {
  const v = (email ?? "").trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? `mailto:${v}` : null;
}
