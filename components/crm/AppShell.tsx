import { MenuIcon } from "lucide-react";
import { useLayoutEffect, useState, type ReactNode } from "react";
import { usePageContext } from "vike-react/usePageContext";
import logoUrl from "@/assets/logo.svg";
import crmConfig from "@/crm.config";
import { Button } from "@/components/ui/button";
import {
  PushDrawer,
  PushDrawerBody,
  PushDrawerClose,
  PushDrawerContent,
  PushDrawerTitle,
  PushDrawerTrigger,
} from "@/components/ui/push-drawer";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Avatar } from "./Avatar";
import { LogoutButton, useAuth, UserBadge } from "./AuthGate";
import { InstallButton } from "./InstallButton";
import { cn } from "@/lib/utils";
import { activeAddons } from "@/src/crm/addon-registry";
import { t } from "@/src/crm/i18n";
import { buildNav } from "@/src/crm/nav";
import { can, PageAreaContext, pathArea, usePermissions } from "@/src/crm/permissions";
import { getApiClient } from "@/src/crm/remote";
import { useAutoRefresh, useCrm } from "@/src/crm/store";
import { othersOnline, useTeam, useTeamPresence } from "@/src/crm/team";

function NavLinks({ onNavigate }: { onNavigate?: boolean }) {
  const { urlPathname } = usePageContext();
  const isActive = (href: string) =>
    href === "/" ? urlPathname === "/" : urlPathname.startsWith(href);
  const permissions = usePermissions();

  return (
    <nav className="flex flex-col gap-5" aria-label={t("nav.menu")}>
      {buildNav(crmConfig, activeAddons(), permissions, !!getApiClient()).map((section) => (
        <div key={section.id} className="flex flex-col gap-0.5">
          {section.title && (
            <p
              id={`nav-${section.id}${onNavigate ? "-m" : ""}`}
              className="text-muted-foreground/80 px-2.5 pb-1.5 text-[11px] font-semibold tracking-[0.08em] uppercase"
            >
              {section.title}
            </p>
          )}
          <ul
            className="flex flex-col gap-0.5"
            aria-labelledby={
              section.title ? `nav-${section.id}${onNavigate ? "-m" : ""}` : undefined
            }
          >
            {section.items.map(({ href, label, icon: Icon }) => {
              const link = (
                <a
                  href={href}
                  aria-current={isActive(href) ? "page" : undefined}
                  className={cn(
                    "group flex items-center gap-2.5 rounded-lg px-2.5 py-[7px] text-sm transition-all",
                    isActive(href)
                      ? "bg-card text-foreground font-medium shadow-(--shadow-card) ring-1 ring-black/5 dark:bg-white/8 dark:ring-white/8"
                      : "text-muted-foreground hover:text-foreground hover:bg-black/4 dark:hover:bg-white/5"
                  )}
                >
                  <Icon
                    className={cn(
                      "size-4 transition-colors",
                      isActive(href) ? "text-(--crm-accent)" : "group-hover:text-foreground"
                    )}
                  />
                  {label}
                </a>
              );
              return (
                <li key={href}>
                  {onNavigate ? <PushDrawerClose asChild>{link}</PushDrawerClose> : link}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function Brand() {
  const { wordmark, name } = crmConfig.brand;
  if (wordmark) {
    return (
      <a href="/" aria-label={name} className="flex items-center px-1">
        <img
          src={wordmark.light}
          alt={name}
          className={cn("h-7 w-auto max-w-full", wordmark.dark && "dark:hidden")}
        />
        {wordmark.dark && (
          <img src={wordmark.dark} alt={name} className="hidden h-7 w-auto max-w-full dark:block" />
        )}
      </a>
    );
  }
  return (
    <a href="/" className="flex items-center gap-2.5 px-1 text-[15px] font-semibold tracking-tight">
      {crmConfig.brand.showLogo ? (
        // A logó az assets/logo.svg (favicon és betöltőképernyő is) – ügyfelenként cserélhető.
        <img
          src={logoUrl}
          alt=""
          aria-hidden
          className="size-8 rounded-lg shadow-(--shadow-card)"
        />
      ) : (
        <span className="flex size-8 items-center justify-center rounded-lg bg-(--crm-accent) text-sm text-white shadow-(--shadow-card)">
          {crmConfig.brand.name.slice(0, 1)}
        </span>
      )}
      <span className="crm-brand-name">{crmConfig.brand.name}</span>
    </a>
  );
}

/** Kik vannak most bent rajtam kívül (backendes módban). */
function TeamOnline() {
  const team = useTeam();
  if (!getApiClient() || team.length < 2) return null;
  const online = othersOnline(team);
  const shown = online.slice(0, 6);
  return (
    <div className="flex flex-col gap-1.5 px-1.5">
      <p className="text-muted-foreground/80 text-[11px] font-semibold tracking-[0.08em] uppercase">
        {t("team.onlineNow")}
      </p>
      {online.length === 0 ? (
        <p className="text-muted-foreground text-xs">{t("team.onlyYou")}</p>
      ) : (
        <ul className="flex flex-wrap items-center gap-1.5">
          {shown.map((m) => (
            <li key={m.id} title={m.name}>
              <Avatar name={m.name} src={m.avatar} online />
              <span className="sr-only">{m.name}</span>
            </li>
          ))}
          {online.length > shown.length && (
            <li className="text-muted-foreground text-xs">+{online.length - shown.length}</li>
          )}
        </ul>
      )}
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const { urlPathname } = usePageContext();
  const [menuPathname, setMenuPathname] = useState(urlPathname);
  if (menuPathname !== urlPathname) {
    setMenuPathname(urlPathname);
    setMenuOpen(false);
  }
  const { error, notice, store } = useCrm();
  const permissions = usePermissions();
  const pageArea = pathArea(urlPathname, activeAddons());
  const allowed =
    urlPathname === "/log" || urlPathname.startsWith("/log/")
      ? !!permissions.log
      : !pageArea || can(permissions, pageArea, "read");
  const auth = useAuth();
  useTeamPresence(auth?.status === "authenticated");
  useAutoRefresh(auth?.status === "authenticated");

  // A kiemelőszín a dokumentum gyökerén él, hogy a portálon renderelt
  // elemek (Sheet, Dialog, mobilmenü) is lássák.
  useLayoutEffect(() => {
    document.documentElement.style.setProperty("--crm-accent", crmConfig.brand.accentColor);
  }, []);

  return (
    <div className="flex min-h-screen">
      <a href="#page-content" className="skip-link">
        Skip to content
      </a>

      {/* Asztali oldalsáv */}
      <aside className="bg-sidebar sticky top-0 hidden h-screen w-64 shrink-0 flex-col gap-7 overflow-y-auto border-r px-3 py-5 md:flex">
        <Brand />
        <NavLinks />
        <div className="mt-auto flex flex-col gap-3 border-t px-1 pt-4">
          <TeamOnline />
          <UserBadge />
          <div className="flex items-center justify-between gap-1">
            <span className="text-muted-foreground truncate text-xs">{crmConfig.brand.name}</span>
            <div className="flex items-center gap-1">
              <InstallButton compact />
              <LogoutButton />
              <ThemeToggle />
            </div>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobil fejléc */}
        <header className="bg-background/80 sticky top-0 z-30 flex h-14 items-center justify-between border-b px-4 backdrop-blur md:hidden">
          <Brand />
          <div className="flex items-center gap-1">
            <InstallButton compact />
            <ThemeToggle />
            <PushDrawer open={menuOpen} onOpenChange={setMenuOpen}>
              <PushDrawerTrigger asChild>
                <Button variant="ghost" size="icon" aria-label={t("nav.menu")}>
                  <MenuIcon className="size-5" />
                </Button>
              </PushDrawerTrigger>
              <PushDrawerContent
                open={menuOpen}
                closeLabel={t("common.cancel")}
                aria-describedby={undefined}
                className="bg-sidebar"
              >
                <PushDrawerTitle className="sr-only">{t("nav.menu")}</PushDrawerTitle>
                <div className="mt-12 px-3">
                  <NavLinks onNavigate />
                  <div className="mt-6 border-t pt-4">
                    <TeamOnline />
                  </div>
                  <div className="mt-4 flex items-center justify-between gap-2 border-t pt-4">
                    <UserBadge />
                    <LogoutButton />
                  </div>
                </div>
              </PushDrawerContent>
            </PushDrawer>
          </div>
        </header>

        <PushDrawerBody open={menuOpen} className="flex flex-1 flex-col">
          {notice && (
            <div
              role="status"
              className="flex items-start justify-between gap-3 bg-amber-500/15 px-4 py-2 text-sm text-amber-800 dark:text-amber-200"
            >
              <span>{notice}</span>
              <button
                type="button"
                onClick={() => store.dismissNotice()}
                className="shrink-0 underline-offset-2 hover:underline"
              >
                {t("common.dismiss")}
              </button>
            </div>
          )}
          {error && (
            <div role="alert" className="bg-destructive/10 text-destructive px-4 py-2 text-sm">
              {store.remote ? `${t("common.saveErrorRemote")} ${error}` : t("common.saveError")}
            </div>
          )}
          <main
            id="page-content"
            className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 md:px-10 md:py-9"
          >
            <PageAreaContext.Provider value={pageArea ?? "business"}>
              {allowed ? (
                children
              ) : (
                <p role="alert" className="text-muted-foreground">
                  {t("users.noAccess")}
                </p>
              )}
            </PageAreaContext.Provider>
          </main>
        </PushDrawerBody>
      </div>
    </div>
  );
}
