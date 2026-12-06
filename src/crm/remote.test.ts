import { describe, expect, it } from "vitest";
import crmConfig from "@/crm.config";
import { activeAddons } from "./addon-registry";
import { ensureAddonData } from "./addon-data";
import {
  apiAdapter,
  createApiClient,
  diffSnapshots,
  fromCollections,
  snapshotOf,
  SyncError,
  toCollections,
  type ApiClient,
  type Change,
  type ChangeResult,
  type Collections,
  type RemoteRecord,
} from "./remote";
import { createDemoData } from "./seed";
import { createCrmStore } from "./store";

const demo = () =>
  ensureAddonData(createDemoData(crmConfig), activeAddons(), crmConfig, { seed: true });

describe("gyűjtemények", () => {
  it("oda-vissza alakítás veszteség nélkül", () => {
    const data = demo();
    expect(fromCollections(toCollections(data))).toEqual(data);
  });

  it("a bővítmény nem lista adata külön rekordba kerül", () => {
    const data = demo();
    data.addons.x = { items: [{ id: "a" }], settings: { on: true } };
    const c = toCollections(data);
    expect(c["addon:x:items"]).toEqual([{ id: "a" }]);
    expect(c["addon:x"]).toEqual([{ id: "@", settings: { on: true } }]);
    expect(fromCollections(c).addons.x).toEqual(data.addons.x);
  });

  it("különbség: új, módosult, törölt", () => {
    const data = demo();
    const snap = snapshotOf(data);
    const next = structuredClone(data);
    next.contacts[0].firstName = "Módosított";
    const removed = next.deals.pop()!;
    next.tasks.push({ ...next.tasks[0], id: "uj-feladat" });
    const changes = diffSnapshots(snap, next);
    expect(changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ op: "upsert", collection: "contacts", id: data.contacts[0].id }),
        { op: "delete", collection: "deals", id: removed.id },
        expect.objectContaining({ op: "upsert", collection: "tasks", id: "uj-feladat" }),
      ])
    );
    expect(changes).toHaveLength(3);
  });
});

function fakeClient(initial: Collections, fail: (c: Change) => string | null = () => null) {
  const server: Collections = structuredClone(initial);
  const calls: Change[][] = [];
  const client = {
    loadCollections: async () => structuredClone(server),
    sync: async (changes: Change[]): Promise<ChangeResult[]> => {
      calls.push(changes);
      return changes.map((c) => {
        const error = fail(c);
        if (error) return { collection: c.collection, id: c.id, ok: false, error };
        const list = (server[c.collection] ??= []);
        const i = list.findIndex((r) => r.id === c.id);
        if (c.op === "delete") list.splice(i, 1);
        else if (i >= 0) list[i] = c.record;
        else list.push(c.record);
        return { collection: c.collection, id: c.id, ok: true };
      });
    },
  } as unknown as ApiClient;
  return { client, server, calls };
}

describe("apiAdapter + store", () => {
  const options = { config: crmConfig, addons: activeAddons(), seedDemoData: false, remote: true };

  it("betöltés után a normalizálás nem okoz mentést, csak a valódi módosítás megy át", async () => {
    const { client, server, calls } = fakeClient(toCollections(demo()));
    const store = createCrmStore(apiAdapter(client), options);
    await store.start();
    const contact = store.getState().data.contacts[0];
    store.update("contacts", contact.id, { firstName: "Teszt" });
    await new Promise((r) => setTimeout(r, 0));
    expect(calls).toHaveLength(1);
    expect(calls[0]).toHaveLength(1);
    expect(server.contacts.find((c) => c.id === contact.id)?.firstName).toBe("Teszt");
  });

  it("a sikertelen módosítás hibát jelez, és a következő mentéskor újra megy", async () => {
    let broken = true;
    const { client, calls } = fakeClient(toCollections(demo()), (c) =>
      broken && c.collection === "contacts" ? "Hibás rekord" : null
    );
    const adapter = apiAdapter(client);
    const loaded = (await adapter.load())!;
    const next = structuredClone(loaded);
    next.contacts[0].firstName = "Új";
    await expect(adapter.save(next)).rejects.toBeInstanceOf(SyncError);
    broken = false;
    await adapter.save(next);
    expect(calls).toHaveLength(2);
    expect(calls[1][0]).toMatchObject({ collection: "contacts", id: next.contacts[0].id });
  });

  it("jogosultság nélküli módosítás el sem indul", async () => {
    const { client, calls } = fakeClient(toCollections(demo()));
    const adapter = apiAdapter(client, (c) => c.op !== "delete" && c.collection === "contacts");
    const loaded = (await adapter.load())!;
    const next = structuredClone(loaded);
    next.contacts[0].firstName = "Új";
    next.companies = next.companies.slice(1);
    next.deals[0].title = "Más";
    await adapter.save(next);
    expect(calls).toHaveLength(1);
    expect(calls[0].map((c) => `${c.op} ${c.collection}`)).toEqual(["upsert contacts"]);
  });

  it("backendes módban a teljes törlés és csere tiltott", async () => {
    const { client } = fakeClient(toCollections(demo()));
    const store = createCrmStore(apiAdapter(client), options);
    await store.start();
    await expect(store.clearAll()).rejects.toThrow();
    expect(() => store.replaceAll(store.getState().data)).toThrow();
  });
});

