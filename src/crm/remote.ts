/*
 * Backendes (API-s) tárolás és bejelentkezés.
 *
 * Ha a VITE_API_URL be van állítva, a CRM nem a böngészőben tárol, hanem egy
 * API-n keresztül, bejelentkezés után. A szerződés szándékosan egyszerű és
 * általános, így bármilyen backend megvalósíthatja:
 *
 *   GET  {api}/crm-api/auth/me/      → { authenticated, user?, csrfToken }
 *   POST {api}/crm-api/auth/login/   { username, password } → ugyanaz, mint a /me/
 *   POST {api}/crm-api/auth/logout/
 *   GET  {api}/crm-api/data/         → { collections: { [gyűjtemény]: rekord[] }, versions? }
 *   POST {api}/crm-api/sync/         { changes: Change[] } → { results: Result[] }
 *
 * Ütközésfigyelés (opcionális): ha a backend a betöltéskor rekordonként
 * verziót ad (versions: { [gyűjtemény]: { [id]: verzió } }), a CRM minden
 * módosításhoz elküldi, melyik verziót szerkesztette ("base"; új rekordnál
 * null). Ha a szerveren közben megváltozott, a backend nem menti, hanem
 * { ok: false, conflict: { record, version, by, at } } választ ad; a CRM
 * ekkor a szerver változatát tölti be, és szól, ki módosította. A CRM
 * percenként (és amikor visszatérsz a lapra) frissíti az adatokat.
 *
 * Opcionális (felhasználók és szerepkörök, lásd README):
 *   PATCH {api}/crm-api/auth/me/  { name?, avatar? }   GET {api}/crm-api/users/
 *   POST {api}/crm-api/users/invite/   DELETE {api}/crm-api/users/invites/<id>/
 *   PATCH {api}/crm-api/users/<id>/    GET/POST {api}/crm-api/invite/<token>/
 *
 * Opcionális (ki van bent, napló, lásd README):
 *   GET {api}/crm-api/team/   GET {api}/crm-api/log/
 *
 * Opcionális (push értesítések, lásd README):
 *   GET/POST/DELETE {api}/crm-api/push/   POST {api}/crm-api/push/test/
 *
 * Gyűjtemények: a mag tömbjei ("contacts", "deals", …), a bővítmények
 * rekordlistái ("addon:<id>:<kulcs>", pl. "addon:blog:items"), és a
 * bővítmények egyéb (nem lista) adatai egy rekordban ("addon:<id>", id: "@").
 * A backend gyűjteményenként dönti el, hova ír: általános JSON-tárolóba,
 * vagy a meglévő adatbázis-tábláiba (pl. a weboldal blogposztjai közé).
 *
 * A mentés különbség alapú: csak a módosult, új vagy törölt rekordok mennek
 * át. Ami nem sikerült, az a következő mentéskor újra megy.
 */
import type { Permissions } from "./permissions";
import { env } from "@/src/env";
import { emptyData, type CrmData } from "./types";
import type { StorageAdapter } from "./storage";

export type RemoteRecord = { id: string; [key: string]: unknown };
export type Collections = Record<string, RemoteRecord[]>;

export type Change =
  | { op: "upsert"; collection: string; id: string; record: RemoteRecord; base?: string | null }
  | { op: "delete"; collection: string; id: string; base?: string | null };

/** A rekord közben megváltozott a szerveren: ez a szerver változata (null: törölték). */
export type Conflict = {
  record: RemoteRecord | null;
  version: string | null;
  by: string;
  at: string | null;
};

export type ChangeResult = {
  collection: string;
  id: string;
  ok: boolean;
  error?: string;
  /** Sikeres mentés után a rekord új verziója a szerveren. */
  version?: string | null;
  conflict?: Conflict;
};

/** Rekordverziók gyűjteményenként (lásd ütközésfigyelés fent). */
export type Versions = Record<string, Record<string, string | null>>;

