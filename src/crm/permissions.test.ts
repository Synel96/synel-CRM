import { describe, expect, it } from "vitest";
import crmConfig from "@/crm.config";
import { BriefcaseIcon } from "lucide-react";
import type { CrmAddon } from "./addons";
import { buildNav } from "./nav";
import {
  can,
  collectionArea,
  FULL_ACCESS,
  pathArea,
  permissionsOf,
  type Permissions,
} from "./permissions";

const addon = (id: string, extra: Partial<CrmAddon> = {}): CrmAddon => ({
  id,
  name: id,
  nav: () => [{ id, href: `/${id}`, label: id, icon: BriefcaseIcon }],
  emptyData: () => ({}),
  ...extra,
});
const addons = [
  addon("properties"),
  addon("blog", { group: "content" }),
  addon("expenses", { area: "finance" }),
];

const employee: Permissions = {
  role: "employee",
  areas: { business: "edit", finance: "none", content: "none" },
  export: false,
  users: false,
};
const editor: Permissions = {
  role: "editor",
  areas: { business: "none", finance: "none", content: "full" },
  export: false,
  users: false,
};

describe("jogosultságok", () => {
  it("böngészős módban és régi backendnél minden szabad", () => {
    expect(permissionsOf(null)).toBe(FULL_ACCESS);
    expect(permissionsOf({ status: "anonymous" })).toBe(FULL_ACCESS);
    expect(permissionsOf({ status: "authenticated", user: { username: "a", name: "" } })).toBe(
      FULL_ACCESS
    );
    expect(
      permissionsOf({
        status: "authenticated",
        user: { username: "a", name: "", permissions: employee },
      })
    ).toBe(employee);
  });

  it("gyűjtemény → terület: mag, bővítmény csoportja, saját területe", () => {
    expect(collectionArea("contacts", addons)).toBe("business");
    expect(collectionArea("addon:properties:items", addons)).toBe("business");
    expect(collectionArea("addon:blog:items", addons)).toBe("content");
    expect(collectionArea("addon:expenses", addons)).toBe("finance");
    expect(collectionArea("addon:ismeretlen:items", addons)).toBe("business");
  });

  it("szintek: none / edit (törlés nélkül) / full", () => {
    expect(can(employee, "business", "read")).toBe(true);
    expect(can(employee, "business", "edit")).toBe(true);
    expect(can(employee, "business", "delete")).toBe(false);
    expect(can(employee, "finance", "read")).toBe(false);
    expect(can(editor, "content", "delete")).toBe(true);
    expect(can(FULL_ACCESS, "finance", "delete")).toBe(true);
  });

  it("oldal → terület", () => {
    expect(pathArea("/", addons)).toBeNull();
    expect(pathArea("/settings", addons)).toBeNull();
    expect(pathArea("/charts", addons)).toBe("finance");
    expect(pathArea("/deals", addons)).toBe("business");
    expect(pathArea("/blog", addons)).toBe("content");
    expect(pathArea("/expenses/2026", addons)).toBe("finance");
    expect(pathArea("/blogger", addons)).toBeNull();
  });

  it("a menü csak azt mutatja, amihez van joga", () => {
    const ids = (p: Permissions) =>
      buildNav(crmConfig, addons, p).flatMap((s) => s.items.map((i) => i.id));
    expect(ids(FULL_ACCESS)).toEqual(
      expect.arrayContaining(["contacts", "deals", "properties", "blog", "expenses", "settings"])
    );
    const forEmployee = ids(employee);
    expect(forEmployee).toEqual(expect.arrayContaining(["contacts", "deals", "properties"]));
    expect(forEmployee).not.toContain("blog");
    expect(forEmployee).not.toContain("expenses");
    expect(forEmployee).not.toContain("charts");
    expect(ids(editor)).toEqual(["dashboard", "blog", "settings"]);
  });
});
