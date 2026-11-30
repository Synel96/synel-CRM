import { describe, expect, it } from "vitest";
import { niceTicks } from "./Chart";

describe("niceTicks", () => {
  it("kerek lépések, a maximum fölé érve", () => {
    expect(niceTicks(320_000)).toEqual([0, 100_000, 200_000, 300_000, 400_000]);
    expect(niceTicks(0)).toEqual([0, 1]);
  });
  it("darabszámnál egész lépések", () => {
    expect(niceTicks(1, 4, true)).toEqual([0, 1]);
    expect(niceTicks(7, 4, true)).toEqual([0, 2, 4, 6, 8]);
  });
});
