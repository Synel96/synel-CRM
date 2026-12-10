import { GripVerticalIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import crmConfig from "@/crm.config";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { ActivityLog } from "@/components/crm/ActivityLog";
import { EntityDetail, EntityDialog, type SheetTarget } from "@/components/crm/EntitySheet";
import { useUrlTarget } from "@/components/crm/useUrlTarget";

import { CrmPage, accentButton } from "@/components/crm/Page";
import { cn } from "@/lib/utils";
import { edgeSpeed, partlyHidden, revealOffset } from "@/src/crm/boardDrag";
import { useCan } from "@/src/crm/permissions";
import { displayCustom } from "@/src/crm/fields";
import { formatDate, formatMoney, t } from "@/src/crm/i18n";
import { contactName, matchesQuery } from "@/src/crm/operations";
import { activeAddons } from "@/src/crm/addon-registry";
import { dealStats } from "@/src/crm/recordStats";
import { useCrm } from "@/src/crm/store";
import type { Deal, Id } from "@/src/crm/types";

export default function Page() {
  const { data, store } = useCrm();
  const [query, setQuery] = useState("");
  const [target, setTarget] = useUrlTarget<SheetTarget>({
    prefill: ["companyId", "contactId"],
    newDefaults: () => ({ stageId: crmConfig.pipeline[0].id, value: 0 }),
  });
  const [dragOver, setDragOver] = useState<string | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const touch = useTouchDrag(boardRef, (id, stageId) => {
    const deal = data.deals.find((d) => d.id === id);
    if (deal && deal.stageId !== stageId) store.moveDeal(id, stageId);
  });
  const canDelete = useCan("delete", "business");
  const removeDeal = (deal: Deal) => {
    if (window.confirm(`${deal.title}\n\n${t("common.confirmDelete")}`))
      store.remove("deals", deal.id);
  };
  const listFields = crmConfig.customFields.deal.filter((f) => f.showInList);

  const contactLabel = (id: string | null) => {
    const c = data.contacts.find((x) => x.id === id);
    return c ? contactName(c, crmConfig.locale) : "";
  };
  const companyLabel = (id: string | null) => data.companies.find((x) => x.id === id)?.name ?? "";

  if (target?.mode === "edit" && crmConfig.modules.deals) {
    return (
      <EntityDetail
        entity="deal"
        collection="deals"
        id={target.id}
        backHref="/deals"
        backLabel={t("nav.deals")}
        title={(d) => d.title}
        meta={(d) => (
          <>
            <Badge variant="outline">
              {crmConfig.pipeline.find((s) => s.id === d.stageId)?.label ?? d.stageId}
            </Badge>
            <span className="text-foreground font-semibold tabular-nums">
              {formatMoney(d.value)}
            </span>
            {[contactLabel(d.contactId), companyLabel(d.companyId)].filter(Boolean).join(" · ")}
          </>
        )}
        stats={(d) => dealStats(data, crmConfig, d.id)}
        onDeleted={() => setTarget(null)}
      >
        {(d) => (
          <>
            {activeAddons().map((a) =>
              a.DealPanel ? <a.DealPanel key={a.id} dealId={d.id} /> : null
            )}
            <ActivityLog related={{ type: "deal", id: d.id }} />
          </>
        )}
      </EntityDetail>
    );
  }

  const deals = data.deals.filter((d) =>
    matchesQuery(query, d.title, contactLabel(d.contactId), companyLabel(d.companyId))
  );

  return (
    <CrmPage
      title={t("nav.deals")}
      enabled={crmConfig.modules.deals}
      actions={
        <Button
          className={accentButton}
          onClick={() =>
            setTarget({ mode: "new", defaults: { stageId: crmConfig.pipeline[0].id, value: 0 } })
          }
        >
          <PlusIcon /> {t("common.new")}
        </Button>
      }
    >
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("common.search")}
          aria-label={t("common.search")}
          className="sm:max-w-xs"
        />
        <p className="text-muted-foreground text-xs">{t("deals.dragHint")}</p>
      </div>

      <div
        ref={boardRef}
        className={cn(
          "-mx-4 flex gap-3 overflow-x-auto px-4 pb-2 md:mx-0 md:px-0",
          // Húzás közben nincs beugrás: a görgetést mi irányítjuk.
          !touch.drag && "snap-x"
        )}
      >
        {crmConfig.pipeline.map((stage) => {
          const items = deals.filter((d) => d.stageId === stage.id);
          const total = items.reduce((s, d) => s + d.value, 0);
          return (
            <section
              key={stage.id}
              data-stage={stage.id}
              aria-label={stage.label}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(stage.id);
              }}
              onDragLeave={() => setDragOver((s) => (s === stage.id ? null : s))}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(null);
                const id = e.dataTransfer.getData("text/plain");
                const deal = data.deals.find((d) => d.id === id);
                if (deal && deal.stageId !== stage.id) store.moveDeal(id, stage.id);
              }}
              className={cn(
                "bg-muted/60 flex w-72 shrink-0 snap-start flex-col gap-2 rounded-2xl border p-2 transition-colors dark:bg-white/3",
                (dragOver === stage.id || touch.over === stage.id) &&
                  "border-(--crm-accent) bg-(--crm-accent)/8"
              )}
            >
              <header className="flex items-center justify-between gap-2 px-1.5 pt-1 pb-0.5">
                <h2 className="flex min-w-0 items-center gap-2 text-sm font-semibold">
                  <span
                    aria-hidden
                    className={cn(
                      "size-2 shrink-0 rounded-full",
                      stage.kind === "won"
                        ? "bg-emerald-500"
                        : stage.kind === "lost"
                          ? "bg-muted-foreground/50"
                          : "bg-(--crm-accent)"
                    )}
                  />
                  <span className="truncate">{stage.label}</span>
                  <span className="bg-background text-muted-foreground rounded-md border px-1.5 text-[11px] font-medium tabular-nums">
                    {items.length}
                  </span>
                </h2>
                <span className="flex items-center gap-1">
                  <span className="text-muted-foreground text-xs tabular-nums">
                    {formatMoney(total)}
                  </span>
                  {/* Új tétel közvetlenül ebbe a fázisba. */}
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-6"
                    aria-label={`${t("common.new")}: ${stage.label}`}
                    title={`${t("common.new")}: ${stage.label}`}
                    onClick={() =>
                      setTarget({ mode: "new", defaults: { stageId: stage.id, value: 0 } })
                    }
                  >
                    <PlusIcon className="size-3.5" />
                  </Button>
                </span>
              </header>
              <ul className="flex min-h-16 flex-col gap-2">
                {items.map((d) => (
                  <DealCard
                    key={d.id}
                    deal={d}
                    subtitle={[contactLabel(d.contactId), companyLabel(d.companyId)]
                      .filter(Boolean)
                      .join(" · ")}
                    badges={listFields.map((f) =>
                      displayCustom(f, d.custom[f.key], formatMoney, formatDate)
                    )}
                    dragging={touch.drag?.id === d.id}
                    onOpen={() => setTarget({ mode: "edit", id: d.id })}
                    onMove={(stageId) => store.moveDeal(d.id, stageId)}
                    onDelete={canDelete ? () => removeDeal(d) : undefined}
                    handle={touch.handle(d)}
                  />
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      {touch.drag && (
        <div
          aria-hidden
          className="bg-card pointer-events-none fixed z-50 rotate-2 rounded-xl border p-3 text-sm font-medium shadow-(--shadow-raised)"
          style={{
            left: touch.drag.x - touch.drag.dx,
            top: touch.drag.y - touch.drag.dy,
            width: touch.drag.width,
          }}
        >
          {touch.drag.title}
          <span className="mt-1 block text-sm font-semibold tabular-nums">
            {formatMoney(touch.drag.value)}
          </span>
        </div>
      )}

      <EntityDialog
        entity="deal"
        collection="deals"
        target={target}
        onClose={() => setTarget(null)}
        onCreated={(id) => setTarget({ mode: "edit", id })}
        title={() => `${t("common.new")}: ${t("nav.deals").toLowerCase()}`}
      />
    </CrmPage>
  );
}

function DealCard({
  deal,
  subtitle,
  badges,
  dragging,
  onOpen,
  onMove,
  onDelete,
  handle,
}: {
  deal: Deal;
  subtitle: string;
  badges: string[];
  dragging: boolean;
  onOpen: () => void;
  onMove: (stageId: string) => void;
  /** Nincs, ha nincs törlési joga (pl. alkalmazott). */
  onDelete?: () => void;
  handle: HandleProps;
}) {
  return (
    <li
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", deal.id);
        e.dataTransfer.effectAllowed = "move";
      }}
      className={cn(
        "bg-card cursor-grab rounded-xl border p-3 shadow-(--shadow-card) transition-shadow hover:shadow-(--shadow-raised) active:cursor-grabbing",
        dragging && "opacity-40"
      )}
    >
      <div className="flex items-start gap-1">
        <button
          type="button"
          onClick={onOpen}
          className="block min-w-0 flex-1 pt-0.5 text-left text-sm font-medium hover:text-(--crm-accent)"
        >
          {deal.title}
        </button>
        {onDelete && (
          <Button
            variant="ghost"
            size="icon"
            className="text-muted-foreground hover:text-destructive -mt-1 size-7 shrink-0"
            aria-label={`${t("common.delete")}: ${deal.title}`}
            title={t("common.delete")}
            onClick={onDelete}
          >
            <Trash2Icon className="size-3.5" />
          </Button>
        )}
        {/* Érintőképernyőn ennél fogva húzható (egérrel az egész kártya). */}
        <span
          {...handle}
          aria-hidden
          title={t("deals.dragHandle")}
          className="text-muted-foreground -mt-1 -mr-1.5 flex size-7 shrink-0 cursor-grab touch-none items-center justify-center rounded-md select-none active:cursor-grabbing"
        >
          <GripVerticalIcon className="size-4" />
        </span>
      </div>
      {subtitle && <p className="text-muted-foreground mt-0.5 truncate text-xs">{subtitle}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <span className="text-sm font-semibold tabular-nums">{formatMoney(deal.value)}</span>
        {deal.expectedCloseDate && (
          <Badge variant="outline">{formatDate(deal.expectedCloseDate)}</Badge>
        )}
        {badges
          .filter((b) => b !== t("common.none"))
          .map((b, i) => (
            <Badge key={i} variant="accent">
              {b}
            </Badge>
          ))}
      </div>
      {/* Húzás helyett (érintőképernyő, billentyűzet): fázisváltás listából */}
      <NativeSelect
        value={deal.stageId}
        onChange={(e) => onMove(e.target.value)}
        aria-label={`${t("field.stage")}: ${deal.title}`}
        className="mt-2 h-7 text-xs"
      >
        {crmConfig.pipeline.map((s) => (
          <option key={s.id} value={s.id}>
            {s.label}
          </option>
        ))}
      </NativeSelect>
    </li>
  );
}

type HandleProps = {
  onPointerDown: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerMove: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerUp: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerCancel: (e: ReactPointerEvent<HTMLElement>) => void;
};

type TouchDrag = {
  id: Id;
  title: string;
  value: number;
  x: number;
  y: number;
  /** Az ujj helye a kártyán belül (a húzott kép így nem ugrik el). */
  dx: number;
  dy: number;
  width: number;
};

/** Ennyi ideig kell egy részben látszó oszlop fölött tartani, hogy odaugorjon. */
const REVEAL_DELAY = 250;

/**
 * Húzás ujjal a fogantyúnál fogva. Az ujj alatti oszlop a cél; ha az csak
 * részben látszik, a tábla odaugrik, a szélek közelében pedig folyamatosan
 * görget. Egérrel a böngésző saját húzása marad.
 */
function useTouchDrag(
  boardRef: RefObject<HTMLDivElement | null>,
  onDrop: (id: Id, stageId: string) => void
) {
  const [drag, setDrag] = useState<TouchDrag | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const live = useRef({
    id: null as Id | null,
    x: 0,
    y: 0,
    over: null as string | null,
    reveal: undefined as ReturnType<typeof setTimeout> | undefined,
    frame: 0,
  });

  const span = (el: Element) => {
    const r = el.getBoundingClientRect();
    return { left: r.left, right: r.right };
  };

  const track = () => {
    const l = live.current;
    const column = document.elementFromPoint(l.x, l.y)?.closest<HTMLElement>("[data-stage]");
    const stage = column?.dataset.stage ?? null;
    if (stage === l.over) return;
    l.over = stage;
    setOver(stage);
    clearTimeout(l.reveal);
    const board = boardRef.current;
    if (!column || !board || !partlyHidden(span(column), span(board))) return;
    l.reveal = setTimeout(() => {
      if (live.current.over !== stage) return;
      board.scrollBy({ left: revealOffset(span(column), span(board)), behavior: "smooth" });
    }, REVEAL_DELAY);
  };

  const tick = () => {
    const l = live.current;
    const board = boardRef.current;
    if (!l.id || !board) return;
    const speed = edgeSpeed(l.x, span(board));
    if (speed) {
      board.scrollLeft += speed;
      track();
    }
    l.frame = requestAnimationFrame(tick);
  };

  const finish = (drop: boolean) => {
    const l = live.current;
    cancelAnimationFrame(l.frame);
    clearTimeout(l.reveal);
    if (drop && l.id && l.over) onDrop(l.id, l.over);
    l.id = null;
    l.over = null;
    setDrag(null);
    setOver(null);
  };

  const handle = (deal: Deal): HandleProps => ({
    onPointerDown(e) {
      if (e.pointerType === "mouse" || live.current.id) return;
      const card = e.currentTarget.closest("li")?.getBoundingClientRect();
      if (!card) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture?.(e.pointerId);
      navigator.vibrate?.(10);
      Object.assign(live.current, { id: deal.id, x: e.clientX, y: e.clientY, over: null });
      setDrag({
        id: deal.id,
        title: deal.title,
        value: deal.value,
        x: e.clientX,
        y: e.clientY,
        dx: e.clientX - card.left,
        dy: e.clientY - card.top,
        width: card.width,
      });
      track();
      live.current.frame = requestAnimationFrame(tick);
    },
    onPointerMove(e) {
      const l = live.current;
      if (!l.id) return;
      l.x = e.clientX;
      l.y = e.clientY;
      setDrag((d) => (d ? { ...d, x: e.clientX, y: e.clientY } : d));
      track();
    },
    onPointerUp() {
      if (live.current.id) finish(true);
    },
    onPointerCancel() {
      if (live.current.id) finish(false);
    },
  });

  return { drag, over, handle };
}
