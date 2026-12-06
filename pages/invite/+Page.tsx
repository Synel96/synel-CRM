import { t } from "@/src/crm/i18n";

/*
 * A meghívó link oldala (/invite?token=…). Backendes módban az AuthGate
 * jeleníti meg a regisztrációs űrlapot; ez csak böngészős módban látszik.
 */
export default function Page() {
  return <p className="text-muted-foreground">{t("users.inviteLocal")}</p>;
}
