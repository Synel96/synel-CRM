import { HistoryIcon } from "lucide-react";
import { useCallback, useEffect, useId, useState } from "react";
import crmConfig from "@/crm.config";
import { Avatar } from "@/components/crm/Avatar";
import { CrmPage } from "@/components/crm/Page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label, NativeSelect } from "@/components/ui/input";
import { activeAddons } from "@/src/crm/addon-registry";
import { formatDate, t, type MessageKey } from "@/src/crm/i18n";
import { collectionLabel, entryHref, fieldLabels, groupByDay } from "@/src/crm/log";
import { relatedLabel } from "@/src/crm/related";
import { getApiClient, type LogAction, type LogEntry } from "@/src/crm/remote";
import { useCrm } from "@/src/crm/store";
import { useTeam } from "@/src/crm/team";

const ACTIONS: { id: LogAction; label: MessageKey }[] = [
  { id: "create", label: "log.filterCreate" },
  { id: "update", label: "log.filterUpdate" },
  { id: "delete", label: "log.filterDelete" },
  { id: "comment", label: "log.filterComment" },
  { id: "login", label: "log.filterLogin" },
];

const ACTION_TONE: Record<LogAction, string> = {
  create: "text-emerald-600 dark:text-emerald-400",
  update: "text-sky-600 dark:text-sky-400",
  delete: "text-destructive",
  comment: "text-amber-600 dark:text-amber-400",
  login: "text-muted-foreground",
};

const timeFmt = new Intl.DateTimeFormat(crmConfig.locale, { hour: "2-digit", minute: "2-digit" });

function dayLabel(day: string) {
  const today = new Date();
  const key = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  if (day === key(today)) return t("log.today");
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (day === key(yesterday)) return t("log.yesterday");
  return formatDate(day);
}

type State = { entries: LogEntry[]; more: boolean; loading: boolean; error: boolean };

export default function Page() {
  const id = useId();
  const team = useTeam();
  const api = getApiClient();
  const [user, setUser] = useState("");
  const [action, setAction] = useState<"" | LogAction>("");
  const [state, setState] = useState<State>({
    entries: [],
    more: false,
    loading: !!api,
    error: false,
  });

  const load = useCallback(
    async (before?: number) => {
      if (!api) return;
      const page = await api.log({
        before,
        user: user ? Number(user) : undefined,
        action: action || undefined,
      });
      return page;
    },
    [api, user, action]
  );

  useEffect(() => {
    let alive = true;
    load()
      .then((page) => {
        if (alive && page)
          setState({ entries: page.entries, more: page.more, loading: false, error: false });
      })
      .catch(() => alive && setState((s) => ({ ...s, loading: false, error: true })));
    return () => {
      alive = false;
    };
  }, [load]);

  const loadMore = () => {
    setState((s) => ({ ...s, loading: true }));
    load(state.entries.at(-1)?.id)
      .then(
        (page) =>
          page &&
          setState((s) => ({
            entries: [...s.entries, ...page.entries],
            more: page.more,
            loading: false,
            error: false,
          }))
      )
      .catch(() => setState((s) => ({ ...s, loading: false, error: true })));
  };

  const changeFilter = (apply: () => void) => {
    setState((s) => ({ ...s, loading: true }));
    apply();
  };

  return (
    <CrmPage title={t("log.title")}>
      <p className="text-muted-foreground -mt-3 text-sm">{t("log.hint")}</p>
      {!api ? (
        <p className="text-muted-foreground">{t("log.local")}</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`${id}-user`} className="sr-only">
                {t("users.title")}
              </Label>
              <NativeSelect
                id={`${id}-user`}
                value={user}
                onChange={(e) => changeFilter(() => setUser(e.target.value))}
                className="w-52"
              >
                <option value="">{t("log.allUsers")}</option>
                {team.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`${id}-action`} className="sr-only">
                {t("log.allActions")}
              </Label>
              <NativeSelect
                id={`${id}-action`}
                value={action}
                onChange={(e) => changeFilter(() => setAction(e.target.value as "" | LogAction))}
                className="w-60"
              >
                <option value="">{t("log.allActions")}</option>
                {ACTIONS.map((a) => (
                  <option key={a.id} value={a.id}>
                    {t(a.label)}
                  </option>
                ))}
              </NativeSelect>
            </div>
          </div>

          {state.error && (
            <p role="alert" className="text-destructive text-sm">
              {t("log.error")}
            </p>
          )}
          {!state.loading && !state.error && state.entries.length === 0 && (
            <Card className="text-muted-foreground flex flex-row items-center gap-3 text-sm">
              <HistoryIcon className="size-4" /> {t("log.empty")}
            </Card>
          )}

          {groupByDay(state.entries).map((group) => (
            <section key={group.day} className="flex flex-col gap-2">
              <h2 className="text-muted-foreground/80 text-[11px] font-semibold tracking-[0.08em] uppercase">
                {dayLabel(group.day)}
              </h2>
              <Card className="gap-0 p-0">
                <ol className="divide-y">
                  {group.entries.map((entry) => (
                    <LogRow key={entry.id} entry={entry} />
                  ))}
                </ol>
              </Card>
            </section>
          ))}

          {state.loading && <p className="text-muted-foreground text-sm">{t("common.loading")}</p>}
          {state.more && !state.loading && (
            <Button variant="outline" className="self-start" onClick={loadMore}>
              {t("log.more")}
            </Button>
          )}
        </>
      )}
    </CrmPage>
  );
}

