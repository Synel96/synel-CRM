import { MailIcon, PhoneIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { mailHref, telHref } from "@/src/crm/contactLinks";
import { t } from "@/src/crm/i18n";
import { cn } from "@/lib/utils";

type Props = {
  phone?: string | null;
  email?: string | null;
  /** Csak ikon (listasorban); alapból felirattal (áttekintő nézetben). */
  compact?: boolean;
  className?: string;
};

/**
 * Hívás és e-mail gomb – csak az jelenik meg, amihez van adat. Mobilon a
 * hívás közvetlenül tárcsáz, az e-mail a levelezőt nyitja meg.
 */
export function ContactActions({ phone, email, compact, className }: Props) {
  const tel = telHref(phone);
  const mail = mailHref(email);
  if (!tel && !mail) return null;
  const callLabel = `${t("contact.call")}: ${phone}`;
  const mailLabel = `${t("contact.email")}: ${email}`;
  return (
    <span className={cn("flex items-center gap-1.5", className)}>
      {tel && (
        <Button
          asChild
          variant={compact ? "ghost" : "outline"}
          size={compact ? "icon" : "sm"}
          className={compact ? "size-8" : undefined}
        >
          <a href={tel} title={callLabel} aria-label={callLabel}>
            <PhoneIcon />
            {!compact && t("contact.call")}
          </a>
        </Button>
      )}
      {mail && (
        <Button
          asChild
          variant={compact ? "ghost" : "outline"}
          size={compact ? "icon" : "sm"}
          className={compact ? "size-8" : undefined}
        >
          <a href={mail} title={mailLabel} aria-label={mailLabel}>
            <MailIcon />
            {!compact && t("contact.email")}
          </a>
        </Button>
      )}
    </span>
  );
}
