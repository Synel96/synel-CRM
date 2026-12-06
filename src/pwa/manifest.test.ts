import { describe, expect, it, vi } from "vitest";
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

  it("service worker: push értesítés megjelenítése, rákoppintva a CRM-ben nyílik", async () => {
    const sw = buildServiceWorker("abc123", ["/"]);
    const handlers: Record<string, (event: unknown) => void> = {};
    const showNotification = vi.fn(async () => undefined);
    const navigate = vi.fn(async () => undefined);
    const focused = { navigate };
    const openWindow = vi.fn(async () => null);
    let windows: { url: string; focus: () => Promise<typeof focused> }[] = [];
    const self = {
      location: { origin: "https://app.example.hu" },
      registration: { showNotification },
      clients: { matchAll: async () => windows, openWindow, claim: async () => undefined },
      addEventListener: (type: string, fn: (event: unknown) => void) => (handlers[type] = fn),
    };
    new Function("self", "caches", sw)(self, {});

    const waits: Promise<unknown>[] = [];
    const waitUntil = (p: Promise<unknown>) => waits.push(p);
    const payload = {
      title: "Új ajánlatkérés",
      body: "Kiss Anna",
      url: "/deals?id=d1",
      tag: "quote-1",
    };
    handlers.push({ data: { json: () => payload, text: () => "" }, waitUntil });
    await Promise.all(waits);
    expect(showNotification).toHaveBeenCalledWith("Új ajánlatkérés", {
      body: "Kiss Anna",
      tag: "quote-1",
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      data: { url: "/deals?id=d1" },
    });

    const click = (url: string) => {
      const close = vi.fn();
      handlers.notificationclick({ notification: { close, data: { url } }, waitUntil });
      expect(close).toHaveBeenCalled();
    };
    // Nincs nyitott ablak: új nyílik.
    click("/deals?id=d1");
    await Promise.all(waits);
    expect(openWindow).toHaveBeenCalledWith("https://app.example.hu/deals?id=d1");
    // Nyitott CRM-ablak: azt hozza előre és oda navigál.
    windows = [{ url: "https://app.example.hu/", focus: async () => focused }];
    click("/deals?id=d2");
    await Promise.all(waits);
    expect(navigate).toHaveBeenCalledWith("https://app.example.hu/deals?id=d2");
    // Idegen címet nem nyit meg.
    openWindow.mockClear();
    click("https://evil.example/");
    await Promise.all(waits);
    expect(openWindow).not.toHaveBeenCalled();
  });
});