function LogRow({ entry }: { entry: LogEntry }) {
  const { data } = useCrm();
  const addons = activeAddons();
  const name = entry.user?.name || entry.userName || t("log.removedUser");
  const href = entryHref(entry, addons, data);
  const related = entry.detail.related;
  const relatedName = related ? relatedLabel(data, related) : "";
  const kind = entry.detail.kind;
  const title =
    entry.title || (entry.collection === "activities" ? "" : entry.recordId) || relatedName;

  return (
    <li className="flex gap-3 px-4 py-3">
      <Avatar name={name} src={entry.user?.avatar} size="sm" className="mt-0.5" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-sm leading-snug">
          <span className="font-medium">{name}</span>{" "}
          <span className={ACTION_TONE[entry.action]}>{t(`log.${entry.action}`)}</span>
          {entry.action !== "login" && entry.action !== "comment" && (
            <>
              {" · "}
              <Badge variant="outline" className="align-middle">
                {collectionLabel(entry.collection, addons)}
              </Badge>{" "}
              {href ? (
                <a href={href} className="font-medium hover:underline">
                  {title}
                </a>
              ) : (
                <span className="font-medium">{title}</span>
              )}
            </>
          )}
          {entry.action === "comment" && (
            <>
              {kind && kind !== "note" && (
                <Badge variant="outline" className="ml-1 align-middle">
                  {t(`activity.${kind}` as MessageKey)}
                </Badge>
              )}{" "}
              {relatedName && (
                <>
                  {t("log.to")}{" "}
                  {href ? (
                    <a href={href} className="font-medium hover:underline">
                      {relatedName}
                    </a>
                  ) : (
                    <span className="font-medium">{relatedName}</span>
                  )}
                </>
              )}
            </>
          )}
        </p>
        {entry.action === "comment" && entry.detail.excerpt && (
          <p className="text-muted-foreground border-l-2 pl-2 text-sm break-words whitespace-pre-wrap">
            {entry.detail.excerpt}
          </p>
        )}
        {entry.action === "update" && entry.fields.length > 0 && (
          <p className="text-muted-foreground text-xs">
            {t("log.changed")}{" "}
            {fieldLabels(entry.collection, entry.fields, crmConfig, data).join(", ")}
          </p>
        )}
      </div>
      <time
        dateTime={entry.at}
        className="text-muted-foreground shrink-0 pt-0.5 text-xs tabular-nums"
        title={new Date(entry.at).toLocaleString(crmConfig.locale)}
      >
        {timeFmt.format(new Date(entry.at))}
      </time>
    </li>
  );
}