describe("createApiClient", () => {
  type Call = { url: string; init: RequestInit };
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

  it("bejelentkezés: CSRF-token a válaszból, sütivel küldve", async () => {
    const calls: Call[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      if (url.endsWith("/auth/me/")) return json(200, { authenticated: false, csrfToken: "tok1" });
      if (url.endsWith("/auth/login/"))
        return json(200, {
          authenticated: true,
          user: { username: "admin", name: "Admin" },
          csrfToken: "tok2",
        });
      return json(200, { results: [] });
    }) as typeof fetch;
    const client = createApiClient("https://api.example.hu/", fetchImpl);
    await client.checkSession();
    expect(client.getAuth()).toEqual({ status: "anonymous" });
    await client.login("admin", "titok");
    expect(client.getAuth()).toMatchObject({ status: "authenticated" });
    const login = calls.find((c) => c.url.endsWith("/auth/login/"))!;
    expect(login.url).toBe("https://api.example.hu/crm-api/auth/login/");
    expect(login.init.credentials).toBe("include");
    expect((login.init.headers as Record<string, string>)["X-CSRFToken"]).toBe("tok1");
    await client.sync([]);
    expect((calls.at(-1)!.init.headers as Record<string, string>)["X-CSRFToken"]).toBe("tok2");
  });

  it("hibás jelszó és lejárt munkamenet", async () => {
    let loggedIn = false;
    const fetchImpl = (async (url: string) => {
      if (url.endsWith("/auth/me/"))
        return json(200, {
          authenticated: loggedIn,
          user: loggedIn ? { username: "a", name: "" } : undefined,
          csrfToken: "t",
        });
      if (url.endsWith("/auth/login/")) return json(400, { detail: "invalid" });
      return json(403, { detail: "Authentication credentials were not provided." });
    }) as typeof fetch;
    const client = createApiClient("https://api.example.hu", fetchImpl);
    await client.login("a", "rossz");
    expect(client.getAuth()).toEqual({ status: "anonymous", error: "invalid" });
    loggedIn = true;
    await client.checkSession();
    expect(client.getAuth().status).toBe("authenticated");
    await expect(client.loadCollections()).rejects.toThrow();
    expect(client.getAuth()).toEqual({ status: "anonymous", error: "expired" });
  });

  it("push értesítés: kulcs, feliratkozás, leiratkozás, próba", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      if (url.endsWith("/auth/me/"))
        return json(200, {
          authenticated: true,
          user: { username: "a", name: "" },
          csrfToken: "t",
        });
      if (url.endsWith("/push/test/")) return json(200, { sent: 2 });
      if (url.endsWith("/push/") && (init.method ?? "GET") === "GET")
        return json(200, { publicKey: "BKey" });
      return json(201, { ok: true });
    }) as typeof fetch;
    const client = createApiClient("https://api.example.hu", fetchImpl);
    await client.checkSession();
    expect(await client.pushKey()).toBe("BKey");
    const subscription = { endpoint: "https://push.example/1", keys: { p256dh: "p", auth: "a" } };
    await client.pushSubscribe(subscription);
    expect(calls.at(-1)!.init.method).toBe("POST");
    expect(JSON.parse(calls.at(-1)!.init.body as string)).toEqual({ subscription });
    expect((calls.at(-1)!.init.headers as Record<string, string>)["X-CSRFToken"]).toBe("t");
    await client.pushUnsubscribe("https://push.example/1");
    expect(calls.at(-1)!.init.method).toBe("DELETE");
    expect(JSON.parse(calls.at(-1)!.init.body as string)).toEqual({
      endpoint: "https://push.example/1",
    });
    expect(await client.pushTest()).toBe(2);
    expect(calls.at(-1)!.url).toBe("https://api.example.hu/crm-api/push/test/");
  });

  it("felhasználók: profil, lista, meghívás, szerepkör, meghívó elfogadása", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const me = (name: string) => ({
      authenticated: true,
      user: { username: "anna@example.hu", name, permissions: { role: "employee" } },
      csrfToken: "t",
    });
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      const method = init.method ?? "GET";
      if (url.endsWith("/auth/me/") && method === "PATCH")
        return json(200, me(JSON.parse(init.body as string).name));
      if (url.endsWith("/auth/me/")) return json(200, { authenticated: false, csrfToken: "t" });
      if (url.includes("/invite/tok") && method === "GET")
        return json(200, {
          valid: true,
          email: "anna@example.hu",
          role: "employee",
          roleLabel: "Alkalmazott",
        });
      if (url.includes("/invite/tok")) return json(201, me("Kiss Anna"));
      if (url.endsWith("/users/")) return json(200, { users: [], invites: [], roles: [] });
      return json(201, { ok: true, link: "https://x/invite?token=1", emailSent: true });
    }) as typeof fetch;
    const client = createApiClient("https://api.example.hu", fetchImpl);

    expect(await client.inviteInfo("tok")).toMatchObject({ valid: true, roleLabel: "Alkalmazott" });
    await client.acceptInvite("tok", "Kiss Anna", "jelszo");
    expect(JSON.parse(calls.at(-1)!.init.body as string)).toEqual({
      name: "Kiss Anna",
      password: "jelszo",
    });
    expect((calls.at(-1)!.init.headers as Record<string, string>)["X-CSRFToken"]).toBe("t");
    expect(client.getAuth()).toMatchObject({
      status: "authenticated",
      user: { name: "Kiss Anna" },
    });

    await client.updateProfile({ name: "Nagy Anna" });
    expect(calls.at(-1)!.init.method).toBe("PATCH");
    expect(client.getAuth()).toMatchObject({ user: { name: "Nagy Anna" } });

    expect(await client.listUsers()).toEqual({ users: [], invites: [], roles: [] });
    await client.invite("uj@example.hu", "manager");
    expect(calls.at(-1)!.url).toBe("https://api.example.hu/crm-api/users/invite/");
    expect(JSON.parse(calls.at(-1)!.init.body as string)).toEqual({
      email: "uj@example.hu",
      role: "manager",
    });
    await client.updateUser(7, { active: false });
    expect([calls.at(-1)!.url, calls.at(-1)!.init.method]).toEqual([
      "https://api.example.hu/crm-api/users/7/",
      "PATCH",
    ]);
    await client.updateProfile({ avatar: "https://res.cloudinary.com/x/image/upload/a.jpg" });
    expect(JSON.parse(calls.at(-1)!.init.body as string)).toEqual({
      avatar: "https://res.cloudinary.com/x/image/upload/a.jpg",
    });
    await client.log({ before: 10, action: "comment", user: undefined });
    expect(calls.at(-1)!.url).toBe("https://api.example.hu/crm-api/log/?before=10&action=comment");
    await client.team();
    expect(calls.at(-1)!.url).toBe("https://api.example.hu/crm-api/team/");
    await client.revokeInvite(3);
    expect([calls.at(-1)!.url, calls.at(-1)!.init.method]).toEqual([
      "https://api.example.hu/crm-api/users/invites/3/",
      "DELETE",
    ]);
  });
});

