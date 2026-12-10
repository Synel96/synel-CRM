import { describe, expect, it } from "vitest";
import crmConfig from "@/crm.config";
import services from "@/modules/services";
import { relatedHref } from "./related";

describe("relatedHref", () => {
  it("a mag rekordjai a saját oldalukra visznek, a rekord megnyitásával", () => {
    expect(relatedHref({ type: "contact", id: "c1" })).toBe("/contacts?id=c1");
    // Kikapcsolt mag-modulra nem mutat link (az ügyfél configjától függ).
    expect(relatedHref({ type: "company", id: "x y" })).toBe(
      crmConfig.modules.companies ? "/companies?id=x%20y" : undefined
    );
    expect(relatedHref({ type: "deal", id: "d1" })).toBe(
      crmConfig.modules.deals ? "/deals?id=d1" : undefined
    );
  });

  it("tartalmi bővítmény rekordja a bővítmény oldalára visz", () => {
    // A bővítmény saját linkje (a config-tól függetlenül, hogy ügyfélrepóban is fusson).
    expect(services.relatedHref?.({ type: "service", id: "s1" })).toBe("/services?id=s1");
    expect(services.relatedHref?.({ type: "post", id: "s1" })).toBeUndefined();
  });

  it("ismeretlen típusnál nincs link", () => {
    expect(relatedHref({ type: "ismeretlen", id: "1" })).toBeUndefined();
    expect(relatedHref(null)).toBeUndefined();
  });
});