/** Rekordok cseréje/törlése a CrmData-ban, gyűjtemény + id szerint. */
export function patchCollections(
  data: CrmData,
  items: { collection: string; id: string; record: RemoteRecord | null }[]
): CrmData {
  if (!items.length) return data;
  const collections = toCollections(data);
  for (const { collection, id, record } of items) {
    const list = (collections[collection] ?? []).filter((r) => r.id !== id);
    if (record) {
      const i = (collections[collection] ?? []).findIndex((r) => r.id === id);
      list.splice(i < 0 ? list.length : i, 0, record);
    }
    collections[collection] = list;
  }
  return fromCollections(collections);
}

const changeItem = (c: Change) => ({
  collection: c.collection,
  id: c.id,
  record: c.op === "upsert" ? c.record : null,
});

const CORE = ["contacts", "companies", "deals", "tasks", "activities"] as const;
const META_ID = "@";

const isRecordList = (value: unknown): value is RemoteRecord[] =>
  Array.isArray(value) &&
  value.every(
    (r) => typeof r === "object" && r !== null && typeof (r as RemoteRecord).id === "string"
  );

/** CrmData → gyűjtemények (a backend formátuma). */
export function toCollections(data: CrmData): Collections {
  const out: Collections = {};
  for (const key of CORE) out[key] = data[key] as unknown as RemoteRecord[];
  for (const [addonId, raw] of Object.entries(data.addons)) {
    if (typeof raw !== "object" || raw === null) continue;
    const meta: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
      if (isRecordList(value)) out[`addon:${addonId}:${key}`] = value;
      else meta[key] = value;
    }
    if (Object.keys(meta).length) out[`addon:${addonId}`] = [{ ...meta, id: META_ID }];
  }
  return out;
}

/** Gyűjtemények → CrmData. Az ismeretlen gyűjteményeket figyelmen kívül hagyja. */
export function fromCollections(collections: Collections): CrmData {
  const data = emptyData();
  const addons: Record<string, Record<string, unknown>> = {};
  for (const [name, records] of Object.entries(collections)) {
    if (!Array.isArray(records)) continue;
    if ((CORE as readonly string[]).includes(name)) {
      (data as unknown as Record<string, unknown>)[name] = records;
      continue;
    }
    const match = /^addon:([^:]+)(?::(.+))?$/.exec(name);
    if (!match) continue;
    const [, addonId, key] = match;
    const target = (addons[addonId] ??= {});
    if (key) target[key] = records;
    else {
      const meta = records.find((r) => r.id === META_ID);
      if (meta) {
        const rest: Record<string, unknown> = { ...meta };
        delete rest.id;
        Object.assign(target, rest);
      }
    }
  }
  data.addons = addons;
  return data;
}

type Snapshot = Map<string, Map<string, string>>;

export function snapshotOf(data: CrmData): Snapshot {
  const snap: Snapshot = new Map();
  for (const [name, records] of Object.entries(toCollections(data))) {
    snap.set(name, new Map(records.map((r) => [r.id, JSON.stringify(r)])));
  }
  return snap;
}

/** A két állapot különbsége: új/módosult rekordok és törlések. */
export function diffSnapshots(prev: Snapshot, next: CrmData): Change[] {
  const changes: Change[] = [];
  const current = toCollections(next);
  for (const [collection, records] of Object.entries(current)) {
    const before = prev.get(collection) ?? new Map<string, string>();
    for (const record of records) {
      if (before.get(record.id) !== JSON.stringify(record)) {
        changes.push({ op: "upsert", collection, id: record.id, record });
      }
    }
  }
  for (const [collection, before] of prev) {
    const now = new Set((current[collection] ?? []).map((r) => r.id));
    for (const id of before.keys()) {
      if (!now.has(id)) changes.push({ op: "delete", collection, id });
    }
  }
  return changes;
}

