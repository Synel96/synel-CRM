import { CopyIcon, MailPlusIcon, XIcon } from "lucide-react";
import { useCallback, useEffect, useId, useState } from "react";
import { Avatar } from "./Avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input, Label, NativeSelect } from "@/components/ui/input";
import { useAuth } from "./AuthGate";
import { formatDate, formatDateTime, roleLabel, t } from "@/src/crm/i18n";
import { usePermissions } from "@/src/crm/permissions";
import { useTeam } from "@/src/crm/team";
import {
  ApiError,
  getApiClient,
  type CrmInvite,
  type CrmUser,
  type InviteResult,
  type RoleOption,
} from "@/src/crm/remote";

type Data = { users: CrmUser[]; invites: CrmInvite[]; roles: RoleOption[] };

/**
 * Beállítások (csak admin): a CRM felhasználói, szerepkörük, meghívás
 * e-mailben. Regisztráció nincs; a szerepköröket a backend adja.
 */
export function UsersCard() {
  const api = getApiClient();
  const permissions = usePermissions();
  const auth = useAuth();
  const me = auth?.status === "authenticated" ? auth.user.username : null;
  const id = useId();
  const online = new Set(
    useTeam()
      .filter((m) => m.online)
      .map((m) => m.id)
  );
  const [data, setData] = useState<Data | null>(null);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("employee");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<InviteResult | null>(null);
  const [copied, setCopied] = useState(false);

  const apply = useCallback((next: Data) => {
    setData(next);
    // A kiválasztott szerepkör maradjon, ha a backend továbbra is kínálja.
    setRole((r) =>
      next.roles.some((x) => x.id === r)
        ? r
        : (next.roles.find((x) => x.id !== "admin")?.id ?? "admin")
    );
  }, []);
  const reload = useCallback(
    () => api?.listUsers().then(apply, () => setError(t("users.error"))),
    [api, apply]
  );

  useEffect(() => {
    if (!permissions.users) return;
    let alive = true;
    void api?.listUsers().then(
      (next) => alive && apply(next),
      () => alive && setError(t("users.error"))
    );
    return () => {
      alive = false;
    };
  }, [api, apply, permissions.users]);

  if (!api || !permissions.users) return null;

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      await reload();
    } catch (err) {
      setError(err instanceof ApiError && err.status === 400 ? err.message : t("users.error"));
    } finally {
      setBusy(false);
    }
  };

  const invite = () =>
    run(async () => {
      const result = await api.invite(email.trim(), role);
      setSent(result);
      setCopied(false);
      setEmail("");
    });

  const label = (r: string) => roleLabel(r, data?.roles.find((x) => x.id === r)?.label);

  return (
    <Card className="lg:col-span-2">
      <CardTitle>{t("users.title")}</CardTitle>
      <p className="text-muted-foreground text-xs">{t("users.hint")}</p>

      <form
        className="grid gap-2 sm:grid-cols-[1fr_12rem_auto] sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          void invite();
        }}
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-email`}>{t("users.inviteEmail")}</Label>
          <Input
            id={`${id}-email`}
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-role`}>{t("users.role")}</Label>
          <NativeSelect id={`${id}-role`} value={role} onChange={(e) => setRole(e.target.value)}>
            {(data?.roles ?? []).map((r) => (
              <option key={r.id} value={r.id}>
                {label(r.id)}
              </option>
            ))}
          </NativeSelect>
        </div>
        <Button type="submit" disabled={busy || !data}>
          <MailPlusIcon /> {t("users.invite")}
        </Button>
      </form>

      {sent && (
        <div role="status" className="bg-muted/50 flex flex-col gap-2 rounded-lg p-3 text-sm">
          {sent.emailSent ? (
            <p className="text-emerald-700 dark:text-emerald-400">
              {t("users.inviteSent")} ({sent.email})
            </p>
          ) : (
            <>
              <p>{t("users.inviteNotSent")}</p>
              <div className="flex gap-2">
                <Input readOnly value={sent.link} onFocus={(e) => e.target.select()} />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    void navigator.clipboard?.writeText(sent.link).then(() => setCopied(true))
                  }
                >
                  <CopyIcon /> {copied ? t("users.copied") : t("users.copy")}
                </Button>
              </div>
            </>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}

      {data && (
        <ul className="divide-y">
          {data.users.map((u) => {
            const self = u.username === me;
            const locked = self || u.owner;
            return (
              <li key={u.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2.5">
                <Avatar
                  name={u.name || u.username}
                  src={u.avatar}
                  online={self || u.online || online.has(u.id)}
                />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                    <span className="truncate">{u.name || u.username}</span>
                    {self && <Badge variant="outline">{t("users.you")}</Badge>}
                    {u.owner && <Badge variant="outline">{t("users.owner")}</Badge>}
                    {!u.active && <Badge variant="outline">{t("users.inactive")}</Badge>}
                  </p>
                  <p className="text-muted-foreground truncate text-xs">
                    {u.email || u.username} ·{" "}
                    {self || u.online || online.has(u.id)
                      ? t("users.online")
                      : u.lastLogin
                        ? `${t("users.lastLogin")}: ${formatDateTime(u.lastLogin)}`
                        : t("users.never")}
                  </p>
                </div>
                {locked ? (
                  <span className="text-muted-foreground text-sm">{label(u.role)}</span>
                ) : (
                  <>
                    <NativeSelect
                      aria-label={`${t("users.role")}: ${u.name || u.username}`}
                      value={u.role}
                      disabled={busy}
                      className="h-8 w-48 text-sm"
                      onChange={(e) =>
                        void run(() => api.updateUser(u.id, { role: e.target.value }))
                      }
                    >
                      {(data.roles.some((r) => r.id === u.role)
                        ? data.roles
                        : [...data.roles, { id: u.role, label: u.role }]
                      ).map((r) => (
                        <option key={r.id} value={r.id}>
                          {label(r.id)}
                        </option>
                      ))}
                    </NativeSelect>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      onClick={() => {
                        if (u.active && !window.confirm(t("users.confirmDeactivate"))) return;
                        void run(() => api.updateUser(u.id, { active: !u.active }));
                      }}
                    >
                      {u.active ? t("users.deactivate") : t("users.activate")}
                    </Button>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {data && data.invites.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <p className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
            {t("users.pending")}
          </p>
          <ul className="divide-y">
            {data.invites.map((i) => (
              <li key={i.id} className="flex items-center gap-3 py-2 text-sm">
                <span className="min-w-0 flex-1 truncate">{i.email}</span>
                <span className="text-muted-foreground hidden text-xs sm:inline">
                  {label(i.role)} · {t("users.expires")} {formatDate(i.expiresAt)}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() => void run(() => api.revokeInvite(i.id))}
                >
                  <XIcon /> {t("users.revoke")}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
