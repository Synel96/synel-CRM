import { describe, expect, it } from "vitest";
import { edgeSpeed, partlyHidden, revealOffset } from "./boardDrag";

const board = { left: 0, right: 390 };

describe("ajánlat-tábla húzás érintőképernyőn", () => {
  it("a szélek közelében görget, egyre gyorsabban; középen nem", () => {
    expect(edgeSpeed(200, board)).toBe(0);
    expect(edgeSpeed(45, board)).toBe(0);
    expect(edgeSpeed(20, board)).toBeLessThan(0);
    expect(edgeSpeed(0, board)).toBe(-14);
    expect(edgeSpeed(370, board)).toBeGreaterThan(0);
    expect(edgeSpeed(390, board)).toBe(14);
    expect(edgeSpeed(385, board)).toBeGreaterThan(edgeSpeed(360, board));
  });

  it("felismeri a csak részben látszó oszlopot", () => {
    expect(partlyHidden({ left: 16, right: 304 }, board)).toBe(false);
    expect(partlyHidden({ left: 316, right: 604 }, board)).toBe(true);
    expect(partlyHidden({ left: -200, right: 88 }, board)).toBe(true);
  });

  it("a legkisebb görgetéssel teszi teljesen láthatóvá (az ujj az oszlopon marad)", () => {
    // Jobbról belógó oszlop: a jobb széle a margóig jön be.
    expect(revealOffset({ left: 316, right: 604 }, board)).toBe(604 - 374);
    // Balról belógó: a bal széle a margóig.
    expect(revealOffset({ left: -200, right: 88 }, board)).toBe(-216);
    expect(revealOffset({ left: 50, right: 338 }, board)).toBe(0);
  });
});
