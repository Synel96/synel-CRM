/*
 * Vite-bővítmény a telepíthető alkalmazáshoz (PWA):
 * - /manifest.webmanifest – a crm.config alapján (név, szín, ikonok);
 * - /sw.js – a service worker, buildenként új verzióval (csak buildben).
 * A configot a Vite saját modulbetöltőjével olvassuk be, így az ügyfélrepó
 * configja (aliasok, ?raw importok) ugyanúgy működik, mint az alkalmazásban.
 */
import { createHash } from "node:crypto";
import { createServer, type Plugin, type ViteDevServer } from "vite";
import type { CrmConfig } from "../crm/config";
import { buildManifest, buildServiceWorker, ICONS } from "./manifest";

const CONFIG = "/crm.config.ts";

async function loadConfig(server: ViteDevServer): Promise<CrmConfig> {
  const mod = (await server.ssrLoadModule(CONFIG)) as { default: CrmConfig };
  return mod.default;
}

/** Buildkor egy rövid életű, fájlrendszer-figyelés nélküli Vite-szerverrel töltjük be. */
async function loadConfigForBuild(root: string, alias: unknown): Promise<CrmConfig> {
  const server = await createServer({
    root,
    configFile: false,
    logLevel: "silent",
    appType: "custom",
    resolve: { alias: alias as Record<string, string> },
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  try {
    return await loadConfig(server);
  } finally {
    await server.close();
  }
}

export function crmPwa(): Plugin {
  let root = process.cwd();
  let alias: unknown = {};
  return {
    name: "crm-pwa",
    configResolved(config) {
      root = config.root;
      alias = config.resolve.alias;
    },
    configureServer(server) {
      server.middlewares.use("/manifest.webmanifest", (_req, res, next) => {
        loadConfig(server)
          .then((config) => {
            res.setHeader("Content-Type", "application/manifest+json");
            res.end(JSON.stringify(buildManifest(config), null, 2));
          })
          .catch(next);
      });
    },
    async generateBundle(_options, bundle) {
      // Csak a kliens buildben (a szerveroldali / prerender buildben nem).
      if (this.environment && this.environment.name !== "client") return;
      const config = await loadConfigForBuild(root, alias);
      if (!config.pwa.enabled) return;
      this.emitFile({
        type: "asset",
        fileName: "manifest.webmanifest",
        source: JSON.stringify(buildManifest(config), null, 2),
      });
      const version = createHash("sha256")
        .update(Object.keys(bundle).sort().join("\n"))
        .digest("hex")
        .slice(0, 12);
      this.emitFile({
        type: "asset",
        fileName: "sw.js",
        source: buildServiceWorker(version, [
          "/",
          "/manifest.webmanifest",
          ICONS.icon192,
          ICONS.icon512,
        ]),
      });
    },
  };
}
