/*
 * Bejelentkezés backendes módban (VITE_API_URL). Böngészős tárolásnál
 * (nincs API) egyszerűen átengedi a tartalmat.
 */
import { useEffect, useId, useState, useSyncExternalStore, type ReactNode } from "react";
import crmConfig from "@/crm.config";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { accentButton } from "./Page";
import { t } from "@/src/crm/i18n";
import type { ApiClient, AuthState } from "@/src/crm/remote";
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

  useEffect(() => {
    if (client && client.getAuth().status === "checking") void client.checkSession();
  }, [client]);

  if (!client || !auth) return <>{children}</>;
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
