import { BellIcon, BellOffIcon, CircleCheckIcon, SendIcon } from "lucide-react";
import { useEffect, useState } from "react";
import crmConfig from "@/crm.config";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { t, type MessageKey } from "@/src/crm/i18n";
import { getApiClient } from "@/src/crm/remote";
import { disablePush, enablePush, getPushState, refreshPush, type PushState } from "@/src/pwa/push";

const STATE_TEXT: Partial<Record<PushState, MessageKey>> = {
  unsupported: "push.unsupported",
  "ios-install": "push.iosInstall",
  denied: "push.denied",
};

/** Beállítások: push értesítés új ajánlatkérésnél, ezen a készüléken. */
export function NotificationsCard() {
  const api = getApiClient();
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; key: MessageKey } | null>(null);

  useEffect(() => {
    if (!api) return;
    void getPushState()
      .then((s) => {
        setState(s);
        if (s === "on") void refreshPush(api);
      })
      .catch(() => setState("unsupported"));
  }, [api]);

  // Csak a szerverrel futó CRM tud értesítést küldeni.
  if (!api || !crmConfig.pwa.enabled || state === null) return null;

  const run = async (action: () => Promise<PushState | void>, ok?: MessageKey) => {
    setBusy(true);
    setMessage(null);
    try {
      const next = await action();
      if (next) setState(next);
      if (ok) setMessage({ ok: true, key: ok });
    } catch {
      setMessage({ ok: false, key: "push.error" });
    } finally {
      setBusy(false);
    }
  };

  const sendTest = () =>
    run(async () => {
      const sent = await api.pushTest();
      setMessage(
        sent > 0 ? { ok: true, key: "push.testSent" } : { ok: false, key: "push.testNone" }
      );
    });

  return (
    <Card>
      <CardTitle>{t("push.title")}</CardTitle>
      <p className="text-muted-foreground text-xs">{t("push.hint")}</p>
      {state === "on" ? (
        <>
          <p className="flex items-center gap-1.5 text-sm text-emerald-700 dark:text-emerald-400">
            <CircleCheckIcon className="size-4" /> {t("push.on")}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" disabled={busy} onClick={() => void sendTest()}>
              <SendIcon /> {t("push.test")}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => void run(() => disablePush(api))}
            >
              <BellOffIcon /> {t("push.disable")}
            </Button>
          </div>
        </>
      ) : state === "off" ? (
        <div>
          <Button size="sm" disabled={busy} onClick={() => void run(() => enablePush(api))}>
            <BellIcon /> {t("push.enable")}
          </Button>
        </div>
      ) : (
        <p className="text-sm">{t(STATE_TEXT[state] ?? "push.unsupported")}</p>
      )}
      {message && (
        <p
          role="status"
          className={message.ok ? "text-sm text-emerald-600" : "text-destructive text-sm"}
        >
          {t(message.key)}
        </p>
      )}
    </Card>
  );
}