/** A sikeres módosítások beírása a pillanatképbe (a hibásak újra mennek). */
export function applyResults(snap: Snapshot, changes: Change[], results: ChangeResult[]): Snapshot {
  const failed = new Set(results.filter((r) => !r.ok).map((r) => `${r.collection}\u0000${r.id}`));
  for (const change of changes) {
    if (failed.has(`${change.collection}\u0000${change.id}`)) continue;
    const coll = snap.get(change.collection) ?? new Map<string, string>();
    if (change.op === "upsert") coll.set(change.id, JSON.stringify(change.record));
    else coll.delete(change.id);
    snap.set(change.collection, coll);
  }
  return snap;
}

// ─── HTTP + bejelentkezés ────────────────────────────────────────────────

export type AuthUser = {
  id?: number;
  username: string;
  name: string;
  email?: string;
  /** Profilkép URL-je ("" vagy hiányzik: monogram). */
  avatar?: string;
  /** A backend adja; ha nincs, minden szabad (régi backend). */
  permissions?: Permissions;
};

/** Felhasználókezelés (admin): a CRM felhasználói és a nyitott meghívók. */
export type CrmUser = {
  id: number;
  username: string;
  name: string;
  email: string;
  role: string;
  active: boolean;
  /** A rendszer tulajdonosa: nem módosítható. */
  owner: boolean;
  lastLogin: string | null;
  avatar?: string;
  online?: boolean;
};
/** A csapat egy tagja: ki van most bent a CRM-ben. */
export type TeamMember = {
  id: number;
  name: string;
  avatar: string;
  online: boolean;
  lastSeen: string | null;
  me: boolean;
};
export type LogAction = "create" | "update" | "delete" | "comment" | "login";
/** A napló egy sora: ki, mikor, mit csinált. */
export type LogEntry = {
  id: number;
  at: string;
  user: { id: number; name: string; avatar: string } | null;
  /** A név a bejegyzés idején (törölt felhasználónál is megmarad). */
  userName: string;
  action: LogAction;
  collection: string;
  recordId: string;
  /** A rekord címe a bejegyzés idején. */
  title: string;
  /** Módosításnál a megváltozott mezők kulcsai (egyedi mező: "custom.<kulcs>"). */
  fields: string[];
  /** Tevékenységnél (megjegyzés, hívás …): fajta, kivonat, melyik rekordhoz. */
  detail: { kind?: string; excerpt?: string; related?: { type: string; id: string } };
};
export type LogQuery = {
  before?: number;
  user?: number;
  collection?: string;
  action?: LogAction;
  limit?: number;
};
export type CrmInvite = { id: number; email: string; role: string; expiresAt: string };
export type RoleOption = { id: string; label: string };
export type InviteResult = CrmInvite & { link: string; emailSent: boolean };
export type InviteInfo =
  | { valid: false }
  | { valid: true; email: string; role: string; roleLabel: string };
export type AuthState =
  | { status: "checking" }
  | { status: "anonymous"; error?: string }
  | { status: "authenticated"; user: AuthUser };

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

type SessionResponse = { authenticated: boolean; user?: AuthUser; csrfToken?: string };

/**
 * API-kliens: süti alapú munkamenet (credentials: "include") + CSRF-token a
 * nem olvasó kérésekhez. A tokent a backend a /me/ válaszban adja, mert a
 * más (al)domainen beállított sütit a CRM nem tudja kiolvasni.
 */
