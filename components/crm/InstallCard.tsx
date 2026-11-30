import { CircleCheckIcon } from "lucide-react";
import { useEffect } from "react";
import crmConfig from "@/crm.config";
import { Card, CardTitle } from "@/components/ui/card";
import { t } from "@/src/crm/i18n";
import { startPwa, useInstall } from "@/src/pwa/client";
import { InstallButton } from "./InstallButton";

/** Beállítások: a telepíthető alkalmazás állapota és útmutató. */
export function InstallCard() {
  useEffect(startPwa, []);
  const { state } = useInstall();
  if (!crmConfig.pwa.enabled) return null;
  return (
    <Card>
      <CardTitle>{t("pwa.title")}</CardTitle>
      <p className="text-muted-foreground text-xs">{t("pwa.hint")}</p>
      {state === "installed" ? (
        <p className="flex items-center gap-1.5 text-sm text-emerald-700 dark:text-emerald-400">
          <CircleCheckIcon className="size-4" /> {t("pwa.installed")}
        </p>
      ) : state === "available" ? (
        <InstallButton />
      ) : (
        <p className="text-sm">{t(state === "ios" ? "pwa.ios" : "pwa.unavailable")}</p>
      )}
    </Card>
  );
}
