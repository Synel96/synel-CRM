/*
 * Közvetlen link egy rekordra vagy egy új rekord űrlapjára:
 *   /deals?id=<azonosító>          → a rekord szerkesztője
 *   /contacts?new=1&companyId=<id> → új rekord, előre kitöltve
 * (pl. az Áttekintésről vagy egy cég ablakából kattintva). Bezáráskor a
 * paraméterek kikerülnek a címből, így frissítéskor nem nyílik meg újra.
 */
import { useState } from "react";
import { usePageContext } from "vike-react/usePageContext";
import type { Id } from "@/src/crm/types";

type Target = { mode: "edit"; id: Id } | { mode: "new"; defaults?: Record<string, unknown> };

type Options = {
  /** Ezek a címbeli paraméterek az új rekord kezdőértékei lehetnek (pl. "companyId"). */
  prefill?: string[];
  /** Új rekord alapértékei (a címbeli értékek felülírják). */
  newDefaults?: () => Record<string, unknown>;
};

const PARAMS = ["id", "new"];

function fromUrl(search: Record<string, string>, options: Options): Target | null {
  if (search.id) return { mode: "edit", id: search.id };
  if (search.new) {
    const prefilled = Object.fromEntries(
      (options.prefill ?? []).filter((key) => search[key]).map((key) => [key, search[key]])
    );
    return { mode: "new", defaults: { ...options.newDefaults?.(), ...prefilled } };
  }
  return null;
}

export function useUrlTarget<T extends Target>(options: Options = {}) {
  const { urlParsed } = usePageContext();
  const key = urlParsed.search.id ?? (urlParsed.search.new ? urlParsed.href : null);
  const [target, setTarget] = useState<T | null>(() => fromUrl(urlParsed.search, options) as T);
  // Ugyanazon az oldalon másik linkre kattintva (a komponens nem töltődik újra).
  const [seen, setSeen] = useState(key);
  if (key !== seen) {
    setSeen(key);
    if (key) setTarget(fromUrl(urlParsed.search, options) as T);
  }

  const set = (next: T | null) => {
    setTarget(next);
    if (next === null && typeof window !== "undefined") {
      const url = new URL(window.location.href);
      const params = [...PARAMS, ...(options.prefill ?? [])].filter((p) => url.searchParams.has(p));
      if (params.length) {
        params.forEach((p) => url.searchParams.delete(p));
        window.history.replaceState(window.history.state, "", url);
      }
    }
  };
  return [target, set] as const;
}

/** Link egy rekord szerkesztőjére. */
export const recordHref = (path: string, id: Id) => `${path}?id=${encodeURIComponent(id)}`;

/** Link egy új rekord űrlapjára, előre kitöltött mezőkkel. */
export const newRecordHref = (path: string, prefill: Record<string, string> = {}) =>
  `${path}?${new URLSearchParams({ new: "1", ...prefill })}`;
