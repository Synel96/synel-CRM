import { describe, expect, it, vi } from "vitest";
import { disablePush, enablePush, getPushState, keyBytes, refreshPush, type PushEnv } from "./push";

const KEY = "BAEC"; // base64url → [4, 1, 2]

function fakeSubscription(endpoint: string, key: number[]) {
  return {
    endpoint,
    options: { applicationServerKey: new Uint8Array(key).buffer },
    toJSON: () => ({ endpoint, keys: { p256dh: "p", auth: "a" } }),
    unsubscribe: vi.fn(async () => true),
  };
}

function setup({
  supported = true,
  ios = false,
  permission = "default" as NotificationPermission,
  answer = "granted" as NotificationPermission,
  existing = null as ReturnType<typeof fakeSubscription> | null,
} = {}) {
  let current = existing;
  const pushManager = {
    getSubscription: vi.fn(async () => current),
    subscribe: vi.fn(async (options: { applicationServerKey: Uint8Array }) => {
      current = fakeSubscription("https://push.example/new", [...options.applicationServerKey]);
      return current;
    }),
  };
  const registration = { pushManager } as unknown as ServiceWorkerRegistration;
  const env: PushEnv = {
    supported,
    ios,
    permission: () => permission,
    requestPermission: vi.fn(async () => answer),
    registration: vi.fn(async () => registration),
    existingRegistration: vi.fn(async () => registration),
  };
  const api = {
    pushKey: vi.fn(async () => KEY),
    pushSubscribe: vi.fn(async () => ({})),
    pushUnsubscribe: vi.fn(async () => ({})),
  };
  return { env, api, pushManager, current: () => current };
}

describe("push értesítések", () => {
  it("a kulcs base64url-ből bájtokká alakul", () => {
    expect([...keyBytes(KEY)]).toEqual([4, 1, 2]);
    expect([...keyBytes("-_8")]).toEqual([251, 255]);
  });

  it("állapot: nem támogatott, iPhone-on telepítés kell, letiltva, ki, be", async () => {
    expect(await getPushState(setup({ supported: false }).env)).toBe("unsupported");
    expect(await getPushState(setup({ supported: false, ios: true }).env)).toBe("ios-install");
    expect(await getPushState(setup({ permission: "denied" }).env)).toBe("denied");
    expect(await getPushState(setup().env)).toBe("off");
    const on = setup({ existing: fakeSubscription("https://push.example/1", [4, 1, 2]) });
    expect(await getPushState(on.env)).toBe("on");
  });

  it("bekapcsolás: engedély, feliratkozás a szerver kulcsával, mentés a szerverre", async () => {
    const { env, api, pushManager } = setup();
    expect(await enablePush(api, env)).toBe("on");
    expect(env.requestPermission).toHaveBeenCalled();
    const options = pushManager.subscribe.mock.calls[0][0];
    expect(options).toMatchObject({ userVisibleOnly: true });
    expect([...options.applicationServerKey]).toEqual([4, 1, 2]);
    expect(api.pushSubscribe).toHaveBeenCalledWith({
      endpoint: "https://push.example/new",
      keys: { p256dh: "p", auth: "a" },
    });
  });

  it("ha nem engedélyezi, nem iratkozik fel", async () => {
    const denied = setup({ answer: "denied" });
    expect(await enablePush(denied.api, denied.env)).toBe("denied");
    const dismissed = setup({ answer: "default" });
    expect(await enablePush(dismissed.api, dismissed.env)).toBe("off");
    expect(denied.pushManager.subscribe).not.toHaveBeenCalled();
    expect(dismissed.api.pushSubscribe).not.toHaveBeenCalled();
  });

  it("a meglévő feliratkozást használja, más kulccsal készültet lecseréli", async () => {
    const same = setup({ existing: fakeSubscription("https://push.example/1", [4, 1, 2]) });
    await enablePush(same.api, same.env);
    expect(same.pushManager.subscribe).not.toHaveBeenCalled();
    expect(same.api.pushSubscribe.mock.calls[0]).toEqual([
      { endpoint: "https://push.example/1", keys: { p256dh: "p", auth: "a" } },
    ]);

    const old = fakeSubscription("https://push.example/old", [9, 9, 9]);
    const other = setup({ existing: old });
    await enablePush(other.api, other.env);
    expect(old.unsubscribe).toHaveBeenCalled();
    expect(other.current()?.endpoint).toBe("https://push.example/new");
  });

  it("kikapcsolás: a szerverről és a böngészőből is törli", async () => {
    const sub = fakeSubscription("https://push.example/1", [4, 1, 2]);
    const { env, api } = setup({ existing: sub });
    await disablePush(api, env);
    expect(api.pushUnsubscribe).toHaveBeenCalledWith("https://push.example/1");
    expect(sub.unsubscribe).toHaveBeenCalled();
    // Szerverhiba esetén is kikapcsol ezen a készüléken.
    const failing = fakeSubscription("https://push.example/2", [4, 1, 2]);
    const second = setup({ existing: failing });
    second.api.pushUnsubscribe.mockRejectedValueOnce(new Error("network"));
    await disablePush(second.api, second.env);
    expect(failing.unsubscribe).toHaveBeenCalled();
  });

  it("frissítés: csak bekapcsolt állapotban küldi újra", async () => {
    const off = setup();
    await refreshPush(off.api, off.env);
    expect(off.api.pushSubscribe).not.toHaveBeenCalled();
    const on = setup({ existing: fakeSubscription("https://push.example/1", [4, 1, 2]) });
    await refreshPush(on.api, on.env);
    expect(on.api.pushSubscribe).toHaveBeenCalledTimes(1);
  });
});
