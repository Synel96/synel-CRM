/*
 * Push értesítések ezen a készüléken (új ajánlatkérésnél).
 * A böngésző feliratkozik a szerver kulcsával, a feliratkozás a backendre
 * kerül; onnan a szerver küld (a service worker mutatja meg). Bárki
 * bekapcsolhatja magának, készülékenként.
 */
import type { ApiClient } from "@/src/crm/remote";
import { isIos, isStandalone } from "./client";

export type PushState =
  /** Ez a böngésző nem tud push értesítést. */
  | "unsupported"
  /** iPhone / iPad: csak a főképernyőre tett alkalmazásban működik. */
  | "ios-install"
  /** A böngészőben le van tiltva: csak a böngésző beállításaiban oldható fel. */
  | "denied"
  | "off"
  | "on";

type PushApi = Pick<ApiClient, "pushKey" | "pushSubscribe" | "pushUnsubscribe">;

/** A böngésző-API-k, amiket használunk (tesztben kicserélhető). */
export type PushEnv = {
  supported: boolean;
  ios: boolean;
  permission: () => NotificationPermission;
  requestPermission: () => Promise<NotificationPermission>;
  registration: () => Promise<ServiceWorkerRegistration>;
  existingRegistration: () => Promise<ServiceWorkerRegistration | undefined>;
};

export function browserPushEnv(): PushEnv {
  const w = typeof window === "undefined" ? undefined : window;
  const supported =
    !!w && "serviceWorker" in navigator && "PushManager" in w && "Notification" in w;
  return {
    supported,
    ios: isIos() && !isStandalone(),
    permission: () => Notification.permission,
    requestPermission: () => Notification.requestPermission(),
    async registration() {
      const existing = await navigator.serviceWorker.getRegistration();
      if (!existing) await navigator.serviceWorker.register("/sw.js");
      return navigator.serviceWorker.ready;
    },
    existingRegistration: () => navigator.serviceWorker.getRegistration(),
  };
}

/** base64url → bájtok (a pushManager.subscribe így kéri a kulcsot). */
export function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = base64url.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function sameKey(current: ArrayBuffer | null | undefined, key: Uint8Array) {
  if (!current) return false;
  const a = new Uint8Array(current);
  return a.length === key.length && a.every((byte, i) => byte === key[i]);
}

async function currentSubscription(env: PushEnv) {
  const registration = await env.existingRegistration();
  return (await registration?.pushManager.getSubscription()) ?? null;
}

export async function getPushState(env: PushEnv = browserPushEnv()): Promise<PushState> {
  if (!env.supported) return env.ios ? "ios-install" : "unsupported";
  if (env.permission() === "denied") return "denied";
  return (await currentSubscription(env)) ? "on" : "off";
}

/** Bekapcsolás: engedélykérés, feliratkozás, és a szerver értesítése. */
export async function enablePush(api: PushApi, env: PushEnv = browserPushEnv()) {
  if (!env.supported) return getPushState(env);
  const permission = await env.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "denied" : "off";
  const key = keyBytes(await api.pushKey());
  const registration = await env.registration();
  let subscription = await registration.pushManager.getSubscription();
  // Más kulccsal készült feliratkozásra a szerver nem tud küldeni: újat kérünk.
  if (subscription && !sameKey(subscription.options.applicationServerKey, key)) {
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: key,
  });
  await api.pushSubscribe(subscription.toJSON());
  return "on" as const;
}

/** Kikapcsolás ezen a készüléken (a szerverről is törli). */
export async function disablePush(api: PushApi, env: PushEnv = browserPushEnv()) {
  const subscription = env.supported ? await currentSubscription(env) : null;
  if (subscription) {
    await api.pushUnsubscribe(subscription.endpoint).catch(() => null);
    await subscription.unsubscribe();
  }
  return getPushState(env);
}

/**
 * Bekapcsolt állapotban újraküldi a feliratkozást (pl. ha közben másik
 * felhasználó jelentkezett be ezen a készüléken, mostantól ő kapja).
 */
export async function refreshPush(api: PushApi, env: PushEnv = browserPushEnv()) {
  const subscription = env.supported ? await currentSubscription(env) : null;
  if (subscription) await api.pushSubscribe(subscription.toJSON()).catch(() => null);
}
