import { ArrowLeftIcon } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import crmConfig from "@/crm.config";
import { cn } from "@/lib/utils";
import { t } from "@/src/crm/i18n";
import { useCrm } from "@/src/crm/store";

type Props = {
  /** Vissza a listára (pl. "/contacts"). */
  backHref: string;
  backLabel: string;
  title: string;
  /** A cím alatti sor (pl. cím, cég, státusz-jelvények). */
  meta?: ReactNode;
  /** Gombok a fejlécben (pl. Hívás, E-mail, Szerkesztés). */
  actions?: ReactNode;
  /** Jobb oldali hasáb széles képernyőn (pl. fotók, összesítők). */
  aside?: ReactNode;
  /** A rekord nem található (törölték, vagy rossz link). */
  missing?: boolean;
  children?: ReactNode;
};

/**
 * Egy rekord részletező oldala: vissza-link, cím, akciógombok, alatta a
 * tartalom (és széles képernyőn egy oldalsó hasáb). A szerkesztés modalban nyílik.
 */
export function DetailLayout({
  backHref,
  backLabel,
  title,
  meta,
  actions,
  aside,
  missing,
  children,
}: Props) {
  const { status } = useCrm();
  const shownTitle = missing ? t("detail.notFound") : title;

  useEffect(() => {
    document.title = `${shownTitle} | ${crmConfig.brand.name}`;
  }, [shownTitle]);

  return (
    <div className="flex flex-col gap-5 md:gap-6">
      <a
        href={backHref}
        className="text-muted-foreground hover:text-foreground flex w-fit items-center gap-1.5 text-sm"
      >
        <ArrowLeftIcon className="size-4" /> {backLabel}
      </a>
      {status === "loading" ? (
        <p className="text-muted-foreground">{t("common.loading")}</p>
      ) : missing ? (
        <div className="flex flex-col gap-2">
          <h1 className="text-[1.75rem] leading-tight font-semibold tracking-tight">
            {shownTitle}
          </h1>
          <p className="text-muted-foreground">{t("detail.notFoundHint")}</p>
        </div>
      ) : (
        <>
          <header className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-1.5">
              <h1 className="text-[1.75rem] leading-tight font-semibold tracking-tight break-words">
                {title}
              </h1>
              {meta && (
                <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-sm">
                  {meta}
                </div>
              )}
            </div>
            {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
          </header>
          <div
            className={cn(
              "grid gap-5",
              aside && "lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start"
            )}
          >
            <div className="bg-card flex min-w-0 flex-col gap-6 rounded-2xl border p-4 shadow-(--shadow-card) sm:p-6">
              {children}
            </div>
            {aside && <aside className="flex min-w-0 flex-col gap-5">{aside}</aside>}
          </div>
        </>
      )}
    </div>
  );
}

/** Kártya az oldalsó hasábba. */
export function AsideCard({ children }: { children: ReactNode }) {
  return (
    <div className="bg-card flex flex-col gap-3 rounded-2xl border p-4 shadow-(--shadow-card) [&>section]:border-t-0 [&>section]:pt-0">
      {children}
    </div>
  );
}
