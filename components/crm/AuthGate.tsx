/*
 * Bejelentkezés backendes módban (VITE_API_URL). Böngészős tárolásnál
 * (nincs API) egyszerűen átengedi a tartalmat.
 */
import {
  useEffect,
  useId,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { usePageContext } from "vike-react/usePageContext";
import crmConfig from "@/crm.config";
import { Avatar } from "./Avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { accentButton } from "./Page";
import { roleLabel, t } from "@/src/crm/i18n";
import { ApiError, type ApiClient, type AuthState, type InviteInfo } from "@/src/crm/remote";
import { getApiClient, useCrm } from "@/src/crm/store";
import { disablePush } from "@/src/pwa/push";

const noop = () => () => {};
const checking: AuthState = { status: "checking" };

export function useAuth(): AuthState | null {
  const client = getApiClient();
  const state = useSyncExternalStore(
    client?.subscribeAuth ?? noop,
    client?.getAuth ?? (() => checking),
    () => checking
  );
  return client ? state : null;
}

export function AuthGate({ children }: { children: ReactNode }) {
  const client = getApiClient();
  const auth = useAuth();
  const { urlPathname, urlParsed } = usePageContext();
  const inviting = urlPathname === "/invite";

  // A kiemelőszín már a bejelentkezés és a meghívó oldalán is kell.
  useLayoutEffect(() => {
    document.documentElement.style.setProperty("--crm-accent", crmConfig.brand.accentColor);
  }, []);

  useEffect(() => {
    if (client && !inviting && client.getAuth().status === "checking") void client.checkSession();
  }, [client, inviting]);

  if (!client || !auth) return <>{children}</>;
  // Meghívó link: bejelentkezés nélkül is megnyílik.
  if (inviting) return <InviteForm client={client} token={urlParsed.search.token ?? ""} />;
  if (auth.status === "checking") return <Centered>{t("auth.checking")}</Centered>;
  if (auth.status === "anonymous") return <LoginForm client={client} error={auth.error} />;
  return <DataGate>{children}</DataGate>;
}

/** A store csak bejelentkezés után tölt; betöltési hibánál újrapróbálható. */
function DataGate({ children }: { children: ReactNode }) {
  const { status } = useCrm();
  if (status === "loading") return <Centered>{t("common.loading")}</Centered>;
  if (status === "error") {
    return (
      <Centered>
        <p>{t("auth.loadError")}</p>
        <Button variant="outline" onClick={() => window.location.reload()}>
          {t("auth.retry")}
        </Button>
      </Centered>
    );
  }
  return <>{children}</>;
}

function Centered({ children }: { children: ReactNode }) {
  return (
    <div className="text-muted-foreground flex min-h-screen flex-col items-center justify-center gap-3 p-4 text-sm">
      {children}
    </div>
  );
}

function LoginForm({ client, error }: { client: ApiClient; error?: string }) {
  const id = useId();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const message =
    error === "invalid"
      ? t("auth.invalid")
      : error === "network"
        ? t("auth.network")
        : error === "expired"
          ? t("auth.expired")
          : null;

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-sm gap-5 p-6">
        <div className="flex flex-col gap-1">
          <p className="text-muted-foreground text-sm">{crmConfig.brand.name}</p>
          <h1 className="text-xl font-semibold tracking-tight">{t("auth.title")}</h1>
        </div>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            setBusy(true);
            void client.login(username.trim(), password).finally(() => {
              setBusy(false);
              setPassword("");
            });
          }}
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${id}-user`}>{t("auth.username")}</Label>
            <Input
              id={`${id}-user`}
              autoComplete="username"
              autoFocus
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${id}-pass`}>{t("auth.password")}</Label>
            <Input
              id={`${id}-pass`}
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          {message && (
            <p role="alert" className="text-destructive text-sm">
              {message}
            </p>
          )}
          <Button type="submit" className={accentButton} disabled={busy}>
            {t("auth.submit")}
          </Button>
        </form>
      </Card>
    </div>
  );
}