/** Verziózó szerver: a rekord verziója a JSON-ja; régi alapra írt módosítás ütközik. */
function versionedServer(initial: Collections) {
  const server: Collections = structuredClone(initial);
  const calls: Change[][] = [];
  const v = (r: RemoteRecord | undefined) => (r ? JSON.stringify(r) : null);
  const find = (c: string, id: string) => server[c]?.find((r) => r.id === id);
  const versions = () =>
    Object.fromEntries(
      Object.entries(server).map(([c, list]) => [
        c,
        Object.fromEntries(list.map((r) => [r.id, v(r)])),
      ])
    );
  const client = {
    loadCollections: async () => structuredClone(server),
    loadData: async () => ({ collections: structuredClone(server), versions: versions() }),
    sync: async (changes: Change[]): Promise<ChangeResult[]> => {
      calls.push(changes);
      return changes.map((c) => {
        const current = find(c.collection, c.id);
        if ("base" in c && c.base !== v(current))
          return {
            collection: c.collection,
            id: c.id,
            ok: false,
            error: "közben Péter módosította",
            conflict: { record: current ?? null, version: v(current), by: "Péter", at: null },
          };
        const list = (server[c.collection] ??= []);
        const i = list.findIndex((r) => r.id === c.id);
        if (c.op === "delete") list.splice(i, 1);
        else if (i >= 0) list[i] = c.record;
        else list.push(c.record);
        return {
          collection: c.collection,
          id: c.id,
          ok: true,
          version: v(find(c.collection, c.id)),
        };
      });
    },
  } as unknown as ApiClient;
  /** Egy másik felhasználó módosítása közvetlenül a szerveren. */
  const otherEdit = (collection: string, id: string, patch: Record<string, unknown>) => {
    const r = find(collection, id)!;
    Object.assign(r, patch);
  };
  return { client, server, calls, otherEdit };
}

