import type { LucideIcon } from "lucide-react";
import type { ComponentType, ReactNode } from "react";
import type { Column } from "@/components/crm/DataTable";
import type { FormField, FormValues } from "../fields";
import type { Collection, CrmData, Id } from "../types";
import type { ContentItem } from "./logic";

/**
 * Egy tartalomtípus leírása. Ebből a `defineContentAddon()` teljes
 * bővítményt készít: menüpont, lista, szerkesztő, áttekintő kártya.
 */
export interface ContentTypeDef {
  /** Bővítmény-azonosító és URL is: pl. "services" → /services */
  addonId: string;
  /** Egyedi mezők kulcsa a configban és a hivatkozások típusa, pl. "service". */
  entity: string;
  icon: LucideIcon;
  labels: () => {
    /** Menüpont és oldalcím, pl. „Szolgáltatások”. */
    plural: string;
    /** pl. „szolgáltatás” – az „Új …” gombhoz és panelcímhez. */
    singular: string;
    /** A cím mező felirata, pl. „Név” vagy „Cím”. */
    title: string;
  };
  /** Van-e saját aloldala a weboldalon (slug + SEO mezők). */
  hasPage: boolean;
  /** Legfeljebb ennyi kép (0 = nincs képkezelés). */
  maxImages: number;
  /**
   * A szerkesztő formája: "drawer" (alapértelmezés) oldalt kicsúszó panel,
   * "page" teljes oldal – hosszú szövegekhez (pl. blog), a képek a szöveg mellett.
   */
  editor?: "drawer" | "page";
  /**
   * Külön borítókép (1 db) és külön, a szövegbe szúrható képek (`maxImages`).
   * A borítókép `role: "cover"` jelölést kap, és mindig az első a listában.
   */
  coverImage?: boolean;
  /**
   * A típus saját űrlapmezői (a cím után, a közös mezők előtt). Az `item` a
   * szerkesztett elem (új elemnél null) – pl. a beszúrható képekhez.
   */
  fields: (core: CrmData, item: ContentItem | null) => FormField[];
  /** Új elem kezdőértékei. */
  defaults?: () => Record<string, unknown>;
  /** Mentés előtti átalakítás (pl. szövegből szám). */
  transform?: (patch: Record<string, unknown>) => Record<string, unknown>;
  /**
   * Plusz oszlopok a listában (a cím után). Az `actions.patch` egy mező
   * gyors módosítása a listából (pl. „elfogyott” kapcsoló).
   */
  columns?: (
    core: CrmData,
    actions: { patch: (id: Id, patch: Record<string, unknown>) => void }
  ) => Column<ContentItem>[];
  /**
   * Szűrő a lista fölött egy saját mező szerint (pl. étlap-szekció). Szűrt
   * nézetben a sorrend a szűrt körön belül állítható.
   */
  filter?: { field: string; label: string; options: () => string[] };
  /** Plusz ellenőrzés mentés előtt: mezőnév → hibaüzenet. */
  validate?: (values: FormValues) => Record<string, string>;
  /** Plusz sorok az áttekintő kártyán, pl. átlagos értékelés. */
  stats?: (items: ContentItem[]) => { label: string; value: string }[];
  /** Mintaadatok (a mag és a korábbi bővítmények adataira hivatkozhat). */
  seed?: (core: CrmData) => (Partial<ContentItem> & { title: string })[];
  /** Mag-rekord (pl. kapcsolat) törlésekor a hivatkozások takarítása. */
  onCoreRemove?: (items: ContentItem[], collection: Collection, id: Id) => ContentItem[];
  /** Plusz tartalom a szerkesztőpanel alján (meglévő elemnél). */
  Extra?: ComponentType<{ item: ContentItem }>;
  /** Panel a kapcsolat szerkesztőjében. */
  ContactPanel?: ComponentType<{ contactId: Id }>;
  /** Rövid előnézet a lista első oszlopában a cím alatt. */
  preview?: (item: ContentItem) => ReactNode;
}
