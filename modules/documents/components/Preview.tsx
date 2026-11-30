import { useEffect, useRef, useState } from "react";
import type { CrmData } from "@/src/crm/types";
import { renderDocument } from "../settings";
import type { CrmDocument, DocumentsData } from "../types";

/** A dokumentum nyomtatható HTML-je (kis késleltetéssel, gépelés közben ne fusson folyton). */
export function useDocumentHtml(
  doc: CrmDocument | null,
  core: CrmData,
  data: DocumentsData,
  enabled = true
) {
  const [html, setHtml] = useState<string | null>(null);
  useEffect(() => {
    if (!doc || !enabled) return;
    let alive = true;
    const timer = setTimeout(() => {
      void renderDocument(doc, core, data).then((out) => alive && setHtml(out));
    }, 250);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [doc, core, data, enabled]);
  return html;
}

const A4_WIDTH = 794; // 210 mm 96 dpi-n

/** Élő előnézet: az A4-es oldal a rendelkezésre álló szélességre kicsinyítve. */
export function DocumentPreview({ html, title }: { html: string | null; title: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [scale, setScale] = useState(1);
  const [height, setHeight] = useState(1123);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(Math.min(1, el.clientWidth / A4_WIDTH)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const measure = () => {
    const doc = frame.current?.contentDocument;
    if (doc?.body) setHeight(Math.max(1123, doc.documentElement.scrollHeight));
  };

  return (
    <div ref={wrap} className="bg-muted/60 w-full overflow-hidden rounded-lg border">
      {html === null ? (
        <p className="text-muted-foreground p-6 text-sm">…</p>
      ) : (
        <div style={{ height: height * scale, width: A4_WIDTH * scale, margin: "0 auto" }}>
          <iframe
            ref={frame}
            title={title}
            srcDoc={html}
            onLoad={() => {
              measure();
              void frame.current?.contentDocument?.fonts?.ready.then(measure);
            }}
            style={{
              width: A4_WIDTH,
              height,
              transform: `scale(${scale})`,
              transformOrigin: "0 0",
              border: 0,
              background: "white",
            }}
          />
        </div>
      )}
    </div>
  );
}

/**
 * Nyomtatás (és „Mentés PDF-ként”) egy rejtett keretben, a betűtípusok
 * betöltése után. A PDF neve a dokumentum címe lesz.
 */
export function printHtml(html: string) {
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  Object.assign(iframe.style, {
    position: "fixed",
    right: "0",
    bottom: "0",
    width: "0",
    height: "0",
    border: "0",
    visibility: "hidden",
  });
  const cleanup = () => setTimeout(() => iframe.remove(), 1000);
  iframe.onload = () => {
    const win = iframe.contentWindow;
    if (!win) return cleanup();
    win.addEventListener("afterprint", cleanup);
    // Minden betűtípust betöltünk (a böngésző csak a látszó szöveghez kérné le).
    const fonts = iframe.contentDocument?.fonts;
    const ready = fonts
      ? Promise.allSettled([...fonts].map((f) => f.load())).then(() => fonts.ready)
      : Promise.resolve();
    void ready.then(() => {
      win.focus();
      win.print();
    });
  };
  iframe.srcdoc = html;
  document.body.appendChild(iframe);
}
