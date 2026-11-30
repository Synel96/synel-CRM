/*
 * A PWA böngészőoldali része: a service worker regisztrálása (csak éles
 * buildben) és a telepítési lehetőség figyelése a „Telepítés” gombhoz.
 */
import { useSyncExternalStore } from "react";
import crmConfig from "@/crm.config";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

let deferred: InstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

let started = false;
/** Egyszer, az első használatkor (a böngészőben). */
export function startPwa() {
  if (started || typeof window === "undefined" || !crmConfig.pwa.enabled) return;
  started = true;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // a saját gombunkkal kérjük
    deferred = e as InstallPromptEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    installed = true;
    emit();
  });
  if (import.meta.env.PROD && "serviceWorker" in navigator) {
    const register = () => void navigator.serviceWorker.register("/sw.js").catch(() => {});
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
  }
}

/** Alkalmazásként (telepítve, böngésző nélkül) fut-e. */
export const isStandalone = () =>
  typeof window !== "undefined" &&
  (window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true);

/** iPhone / iPad: ott nincs telepítési esemény, a Megosztás menüből adható hozzá. */
export const isIos = () =>
  typeof navigator !== "undefined" &&
  (/iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

export type InstallState = "installed" | "available" | "ios" | "unavailable";

function getState(): InstallState {
  if (installed || isStandalone()) return "installed";
  if (deferred) return "available";
  if (isIos()) return "ios";
  return "unavailable";
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** A telepítés állapota és a telepítő párbeszédablak megnyitása. */
export function useInstall() {
  const state = useSyncExternalStore(subscribe, getState, () => "unavailable" as InstallState);
  const install = async () => {
    if (!deferred) return;
    const event = deferred;
    await event.prompt();
    const { outcome } = await event.userChoice;
    deferred = null;
    if (outcome === "accepted") installed = true;
    emit();
  };
  return { state, install };
}