/** Kijelentkezés gomb (csak backendes módban jelenik meg). */
export function LogoutButton() {
  const auth = useAuth();
  if (!auth || auth.status !== "authenticated") return null;
  return (
    <Button
      variant="ghost"
      size="sm"
      title={auth.user.name || auth.user.username}
      onClick={() => {
        const client = getApiClient();
        if (!client) return;
        // A következő felhasználó ne kapja ennek a fióknak az értesítéseit.
        void disablePush(client)
          .catch(() => null)
          .then(() => client.logout())
          .then(() => window.location.reload());
      }}
    >
      {t("auth.logout")}
    </Button>
  );
}

/** Ki van bejelentkezve: név és szerepkör (a Beállítások → Profilom oldalra visz). */
export function UserBadge() {
  const auth = useAuth();
  if (!auth || auth.status !== "authenticated") return null;
  const { user } = auth;
  const role = user.permissions?.role;
  return (
    <a
      href="/settings#profile"
      className="hover:bg-muted/60 flex min-w-0 items-center gap-2.5 rounded-lg px-1.5 py-1 leading-tight"
      title={t("users.profile")}
    >
      <Avatar name={user.name || user.username} src={user.avatar} online />
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-sm font-medium">{user.name || user.username}</span>
        {role && <span className="text-muted-foreground truncate text-xs">{roleLabel(role)}</span>}
      </span>
    </a>
  );
}

/** A meghívó link oldala: a meghívott megadja a nevét és a jelszavát. */
function InviteForm({ client, token }: { client: ApiClient; token: string }) {
  const id = useId();
  const [info, setInfo] = useState<InviteInfo | "loading" | "error">(
    token ? "loading" : { valid: false }
  );
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    client
      .inviteInfo(token)
      .then(setInfo)
      .catch(() => setInfo("error"));
  }, [client, token]);

  const submit = async () => {
    if (password !== again) {
      setError(t("users.passwordMismatch"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await client.acceptInvite(token, name.trim(), password);
      window.location.replace("/");
    } catch (err) {
      setError(err instanceof ApiError && err.status === 400 ? err.message : t("auth.network"));
      setBusy(false);
    }
  };

  let body: ReactNode;
  if (info === "loading")
    body = <p className="text-muted-foreground text-sm">{t("common.loading")}</p>;
  else if (info === "error") body = <p className="text-destructive text-sm">{t("auth.network")}</p>;
  else if (!info.valid) body = <p className="text-sm">{t("users.inviteInvalid")}</p>;
  else
    body = (
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <p className="text-sm">
          {t("users.inviteFor")} <strong>{info.email}</strong> ·{" "}
          {roleLabel(info.role, info.roleLabel)}
        </p>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-name`}>{t("users.name")}</Label>
          <Input
            id={`${id}-name`}
            autoComplete="name"
            autoFocus
            required
            maxLength={150}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-pass`}>{t("auth.password")}</Label>
          <Input
            id={`${id}-pass`}
            type="password"
            autoComplete="new-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-again`}>{t("users.passwordAgain")}</Label>
          <Input
            id={`${id}-again`}
            type="password"
            autoComplete="new-password"
            required
            value={again}
            onChange={(e) => setAgain(e.target.value)}
          />
        </div>
        <p className="text-muted-foreground text-xs">{t("users.signInHint")}</p>
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
        <Button type="submit" className={accentButton} disabled={busy}>
          {t("users.createAccount")}
        </Button>
      </form>
    );

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-sm gap-5 p-6">
        <div className="flex flex-col gap-1">
          <p className="text-muted-foreground text-sm">{crmConfig.brand.name}</p>
          <h1 className="text-xl font-semibold tracking-tight">{t("users.inviteTitle")}</h1>
        </div>
        {body}
      </Card>
    </div>
  );
}
