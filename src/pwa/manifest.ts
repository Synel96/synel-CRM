/*
 * A webalkalmazás-manifest és a service worker forrása (tiszta, unit-tesztelt).
 * A build (src/pwa/vite-plugin.ts) ezekből írja ki a /manifest.webmanifest
 * és a /sw.js fájlt; fejlesztés közben a manifest élőben készül.
 */
import type { CrmConfig } from "../crm/config";

export const ICONS = {
  icon192: "/icons/icon-192.png",
  icon512: "/icons/icon-512.png",
  maskable512: "/icons/maskable-512.png",
  apple: "/icons/apple-touch-icon.png",
};

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** A címsor színe: a config `pwa.themeColor`, különben a kiemelőszín (ha hex), különben fehér. */
export function themeColor(config: Pick<CrmConfig, "pwa" | "brand">): string {
  if (config.pwa.themeColor) return config.pwa.themeColor;
  return HEX.test(config.brand.accentColor) ? config.brand.accentColor : "#ffffff";
}

const SHORTCUTS = {
  hu: { contacts: "Kapcsolatok", deals: "Üzletek", tasks: "Feladatok" },
  en: { contacts: "Contacts", deals: "Deals", tasks: "Tasks" },
};

export function buildManifest(config: CrmConfig) {
  const name = config.pwa.name ?? config.brand.name;
  const labels = { ...SHORTCUTS[config.locale], ...config.labels };
  const shortcuts = [
    { id: "contacts", url: "/contacts", on: true },
    { id: "deals", url: "/deals", on: config.modules.deals },
    { id: "tasks", url: "/tasks", on: config.modules.tasks },
  ]
    .filter((s) => s.on)
    .map((s) => ({
      name: labels[s.id as keyof typeof SHORTCUTS.hu],
      url: s.url,
      icons: [{ src: ICONS.icon192, sizes: "192x192", type: "image/png" }],
    }));
  return {
    id: "/",
    name,
    short_name: config.pwa.shortName ?? config.brand.name,
    lang: config.locale,
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: config.pwa.backgroundColor,
    theme_color: themeColor(config),
    icons: [
      { src: ICONS.icon192, sizes: "192x192", type: "image/png", purpose: "any" },
      { src: ICONS.icon512, sizes: "512x512", type: "image/png", purpose: "any" },
      { src: ICONS.maskable512, sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts,
  };
}

/**
 * A service worker. Szándékosan egyszerű:
 * - csak a saját címről érkező GET kéréseket kezeli; az API-t (más címen
 *   vagy /crm-api alatt) soha nem tárolja – az adatok mindig frissek;
 * - a lapok: előbb a hálózat, offline a legutóbb látott változat (vagy a főoldal);
 * - a hash-elt fájlok (/assets, /chunks): előbb a tár (nem változnak);
 * - minden más (ikonok, betűk, manifest): a tárból, a háttérben frissítve.
 * Új buildnél új tárnév → a régi törlődik, az új SW azonnal átveszi az irányítást.
 */
export function buildServiceWorker(version: string, precache: string[]): string {
  return `/* CRM service worker – ${version} */
const CACHE = ${JSON.stringify(`crm-${version}`)};
const PRECACHE = ${JSON.stringify(precache)};

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("crm-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const put = (request, response) => {
  if (response.ok && response.type === "basic") {
    const copy = response.clone();
    caches.open(CACHE).then((cache) => cache.put(request, copy));
  }
  return response;
};

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/crm-api")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((res) => put(request, res))
        .catch(() => caches.match(request).then((hit) => hit || caches.match("/")))
    );
    return;
  }
  if (url.pathname.startsWith("/assets/") || url.pathname.startsWith("/chunks/")) {
    event.respondWith(
      caches.match(request).then((hit) => hit || fetch(request).then((res) => put(request, res)))
    );
    return;
  }
  event.respondWith(
    caches.match(request).then((hit) => {
      const fresh = fetch(request)
        .then((res) => put(request, res))
        .catch(() => hit || Response.error());
      return hit || fresh;
    })
  );
});
`;
}
