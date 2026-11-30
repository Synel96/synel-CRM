import { DownloadIcon } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { t } from "@/src/crm/i18n";
import { startPwa, useInstall } from "@/src/pwa/client";

/** „Telepítés” gomb: csak akkor látszik, ha a böngésző felajánlja a telepítést. */
export function InstallButton({ compact }: { compact?: boolean }) {
  useEffect(startPwa, []);
  const { state, install } = useInstall();
  if (state !== "available") return null;
  return compact ? (
    <Button
      variant="ghost"
      size="icon"
      aria-label={t("pwa.installApp")}
      title={t("pwa.installApp")}
      onClick={() => void install()}
    >
      <DownloadIcon className="size-4" />
    </Button>
  ) : (
    <Button variant="outline" size="sm" onClick={() => void install()}>
      <DownloadIcon /> {t("pwa.installApp")}
    </Button>
  );
}
