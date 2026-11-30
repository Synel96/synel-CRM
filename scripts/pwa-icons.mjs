#!/usr/bin/env node
/*
 * A telepíthető alkalmazás (PWA) ikonjai a logóból: public/icons/*.png
 *
 *   node scripts/pwa-icons.mjs [--src assets/logo.svg] [--background "#2B5FD9"] [--scale 0.72]
 *
 * - icon-192.png, icon-512.png: a logó átlátszó háttéren;
 * - maskable-512.png (Android, kör / lekerekített maszk) és apple-touch-icon.png
 *   (iOS): a logó a háttérszínen, a biztonsági zónán belül (--scale).
 * A rajzoláshoz Playwright (Chromium) kell: `npx playwright install chromium`, ha nincs.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => {
    if (a.startsWith("--")) acc.push([a.slice(2), all[i + 1]]);
    return acc;
  }, [])
);
const src = resolve(args.src ?? "assets/logo.svg");
const background = args.background ?? "#ffffff";
const scale = Number(args.scale ?? 0.72);
const out = resolve("public/icons");

let chromium;
try {
  ({ chromium } = createRequire(import.meta.url)("playwright"));
} catch {
  console.error(
    "A Playwright nincs telepítve: npm i -D playwright && npx playwright install chromium"
  );
  process.exit(1);
}

const svg = await readFile(src, "utf8");
const dataUrl = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
const page = (
  size,
  bg,
  s
) => `<!doctype html><html><body style="margin:0;width:${size}px;height:${size}px;
  display:flex;align-items:center;justify-content:center;background:${bg}">
  <img src="${dataUrl}" style="width:${Math.round(size * s)}px;height:${Math.round(size * s)}px"></body></html>`;

const icons = [
  ["icon-192.png", 192, "transparent", 1],
  ["icon-512.png", 512, "transparent", 1],
  ["maskable-512.png", 512, background, scale],
  ["apple-touch-icon.png", 180, background, Math.min(1, scale + 0.1)],
];

await mkdir(out, { recursive: true });
const browser = await chromium.launch();
try {
  for (const [name, size, bg, s] of icons) {
    const tab = await browser.newPage({ viewport: { width: size, height: size } });
    await tab.setContent(page(size, bg, s), { waitUntil: "load" });
    const png = await tab.screenshot({ omitBackground: bg === "transparent" });
    await writeFile(resolve(out, name), png);
    await tab.close();
    console.log(`public/icons/${name} (${size}×${size})`);
  }
} finally {
  await browser.close();
}
