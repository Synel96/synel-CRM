import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { useAuth } from "./AuthGate";
import { roleLabel, t } from "@/src/crm/i18n";
import { getApiClient } from "@/src/crm/remote";

/** Beállítások: a bejelentkezett felhasználó adatai, a neve szerkeszthető. */
export function ProfileCard() {
  const auth = useAuth();
  const id = useId();
  const user = auth?.status === "authenticated" ? auth.user : null;
  const [name, setName] = useState(user?.name ?? "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  if (!user) return null;

  const save = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await getApiClient()?.updateProfile(name.trim());
      setMessage({ ok: true, text: t("users.saved") });
    } catch {
      setMessage({ ok: false, text: t("users.error") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card id="profile">
      <CardTitle>{t("users.profile")}</CardTitle>
      <p className="text-muted-foreground text-xs">{t("users.profileHint")}</p>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-name`}>{t("users.name")}</Label>
          <div className="flex gap-2">
            <Input
              id={`${id}-name`}
              autoComplete="name"
              required
              maxLength={150}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Button type="submit" variant="outline" disabled={busy || !name.trim()}>
              {t("users.save")}
            </Button>
          </div>
        </div>
        <dl className="grid grid-cols-[9rem_1fr] gap-x-3 gap-y-1.5 text-sm">
          <dt className="text-muted-foreground">{t("users.username")}</dt>
          <dd className="min-w-0 truncate">{user.username}</dd>
          {user.permissions && (
            <>
              <dt className="text-muted-foreground">{t("users.role")}</dt>
              <dd>{roleLabel(user.permissions.role)}</dd>
            </>
          )}
        </dl>
        {message && (
          <p
            role="status"
            className={message.ok ? "text-sm text-emerald-600" : "text-destructive text-sm"}
          >
            {message.text}
          </p>
        )}
      </form>
    </Card>
  );
}
