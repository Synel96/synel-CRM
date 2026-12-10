/*
 * Melyik rekord van megnyitva – a címsorban:
 *   /deals?id=<azonosító>          → a rekord részletező oldala
 *   /contacts?new=1&companyId=<id> → új rekord űrlapja (modal), előre kitöltve
 * A részletező oldal valódi navigáció (a böngésző Vissza gombja a listára
 * visz), az új rekord modalja csak állapot. Bezáráskor a `new` paraméterek
 * kikerülnek a címből, így frissítéskor nem nyílik meg újra.
 */
import { useState } from "react";
import { navigate } from "vike/client/router";
import { usePageContext } from "vike-react/usePageContext";
import type { Id } from "@/src/crm/types";

type Target = { mode: "edit"; id: Id } | { mode: "new"; [key: string]: unknown };

type Options = {
  /** Ezek a címbeli paraméterek az új rekord kezdőértékei lehetnek (pl. "companyId"). */
  prefill?: string[];
  /** Új rekord alapértékei (a címbeli értékek felülírják). */
  newDefaults?: () => Record<string, unknown>;
};

function newFromUrl(search: Record<string, string>, options: Options): Target | null {
  if (!search.new) return null;
  const prefilled = Object.fromEntries(
    (options.prefill ?? []).filter((key) => search[key]).map((key) => [key, search[key]])
  );
  return { mode: "new", defaults: { ...options.newDefaults?.(), ...prefilled } };
}

/**
 * [target, setTarget]: a target a részletező oldal (`edit`) vagy az új rekord
 * modalja (`new`). `setTarget({ mode: "edit", id })` a részletező oldalra
 * navigál; `setTarget(null)` előbb a modalt zárja be, ha nincs, a listára lép vissza.
 */
export function useUrlTarget<T extends Target>(options: Options = {}) {
  const { urlParsed } = usePageContext();
  const id = urlParsed.search.id ?? null;
  const [creating, setCreating] = useState<T | null>(
    () => newFromUrl(urlParsed.search, options) as T | null
  );
  // Ugyanazon az oldalon egy „új” linkre kattintva (a komponens nem töltődik újra).
  const newKey = urlParsed.search.new ? urlParsed.href : null;
  const [seen, setSeen] = useState(newKey);
  if (newKey !== seen) {
    setSeen(newKey);
    if (newKey) setCreating(newFromUrl(urlParsed.search, options) as T);
  }

  const target = (creating ?? (id ? { mode: "edit", id } : null)) as T | null;

  const clearNewParams = () => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    const params = ["new", ...(options.prefill ?? [])].filter((p) => url.searchParams.has(p));
    if (!params.length) return;
    params.forEach((p) => url.searchParams.delete(p));
    window.history.replaceState(window.history.state, "", url);
  };

  const set = (next: T | null) => {
    if (next?.mode === "new") {
      setCreating(next);
      return;
    }
    if (next?.mode === "edit") {
      setCreating(null);
      clearNewParams();
      if (next.id !== id) void navigate(recordHref(urlParsed.pathname, next.id));
      return;
    }
    if (creating) {
      setCreating(null);
      clearNewParams();
      return;
    }
    if (id) void navigate(urlParsed.pathname);
  };
  return [target, set] as const;
}

/** A megnyitott részletező oldal azonosítója (ha van). */
export function useDetailId(): Id | null {
  return usePageContext().urlParsed.search.id ?? null;
}

/** Link egy rekord részletező oldalára. */
export const recordHref = (path: string, id: Id) => `${path}?id=${encodeURIComponent(id)}`;

/** Link egy új rekord űrlapjára, előre kitöltött mezőkkel. */
export const newRecordHref = (path: string, prefill: Record<string, string> = {}) =>
  `${path}?${new URLSearchParams({ new: "1", ...prefill })}`;
