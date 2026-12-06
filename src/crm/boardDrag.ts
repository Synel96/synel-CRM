/*
 * Kártyahúzás az ajánlat-táblán érintőképernyőn (a böngésző saját
 * drag-and-dropja ott nem, vagy csak nehézkesen működik). Itt a tiszta
 * számítások vannak; a kezelés a pages/deals oldalon.
 */

type Span = { left: number; right: number };

/** A tábla széléhez közel tartott ujj alatt görgetni kell: px / képkocka (+ jobbra). */
export function edgeSpeed(x: number, board: Span, zone = 40, max = 14): number {
  if (x < board.left + zone) return -Math.ceil(((board.left + zone - x) / zone) * max);
  if (x > board.right - zone) return Math.ceil(((x - (board.right - zone)) / zone) * max);
  return 0;
}

/** Az oszlop csak részben látszik a táblán (ilyenkor odaugrunk). */
export function partlyHidden(column: Span, board: Span, tolerance = 2): boolean {
  return column.left < board.left - tolerance || column.right > board.right + tolerance;
}

/**
 * Mennyit kell görgetni, hogy az oszlop teljesen látsszon (a legkisebb
 * elmozdulással, így az ujj az oszlopon marad). `padding`: belső margó.
 */
export function revealOffset(column: Span, board: Span, padding = 16): number {
  if (column.left < board.left + padding) return column.left - (board.left + padding);
  if (column.right > board.right - padding) return column.right - (board.right - padding);
  return 0;
}
