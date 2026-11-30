import { describe, expect, it } from "vitest";
import { emptyData, type CrmData } from "@/src/crm/types";
import {
  addClient,
  allTemplates,
  emptyNewClient,
  hasNewClient,
  documentFromTemplate,
  documentHtml,
  documentsOf,
  documentVariables,
  fillPlaceholders,
  mergeProvider,
  normalizeDocuments,
  onCoreRemove,
  parseBuiltIns,
  parseLetterhead,
  placeholdersIn,
  removeTemplate,
  resolveDateDefault,
  saveDocument,
  saveTemplate,
  type Formatters,
} from "./logic";
import type { DocTemplate } from "./types";

const NOW = new Date(2026, 10, 30, 10);
const fmt: Formatters = {
  date: (iso) => `D(${iso})`,
  money: (n) => `${n} Ft`,
  contactName: (c) => `${c.lastName} ${c.firstName}`,
};

const offer: DocTemplate = parseBuiltIns([
  {
    id: "offer",
    name: "Árajánlat",
    kind: "offer",
    title: "Árajánlat",
    headerMeta: "Kelt: {{date}}\nÉrvényes: {{validUntil}}-ig",
    fields: [
      { key: "fee", label: "Egyszeri díj", type: "money", default: "150000" },
      { key: "validUntil", label: "Érvényes", type: "date", default: "+6m" },
    ],
    body: "# {{client.name}}\n\nDíj: **{{fee}}**, adószám: {{client.taxNumber}}",
  },
])[0];

function core(): CrmData {
  const d = emptyData();
  const ts = NOW.toISOString();
  d.companies.push({
    id: "co1",
    name: "Bellabau Kft.",
    website: "bellabau.hu",
    email: "info@bellabau.hu",
    phone: "",
    address: "9400 Sopron",
    industry: "",
    notes: "",
    custom: { taxNumber: "1234" },
    createdAt: ts,
    updatedAt: ts,
  });
  d.contacts.push({
    id: "c1",
    firstName: "Dániel",
    lastName: "Kovács",
    email: "d@bellabau.hu",
    phone: "+36",
    jobTitle: "tulajdonos",
    companyId: "co1",
    tags: [],
    notes: "",
    custom: {},
    createdAt: ts,
    updatedAt: ts,
  });
  return d;
}

