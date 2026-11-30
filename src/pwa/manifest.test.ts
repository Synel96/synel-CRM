import { describe, expect, it } from "vitest";
import { defineCrmConfig } from "../crm/config";
import { buildManifest, buildServiceWorker, themeColor } from "./manifest";

const config = (extra: Record<string, unknown> = {}) =>
  defineCrmConfig({
    industry: "agency",
    brand: { name: "Synelweb CRM", accentColor: "#2B5FD9" },
    ...extra,
  });

describe("PWA", () => {
  it("manifest a configból: név, színek, ikonok, gyorsindítók", () => {
    const m = buildManifest(config());
    expect(m).toMatchObject({
      name: "Synelweb CRM",
      short_name: "Synelweb CRM",
      start_url: "/",
      display: "standalone",
      lang: "hu",
      theme_color: "#2B5FD9",
      background_color: "#ffffff",
    });
    expect(m.icons.map((i) => i.purpose)).toEqual(["any", "any", "maskable"]);
    expect(m.shortcuts.map((s) => s.url)).toEqual(["/contacts", "/deals", "/tasks"]);
    // a menünév-felülírás a gyorsindítóban is látszik (agency: „Ajánlatok”)
    expect(m.shortcuts[1].name).toBe("Ajánlatok");
  });

  it("saját név és szín; nem hex kiemelőszínnél fehér címsor", () => {
    const m = buildManifest(config({ pwa: { shortName: "Synel", themeColor: "#0b0f19" } }));
    expect([m.short_name, m.theme_color]).toEqual(["Synel", "#0b0f19"]);
    expect(themeColor(config({ brand: { name: "X", accentColor: "oklch(0.5 0.2 260)" } }))).toBe(
      "#ffffff"
    );
  });

  it("service worker: verziózott tár, az API-t nem tárolja", () => {
    const sw = buildServiceWorker("abc123", ["/", "/icons/icon-192.png"]);
    expect(sw).toContain('const CACHE = "crm-abc123"');
    expect(sw).toContain('["/","/icons/icon-192.png"]');
    expect(sw).toContain('url.pathname.startsWith("/crm-api")');
    expect(sw).toContain("url.origin !== self.location.origin");
    expect(() => new Function(sw)).not.toThrow();
  });
});