describe("ütközésfigyelés és frissítés", () => {
  const options = { config: crmConfig, addons: activeAddons(), seedDemoData: false, remote: true };
  const flush = () => new Promise((r) => setTimeout(r, 0));

  it("a módosítás a szerkesztett verzióval megy; új rekord base: null", async () => {
    const { client, calls } = versionedServer(toCollections(demo()));
    const store = createCrmStore(apiAdapter(client), options);
    await store.start();
    const contact = store.getState().data.contacts[0];
    store.update("contacts", contact.id, { firstName: "Teszt" });
    await flush();
    expect(calls[0][0].base).toBe(JSON.stringify(contact));
    store.create("tasks", {
      title: "Új",
      dueDate: null,
      done: false,
      priority: "normal",
      related: null,
      notes: "",
    });
    await flush();
    expect(calls[1][0]).toMatchObject({ collection: "tasks", base: null });
    // A saját mentés után az új verzióval megy tovább, nem ütközik.
    store.update("contacts", contact.id, { firstName: "Teszt 2" });
    await flush();
    expect(store.getState().notice).toBeUndefined();
  });

  it("ütközés: a szerver változata töltődik be, szól, ki módosította, és nem írja felül", async () => {
    const { client, server, calls, otherEdit } = versionedServer(toCollections(demo()));
    const store = createCrmStore(apiAdapter(client), options);
    await store.start();
    const deal = store.getState().data.deals[0];
    otherEdit("deals", deal.id, { title: "Péter címe" });
    store.update("deals", deal.id, { value: 1 });
    await flush();
    const state = store.getState();
    expect(state.notice).toContain("Péter módosította");
    expect(state.error).toBeUndefined();
    expect(state.data.deals.find((d) => d.id === deal.id)?.title).toBe("Péter címe");
    expect(server.deals.find((d) => d.id === deal.id)?.title).toBe("Péter címe");
    // A helyi módosítás nem megy újra; a következő a friss verzióra épül.
    store.update("deals", deal.id, { value: 2 });
    await flush();
    expect(calls.at(-1)).toHaveLength(1);
    expect(server.deals.find((d) => d.id === deal.id)).toMatchObject({
      title: "Péter címe",
      value: 2,
    });
    store.dismissNotice();
    expect(store.getState().notice).toBeUndefined();
  });

  it("frissítés: behozza a többiek módosításait, a helyi el nem mentett módosítás megmarad", async () => {
    const { client, otherEdit } = versionedServer(toCollections(demo()));
    const store = createCrmStore(apiAdapter(client), options);
    await store.start();
    const [a, b] = store.getState().data.contacts;
    otherEdit("contacts", a.id, { firstName: "Máshol módosítva" });
    await store.refresh();
    expect(store.getState().data.contacts.find((c) => c.id === a.id)?.firstName).toBe(
      "Máshol módosítva"
    );
    expect(store.getState().data.contacts.find((c) => c.id === b.id)?.firstName).toBe(b.firstName);
  });

  it("frissítés közben nincs felesleges mentés", async () => {
    const { client, calls } = versionedServer(toCollections(demo()));
    const store = createCrmStore(apiAdapter(client), options);
    await store.start();
    await store.refresh();
    await flush();
    expect(calls).toHaveLength(0);
  });
});
