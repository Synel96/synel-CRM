import { GripVerticalIcon } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";
import { t } from "@/src/crm/i18n";
import {
  imageMarkdown,
  imageRef,
  insertBlock,
  moveBlock,
  renderMarkdownBlocks,
  type Edit,
  type MdBlock,
} from "@/src/crm/markdown";
import { imageUrl } from "@/src/crm/media";
import type { EditorImage } from "./MarkdownEditor";

type Rendered = MdBlock & { html: string };
type Payload = { kind: "new"; img: EditorImage } | { kind: "move"; block: MdBlock };
type Drag = { payload: Payload; x: number; y: number; preview: string };

const LONG_PRESS_MS = 300;

/**
 * Előnézet, amibe a feltöltött képek behúzhatók (egérrel azonnal, érintésnél
 * nyomva tartás után), és a már beszúrt képek áthelyezhetők. A ejtési hely
 * mindig két blokk határa; a forrásszöveget a `markdown.ts` tiszta függvényei
 * módosítják.
 */
export function MarkdownDragPreview({
  value,
  images,
  onEdit,
  className,
  label,
}: {
  value: string;
  images: EditorImage[];
  onEdit: (edit: Edit) => void;
  className: string;
  label: string;
}) {
  const imagesKey = images.map((i) => `${i.id}:${i.url.length}`).join("|");
  const [state, setState] = useState<{ src: string; blocks: Rendered[] } | null>(null);
  const container = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [drop, setDropState] = useState<{ at: number; y: number } | null>(null);
  // Az eseménykezelők a legutóbbi ejtési helyet és mutató-pozíciót ezekből olvassák.
  const dropRef = useRef(drop);
  const pointerY = useRef<number | null>(null);
  const setDrop = (next: { at: number; y: number } | null) => {
    dropRef.current = next;
    setDropState(next);
  };

  useEffect(() => {
    let alive = true;
    void renderMarkdownBlocks(value, images).then((blocks) => {
      if (alive) setState({ src: value + imagesKey, blocks });
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, imagesKey]);

  const blocks = state?.blocks ?? null;

  /** A mutató alatti ejtési hely: melyik blokk elé/mögé kerül. */
  const locate = (x: number, y: number) => {
    const box = container.current;
    if (!box || !blocks) return null;
    const outer = box.getBoundingClientRect();
    if (x < outer.left - 24 || x > outer.right + 24 || y < outer.top - 40 || y > outer.bottom + 40)
      return null;
    const els = [...box.querySelectorAll<HTMLElement>("[data-block]")];
    if (els.length === 0) return { at: 0, y: 8 };
    for (const [i, el] of els.entries()) {
      const r = el.getBoundingClientRect();
      if (y < r.top + r.height / 2) {
        const prev = els[i - 1]?.getBoundingClientRect();
        const lineY = prev ? (prev.bottom + r.top) / 2 : r.top - 4;
        return { at: blocks[i].start, y: lineY - outer.top + box.scrollTop };
      }
    }
    const last = els[els.length - 1].getBoundingClientRect();
    return { at: blocks[blocks.length - 1].end, y: last.bottom + 4 - outer.top + box.scrollTop };
  };

  const finish = (payload: Payload) => {
    const target = dropRef.current;
    pointerY.current = null;
    setDrag(null);
    setDrop(null);
    if (!target) return;
    if (payload.kind === "new") {
      onEdit(insertBlock(value, target.at, imageMarkdown(imageRef(payload.img), payload.img.alt)));
    } else {
      onEdit(moveBlock(value, payload.block.start, payload.block.end, target.at));
    }
  };

  // Húzás közben: a mutató követése, a görgetés tiltása érintésnél, és
  // automatikus görgetés a képernyő szélén.
  useEffect(() => {
    if (!drag) return;
    const onMove = (e: PointerEvent) => {
      pointerY.current = e.clientY;
      setDrag((d) => (d ? { ...d, x: e.clientX, y: e.clientY } : d));
      setDrop(locate(e.clientX, e.clientY));
    };
    const onUp = () => finish(drag.payload);
    const onCancel = () => {
      pointerY.current = null;
      setDrag(null);
      setDrop(null);
    };
    const noScroll = (e: TouchEvent) => e.cancelable && e.preventDefault();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("touchmove", noScroll, { passive: false });
    window.addEventListener("keydown", onKey);
    let frame = 0;
    const scroller = scrollParent(container.current);
    const tick = () => {
      const y = pointerY.current;
      if (scroller && y !== null) {
        const edge = 70;
        if (y < edge) scroller.scrollBy(0, -Math.ceil((edge - y) / 5));
        else if (y > window.innerHeight - edge)
          scroller.scrollBy(0, Math.ceil((y - window.innerHeight + edge) / 5));
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("touchmove", noScroll);
      window.removeEventListener("keydown", onKey);
      cancelAnimationFrame(frame);
    };
    // A húzás kezdetén egyszer iratkozik fel; a pozíciót a refek adják.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag?.payload]);

  /** Húzás indítása: egérrel kis elmozdulás után, érintésnél nyomva tartással. */
  const startHandlers = (payload: Payload, preview: string) => ({
    onPointerDown: (e: ReactPointerEvent) => {
      if (e.button !== 0) return;
      const sx = e.clientX;
      const sy = e.clientY;
      const touch = e.pointerType !== "mouse";
      let timer = 0;
      const begin = (x: number, y: number) => {
        cleanup();
        navigator.vibrate?.(15);
        pointerY.current = y;
        setDrag({ payload, x, y, preview });
        setDrop(locate(x, y));
      };
      const move = (ev: PointerEvent) => {
        const far = Math.hypot(ev.clientX - sx, ev.clientY - sy) > 8;
        if (!touch && far) begin(ev.clientX, ev.clientY);
        else if (touch && far) cleanup(); // görgetés, nem húzás
      };
      const cleanup = () => {
        clearTimeout(timer);
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", cleanup);
        window.removeEventListener("pointercancel", cleanup);
      };
      if (touch) timer = window.setTimeout(() => begin(sx, sy), LONG_PRESS_MS);
      else e.preventDefault();
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", cleanup);
      window.addEventListener("pointercancel", cleanup);
    },
    onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(),
    onDragStart: (e: { preventDefault: () => void }) => e.preventDefault(),
  });

  const draggable = "touch-manipulation select-none [-webkit-touch-callout:none]";

  return (
    <div className="flex flex-col gap-2">
      {images.length > 0 && (
        <div className="bg-muted/40 rounded-lg border p-2">
          <p className="text-muted-foreground mb-1.5 text-xs">{t("md.dragHint")}</p>
          <ul className="flex gap-1.5 overflow-x-auto pb-1" aria-label={t("md.image")}>
            {images.map((img) => (
              <li key={img.id} className="shrink-0">
                <div
                  {...startHandlers({ kind: "new", img }, img.url)}
                  title={img.alt || t("photos.altMissing")}
                  className={cn(
                    draggable,
                    "block w-20 cursor-grab overflow-hidden rounded-md border active:cursor-grabbing",
                    drag?.payload.kind === "new" && drag.payload.img.id === img.id && "opacity-40"
                  )}
                >
                  <img
                    src={imageUrl(img.url, { width: 160, height: 120 })}
                    alt={img.alt}
                    draggable={false}
                    className="pointer-events-none aspect-[4/3] w-full object-cover"
                  />
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div
        ref={container}
        role="tabpanel"
        aria-label={label}
        className={cn(className, "relative", drag && "ring-primary/40 ring-2")}
      >
        {blocks === null ? (
          <p className="text-muted-foreground text-sm">{t("common.loading")}</p>
        ) : blocks.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            {images.length > 0 ? t("md.dropHere") : t("common.empty")}
          </p>
        ) : (
          blocks.map((b) =>
            b.image ? (
              <Movable
                key={`${b.start}-${b.end}`}
                dragging={drag?.payload.kind === "move" && drag.payload.block.start === b.start}
                handlers={startHandlers({ kind: "move", block: b }, imgSrc(b.html))}
                className={draggable}
              >
                {/* A HTML a DOMPurify-jal tisztított Markdown-kimenet. */}
                <div data-block dangerouslySetInnerHTML={{ __html: b.html }} />
              </Movable>
            ) : (
              <div
                key={`${b.start}-${b.end}`}
                data-block
                dangerouslySetInnerHTML={{ __html: b.html }}
              />
            )
          )
        )}
        {drag && drop && (
          <div
            aria-hidden
            className="bg-primary pointer-events-none absolute inset-x-2 h-1 -translate-y-1/2 rounded-full shadow"
            style={{ top: drop.y }}
          />
        )}
      </div>

      {drag && (
        <img
          aria-hidden
          src={drag.preview}
          alt=""
          className="pointer-events-none fixed z-[100] w-24 -translate-x-1/2 -translate-y-1/2 rounded-md border opacity-80 shadow-lg"
          style={{ left: drag.x, top: drag.y }}
        />
      )}
    </div>
  );
}

function Movable({
  children,
  handlers,
  dragging,
  className,
}: {
  children: ReactNode;
  handlers: object;
  dragging: boolean;
  className: string;
}) {
  return (
    <div
      {...handlers}
      title={t("md.moveImage")}
      className={cn(
        className,
        "group relative cursor-grab rounded-md active:cursor-grabbing [&_img]:pointer-events-none",
        dragging && "opacity-40"
      )}
    >
      <span className="bg-background/90 text-muted-foreground absolute top-2 left-2 z-10 rounded-md border p-1 shadow-sm">
        <GripVerticalIcon className="size-4" aria-hidden />
      </span>
      {children}
    </div>
  );
}

const imgSrc = (html: string) => /<img[^>]+src="([^"]+)"/.exec(html)?.[1] ?? "";

function scrollParent(el: HTMLElement | null): HTMLElement | null {
  for (let p = el?.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === "auto" || o === "scroll") && p.scrollHeight > p.clientHeight) return p;
  }
  return document.scrollingElement as HTMLElement | null;
}
