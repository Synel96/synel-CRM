/*
 * Közvetlen link egy rekordra: `/deals?id=<azonosító>` megnyitja a
 * szerkesztőt (pl. az Áttekintésről kattintva). Bezáráskor az `id` kikerül a
 * címből, így frissítéskor nem nyílik meg újra.
 */
import { useState } from "react";
import { usePageContext } from "vike-react/usePageContext";
import type { Id } from "@/src/crm/types";

type EditTarget = { mode: "edit"; id: Id };

export function useUrlTarget<T extends { mode: string }>() {
  const { urlParsed } = usePageContext();
  const linked = urlParsed.search.id ?? null;
  const [target, setTarget] = useState<T | EditTarget | null>(() =>
    linked ? { mode: "edit", id: linked } : null
  );
  // Ugyanazon az oldalon másik linkre kattintva (a komponens nem töltődik újra).
  const [seen, setSeen] = useState(linked);
  if (linked !== seen) {
    setSeen(linked);
    if (linked) setTarget({ mode: "edit", id: linked });
  }

  const set = (next: T | EditTarget | null) => {
    setTarget(next);
    if (next === null && typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (url.searchParams.has("id")) {
        url.searchParams.delete("id");
        window.history.replaceState(window.history.state, "", url);
      }
    }
  };
  return [target, set] as const;
}

/** Link egy rekord szerkesztőjére. */
export const recordHref = (path: string, id: Id) => `${path}?id=${encodeURIComponent(id)}`;
