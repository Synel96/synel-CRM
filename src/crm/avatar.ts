/* Monogramos avatar: kezdőbetűk és a névből számolt, állandó szín. */

/** Monogram: a név első két szavának kezdőbetűje ("Kiss Anna" → "KA"). */
export function initials(name: string): string {
  const words = name
    .replace(/@.*/, "")
    .split(/[\s._-]+/)
    .filter(Boolean);
  return (
    words
      .slice(0, 2)
      .map((w) => w[0]!.toLocaleUpperCase())
      .join("") || "?"
  );
}

/** Állandó háttérszín a névből (a monogramos avatarokhoz). */
export function avatarHue(name: string): number {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.codePointAt(0)!) % 360;
  return h;
}