export function createApiClient(baseUrl: string, fetchImpl: typeof fetch = (...a) => fetch(...a)) {
  const root = baseUrl.replace(/\/+$/, "");
  let csrfToken = "";
  let auth: AuthState = { status: "checking" };
  const listeners = new Set<() => void>();
  const setAuth = (next: AuthState) => {
    auth = next;
    listeners.forEach((l) => l());
  };

  async function request<T>(
    path: string,
    init: { method?: string; body?: unknown } = {}
  ): Promise<T> {
    const method = init.method ?? "GET";
    const headers: Record<string, string> = { Accept: "application/json" };
    if (init.body !== undefined) headers["Content-Type"] = "application/json";
    if (method !== "GET" && csrfToken) headers["X-CSRFToken"] = csrfToken;
    let res: Response;
    try {
      res = await fetchImpl(`${root}${path}`, {
        method,
        headers,
        credentials: "include",
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
      });
    } catch {
      throw new ApiError(0, "network");
    }
    const payload = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (typeof payload?.csrfToken === "string") csrfToken = payload.csrfToken;
    if (!res.ok) {
      if ((res.status === 401 || res.status === 403) && auth.status === "authenticated") {
        // Lejárt munkamenet: vissza a bejelentkezéshez.
        setAuth({ status: "anonymous", error: "expired" });
      }
      const detail = typeof payload?.detail === "string" ? payload.detail : `HTTP ${res.status}`;
      throw new ApiError(res.status, detail);
    }
    return payload as T;
  }

  const fromSession = (s: SessionResponse): AuthState =>
    s.authenticated && s.user ? { status: "authenticated", user: s.user } : { status: "anonymous" };

  return {
    getAuth: () => auth,
    subscribeAuth(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async checkSession() {
      try {
        setAuth(fromSession(await request<SessionResponse>("/crm-api/auth/me/")));
      } catch {
        setAuth({ status: "anonymous", error: "network" });
      }
    },
    async login(username: string, password: string) {
      // Friss CSRF-token a bejelentkezés előtt (első látogatáskor még nincs).
      if (!csrfToken) await request<SessionResponse>("/crm-api/auth/me/").catch(() => null);
      try {
        const s = await request<SessionResponse>("/crm-api/auth/login/", {
          method: "POST",
          body: { username, password },
        });
        setAuth(fromSession(s));
      } catch (err) {
        const code = err instanceof ApiError && err.status === 0 ? "network" : "invalid";
        setAuth({ status: "anonymous", error: code });
      }
    },
    async logout() {
      await request("/crm-api/auth/logout/", { method: "POST" }).catch(() => null);
      setAuth({ status: "anonymous" });
    },
    loadCollections: () =>
      request<{ collections: Collections }>("/crm-api/data/").then((r) => r.collections ?? {}),
    /** Adatok és (ha a backend adja) rekordverziók az ütközésfigyeléshez. */
    loadData: () =>
      request<{ collections: Collections; versions?: Versions }>("/crm-api/data/").then((r) => ({
        collections: r.collections ?? {},
        versions: r.versions ?? null,
      })),
    sync: (changes: Change[]) =>
      request<{ results: ChangeResult[] }>("/crm-api/sync/", {
        method: "POST",
        body: { changes },
      }).then((r) => r.results ?? []),
    /** Aláírt Cloudinary-feltöltés (a backend írja alá, a secret ott marad). */
    signUpload: (folder: string, kind: "image" | "document" = "image") =>
      request<UploadSignature>("/crm-api/media/sign/", {
        method: "POST",
        body: { folder, kind },
      }),
    /** A bejelentkezett felhasználó a saját nevét és/vagy profilképét módosítja. */
    async updateProfile(patch: { name?: string; avatar?: string }) {
      setAuth(
        fromSession(
          await request<SessionResponse>("/crm-api/auth/me/", { method: "PATCH", body: patch })
        )
      );
    },
    /** A csapat: ki van most bent (a hívás egyben jelzi, hogy én bent vagyok). */
    team: () => request<{ users: TeamMember[] }>("/crm-api/team/").then((r) => r.users ?? []),
    /** A napló, a legújabb bejegyzéssel kezdve. */
    log: (query: LogQuery = {}) => {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(query))
        if (value !== undefined && value !== "") params.set(key, String(value));
      const qs = params.toString();
      return request<{ entries: LogEntry[]; more: boolean }>(`/crm-api/log/${qs ? `?${qs}` : ""}`);
    },
    listUsers: () =>
      request<{ users: CrmUser[]; invites: CrmInvite[]; roles: RoleOption[] }>("/crm-api/users/"),
    invite: (email: string, role: string) =>
      request<InviteResult>("/crm-api/users/invite/", { method: "POST", body: { email, role } }),
    revokeInvite: (id: number) => request(`/crm-api/users/invites/${id}/`, { method: "DELETE" }),
    updateUser: (id: number, patch: { role?: string; active?: boolean }) =>
      request<CrmUser>(`/crm-api/users/${id}/`, { method: "PATCH", body: patch }),
    /** Meghívó link (bejelentkezés nélkül): kinek és milyen szerepkörrel szól. */
    inviteInfo: (token: string) =>
      request<InviteInfo>(`/crm-api/invite/${encodeURIComponent(token)}/`),
    /** A meghívott létrehozza a fiókját; utána be is van jelentkezve. */
    async acceptInvite(token: string, name: string, password: string) {
      // Friss CSRF-token (első látogatáskor még nincs).
      if (!csrfToken) await request<SessionResponse>("/crm-api/auth/me/").catch(() => null);
      const s = await request<SessionResponse>(`/crm-api/invite/${encodeURIComponent(token)}/`, {
        method: "POST",
        body: { name, password },
      });
      setAuth(fromSession(s));
    },
    /** Push értesítések: a szerver nyilvános (VAPID) kulcsa. */
    pushKey: () => request<{ publicKey: string }>("/crm-api/push/").then((r) => r.publicKey),
    /** Ez a készülék kérjen értesítést (a böngésző feliratkozása). */
    pushSubscribe: (subscription: PushSubscriptionJSON) =>
      request("/crm-api/push/", { method: "POST", body: { subscription } }),
    pushUnsubscribe: (endpoint: string) =>
      request("/crm-api/push/", { method: "DELETE", body: { endpoint } }),
    /** Próbaértesítés a saját készülékekre; hány ment ki. */
    pushTest: () =>
      request<{ sent: number }>("/crm-api/push/test/", { method: "POST" }).then((r) => r.sent),
    /** Rövid ideig érvényes letöltési link egy privát dokumentumhoz. */
    documentUrl: (publicId: string) =>
      request<{ url: string }>("/crm-api/media/document-url/", {
        method: "POST",
        body: { publicId },
      }).then((r) => r.url),
  };
}

