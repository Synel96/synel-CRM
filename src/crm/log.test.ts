import { describe, expect, it } from "vitest";
import crmConfig from "@/crm.config";
import { initials, avatarHue } from "./avatar";
import { activeAddons } from "./addon-registry";
import { ensureAddonData } from "./addon-data";
import { collectionLabel, entryHref, fieldLabels, groupByDay } from "./log";
import { t } from "./i18n";
import { buildNav } from "./nav";
import { FULL_ACCESS } from "./permissions";
import { relatedHref, relatedLabel } from "./related";
import type { LogEntry } from "./remote";
import { createDemoData } from "./seed";

const data = ensureAddonData(createDemoData(crmConfig), activeAddons(), crmConfig, { seed: true });

const entry = (patch: Partial<LogEntry>): LogEntry => ({
  id: 1,
  at: "2026-12-06T10:00:00Z",
  user: { id: 1, name: "Kiss Anna", avatar: "" },
  userName: "Kiss Anna",
  action: "update",
  collection: "deals",
  recordId: data.deals[0].id,
  title: data.deals[0].title,
  fields: [],
  detail: {},
  ...patch,
});

describe("napló", () => {
  it("mezőfeliratok: mag, egyedi mező, ismeretlen kulcs", () => {
    expect(fieldLabels("deals", ["stageId", "value", "done", "seoTitle"], crmConfig, data)).toEqual(
      ["Fázis", "Érték", "Kész", "seo title"]
    );
  });

  it("gyűjtemény neve és link a rekordhoz", () => {
    expect(collectionLabel("deals", activeAddons())).toBe(t("nav.deals"));
    expect(entryHref(entry({}), activeAddons(), data)).toBe(
      `/deals?id=${encodeURIComponent(data.deals[0].id)}`
    );
    // Törölt rekordhoz nincs link.
    expect(entryHref(entry({ action: "delete" }), activeAddons(), data)).toBeUndefined();
    expect(entryHref(entry({ recordId: "nincs-ilyen" }), activeAddons(), data)).toBeUndefined();
  });

  it("megjegyzés egy feladathoz: a feladatra mutat", () => {
    const task = data.tasks[0];
    const comment = entry({
      action: "comment",
      collection: "activities",
      recordId: "A1",
      detail: { kind: "note", excerpt: "Szia", related: { type: "task", id: task.id } },
    });
    expect(entryHref(comment, activeAddons(), data)).toBe(
      `/tasks?id=${encodeURIComponent(task.id)}`
    );
    expect(relatedLabel(data, { type: "task", id: task.id })).toBe(task.title);
    expect(relatedHref({ type: "task", id: task.id })).toContain("/tasks?id=");
  });

  it("napokra bontás", () => {
    const groups = groupByDay([
      entry({ id: 3, at: "2026-12-06T12:00:00" }),
      entry({ id: 2, at: "2026-12-06T08:00:00" }),
      entry({ id: 1, at: "2026-12-05T08:00:00" }),
    ]);
    expect(groups.map((g) => [g.day, g.entries.length])).toEqual([
      ["2026-12-06", 2],
      ["2026-12-05", 1],
    ]);
  });

  it("a Napló menüpont csak backendes módban, naplójoggal", () => {
    const ids = (remote: boolean, log: boolean) =>
      buildNav(crmConfig, activeAddons(), { ...FULL_ACCESS, log }, remote)
        .flatMap((s) => s.items)
        .map((i) => i.id);
    expect(ids(true, true)).toContain("log");
    expect(ids(false, true)).not.toContain("log");
    expect(ids(true, false)).not.toContain("log");
  });
});

describe("avatar", () => {
  it("monogram és állandó szín", () => {
    expect(initials("Kiss Anna")).toBe("KA");
    expect(initials("anna.kiss@example.hu")).toBe("AK");
    expect(initials("")).toBe("?");
    expect(avatarHue("Kiss Anna")).toBe(avatarHue("Kiss Anna"));
  });
});