describe("dokumentumok", () => {
  it("relatív dátum-alapérték (hónap végén is)", () => {
    expect(resolveDateDefault("+6m", "2026-11-30")).toBe("2027-05-30");
    expect(resolveDateDefault("+3m", "2026-11-30")).toBe("2027-02-28");
    expect(resolveDateDefault("+30d", "2026-11-30")).toBe("2026-12-30");
    expect(resolveDateDefault("2027-01-01", "2026-11-30")).toBe("2027-01-01");
  });

  it("sablonból dokumentum: mezők alapértékei, cég első kapcsolattartója", () => {
    const doc = documentFromTemplate(offer, { companyId: "co1" }, "Ajánlat – Bellabau", NOW);
    expect(doc.values).toEqual({ fee: "150000", validUntil: "2027-05-30" });
    expect(doc.date).toBe("2026-11-30");
    const vars = documentVariables(doc, core(), { name: "SynelWeb" }, fmt);
    expect(vars["client.name"]).toBe("Bellabau Kft.");
    expect(vars["client.taxNumber"]).toBe("1234");
    expect(vars["contact.name"]).toBe("Kovács Dániel");
    expect(vars["provider.name"]).toBe("SynelWeb");
    expect(vars.fee).toBe("150000 Ft");
    expect(vars.validUntil).toBe("D(2027-05-30)");
  });

  it("kitöltés: értékek escape-elve, hiányzó változó kiemelve", () => {
    const out = fillPlaceholders("{{a}} és {{ b }} és {{c}}", { a: "<x>", b: "B" }, (k) =>
      k === "c" ? "Cé" : k
    );
    expect(out).toBe('&lt;x&gt; és B és <mark class="missing">[Cé]</mark>');
    expect(placeholdersIn("{{a}} {{b.c}} {{a}}")).toEqual(["a", "b.c"]);
  });

  it("alapsablon átírása és visszaállítása, saját sablon", () => {
    let data = normalizeDocuments(undefined);
    expect(allTemplates(data, [offer])).toMatchObject([
      { id: "offer", builtIn: true, modified: false },
    ]);
    data = saveTemplate(data, { ...offer, name: "Árajánlat v2" }, "offer", NOW).data;
    data = saveTemplate(data, { ...offer, name: "Szerződés", kind: "contract" }, null, NOW).data;
    const list = allTemplates(data, [offer]);
    expect(list.map((t) => [t.name, t.builtIn, t.modified])).toEqual([
      ["Árajánlat v2", true, true],
      ["Szerződés", false, false],
    ]);
    data = removeTemplate(data, "offer");
    expect(allTemplates(data, [offer])[0]).toMatchObject({ name: "Árajánlat", modified: false });
  });

  it("ügyfél dokumentumai; ügyfél törlésekor a hivatkozás kiürül", () => {
    let data = normalizeDocuments(undefined);
    const a = documentFromTemplate(offer, { companyId: "co1", dealId: "d1" }, "A", NOW);
    data = saveDocument(data, a, NOW);
    expect(documentsOf(data, { companyId: "co1" })).toHaveLength(1);
    expect(documentsOf(data, { dealId: "d1" })).toHaveLength(1);
    data = onCoreRemove(data, "companies", "co1");
    expect(data.documents[0].companyId).toBeNull();
    expect(data.documents[0].dealId).toBe("d1");
  });

  it("kiállító: a CRM-ben megadott felülírja a config értékét, az üres nem", () => {
    expect(mergeProvider({ name: "A", email: "a@x" }, { name: "B", email: " " })).toEqual({
      name: "B",
      email: "a@x",
    });
    expect(normalizeDocuments({ provider: { taxNumber: 123, bad: {} } }).provider).toEqual({
      taxNumber: "123",
    });
  });

  it("új ügyfél az űrlapból: cég + hozzá kötött kapcsolattartó, vagy csak magánszemély", () => {
    const input = emptyNewClient();
    expect(hasNewClient(input)).toBe(false);
    input.company = {
      name: " Bellabau Kft. ",
      address: "Sopron",
      website: "",
      custom: { taxNumber: "1", x: " " },
    };
    input.contact = { lastName: "Kovács", firstName: "Dániel", jobTitle: "", email: "", phone: "" };
    const r = addClient(core(), input, NOW);
    const company = r.core.companies.find((c) => c.id === r.companyId);
    const contact = r.core.contacts.find((c) => c.id === r.contactId);
    expect(company).toMatchObject({
      name: "Bellabau Kft.",
      address: "Sopron",
      custom: { taxNumber: "1" },
    });
    expect(contact).toMatchObject({ lastName: "Kovács", companyId: r.companyId });

    const only = emptyNewClient();
    only.contact.lastName = "Nagy";
    const r2 = addClient(core(), only, NOW);
    expect(r2.companyId).toBeNull();
    expect(r2.core.contacts.find((c) => c.id === r2.contactId)?.companyId).toBeNull();
  });

  it("normalizálás: hiányzó mezők pótlása", () => {
    const data = normalizeDocuments({ documents: [{ id: "x", name: "N", values: { a: 1 } }] });
    expect(data.documents[0]).toMatchObject({
      status: "draft",
      kind: "other",
      values: { a: "1" },
      fields: [],
      documents: [],
    });
  });

  it("HTML: fejléc a márkával, a cím és a törzs escape-elve / beillesztve", () => {
    const lh = parseLetterhead(
      {
        brand: "SynelWeb",
        tagline: "Weboldal",
        fonts: [{ family: "Orbitron", src: "/f.ttf", weight: 600 }],
      },
      "CRM"
    );
    const html = documentHtml({
      letterhead: lh,
      title: "Árajánlat <b>",
      metaHtml: ["Kelt: 2026"],
      bodyHtml: "<p>Törzs</p>",
      documentTitle: "Ajánlat",
      lang: "hu",
      origin: "https://app.example",
    });
    expect(html).toContain('<div class="word">SynelWeb</div>');
    expect(html).toContain("<b>Árajánlat &lt;b&gt;</b>Kelt: 2026");
    expect(html).toContain("<main><p>Törzs</p></main>");
    expect(html).toContain('url("https://app.example/f.ttf")');
    expect(html).toContain("counter(pages)");
  });
});