/**
 * A backend aláírása egy Cloudinary-feltöltéshez. A `params` minden mezőjét
 * (pl. folder, timestamp) változatlanul el kell küldeni a fájllal együtt.
 */
export type UploadSignature = {
  cloudName: string;
  apiKey: string;
  signature: string;
  params: Record<string, string>;
  /** "image" (alapértelmezés) vagy "raw" (dokumentumok). */
  resourceType?: "image" | "raw";
};

export type ApiClient = ReturnType<typeof createApiClient>;

let api: ApiClient | null = null;

/**
 * Az API-kliens, ha a CRM backenddel fut (VITE_API_URL), különben null.
 * Ilyenkor bejelentkezés kell, és az adatok a backendre mentődnek.
 */
export function getApiClient(): ApiClient | null {
  if (!api && env.VITE_API_URL) api = createApiClient(env.VITE_API_URL);
  return api;
}

export class SyncError extends Error {
  constructor(public failures: ChangeResult[]) {
    super(failures.map((f) => f.error ?? f.id).join("; "));
  }
}

/**
 * Tároló-adapter az API-hoz. A mentések sorban mennek (egyszerre egy kérés);
 * gyors egymás utáni módosításoknál a legutolsó állapot megy át.
 */
export function apiAdapter(
  client: ApiClient,
  /** Mehet-e a módosítás (jogosultság); ami nem, az el sem indul. */
  allowed: (change: Change) => boolean = () => true
): StorageAdapter {
  let snapshot: Snapshot = new Map();
  let latest: CrmData | null = null;
  let running: Promise<void> | null = null;
  // Rekordverziók a szerverről; null: a backend nem ad (nincs ütközésfigyelés).
  let versions: Map<string, string | null> | null = null;
  let onConflict: ((items: ReturnType<typeof changeItem>[], messages: string[]) => void) | null =
    null;
  const key = (collection: string, id: string) => `${collection}\u0000${id}`;

  const toMap = (v: Versions | null) => {
    if (!v) return null;
    const map = new Map<string, string | null>();
    for (const [collection, ids] of Object.entries(v))
      for (const [id, version] of Object.entries(ids ?? {})) map.set(key(collection, id), version);
    return map;
  };

  async function load() {
    if (client.loadData) {
      const r = await client.loadData();
      return { collections: r.collections, versions: toMap(r.versions) };
    }
    return { collections: await client.loadCollections(), versions: null };
  }

  /** A módosítás mellé: melyik szerverváltozatot szerkesztettük (új rekord: null). */
  function withBase(change: Change): Change {
    if (!versions) return change;
    const k = key(change.collection, change.id);
    if (versions.has(k)) return { ...change, base: versions.get(k) ?? null };
    return change.op === "upsert" ? { ...change, base: null } : change;
  }

  async function flush() {
    while (latest) {
      const target = latest;
      latest = null;
      const changes = diffSnapshots(snapshot, target).filter(allowed).map(withBase);
      if (!changes.length) continue;
      const results = await client.sync(changes);
      snapshot = applyResults(snapshot, changes, results);
      const conflicts: ReturnType<typeof changeItem>[] = [];
      const messages: string[] = [];
      for (const r of results) {
        const k = key(r.collection, r.id);
        if (r.ok && "version" in r) {
          if (r.version == null) versions?.delete(k);
          else versions?.set(k, r.version);
        }
        if (!r.ok && r.conflict) {
          // A szerver változata nyer: az nem íródik felül, a helyi módosítás nem megy újra.
          const record = r.conflict.record;
          const coll = snapshot.get(r.collection) ?? new Map<string, string>();
          if (record) coll.set(r.id, JSON.stringify(record));
          else coll.delete(r.id);
          snapshot.set(r.collection, coll);
          if (record) versions?.set(k, r.conflict.version);
          else versions?.delete(k);
          conflicts.push({ collection: r.collection, id: r.id, record });
          messages.push(r.error ?? r.id);
        }
      }
      if (conflicts.length) onConflict?.(conflicts, messages);
      const failures = results.filter((r) => !r.ok && !r.conflict);
      if (failures.length) throw new SyncError(failures);
    }
  }

  return {
    async load() {
      const r = await load();
      const data = fromCollections(r.collections);
      snapshot = snapshotOf(data);
      versions = r.versions;
      return data;
    },
    markSynced(data) {
      snapshot = snapshotOf(data);
    },
    save(data) {
      latest = data;
      if (!running) {
        running = flush().finally(() => {
          running = null;
        });
      }
      return running;
    },
    onConflict(listener) {
      onConflict = listener;
    },
    async refresh(normalize, getLocal) {
      if (running || latest) return null;
      const r = await load();
      // Közben mentés indult: most kimarad, a következő frissítés behozza.
      if (running || latest) return null;
      const local = getLocal();
      const pending = diffSnapshots(snapshot, local);
      const server = normalize(fromCollections(r.collections));
      const next = r.versions;
      // A még el nem mentett helyi módosítások a régi alapverzióval mennek:
      // ha közben más is módosította, az ütközésként derül ki.
      if (next && versions) {
        for (const c of pending) {
          const k = key(c.collection, c.id);
          if (versions.has(k)) next.set(k, versions.get(k) ?? null);
          else next.delete(k);
        }
      }
      snapshot = snapshotOf(server);
      versions = next;
      return {
        data: patchCollections(server, pending.map(changeItem)),
        dirty: pending.length > 0,
      };
    },
    async clear() {
      // Szándékosan nem töröl a backendről: ott a weboldal tartalma is van.
      throw new Error("A backendes tárolás nem törölhető a CRM-ből.");
    },
  };
}
