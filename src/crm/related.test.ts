import { describe, expect, it } from "vitest";
import { relatedHref } from "./related";

describe("relatedHref", () => {
  it("a mag rekordjai a saját oldalukra visznek, a rekord megnyitásával", () => {
    expect(relatedHref({ type: "contact", id: "c1" })).toBe("/contacts?id=c1");
    expect(relatedHref({ type: "company", id: "x y" })).toBe("/companies?id=x%20y");
    expect(relatedHref({ type: "deal", id: "d1" })).toBe("/deals?id=d1");
  });

  it("bővítmény rekordja a bővítmény oldalára visz; ismeretlen típusnál nincs link", () => {
    expect(relatedHref({ type: "service", id: "s1" })).toBe("/services?id=s1");
    expect(relatedHref({ type: "ismeretlen", id: "1" })).toBeUndefined();
    expect(relatedHref(null)).toBeUndefined();
  });
});
