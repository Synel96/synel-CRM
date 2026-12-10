import { describe, expect, it } from "vitest";
import crmConfig from "@/crm.config";
import { displayValue, type FormField } from "./fields";
import { createRecord } from "./operations";
import { companyStats } from "./recordStats";
import { emptyData } from "./types";

const fmt = {
  money: (n: number) => `${n} Ft`,
  date: (s: string) => `D:${s}`,
  dateTime: (s: string) => s,
};
const f = (x: Partial<FormField> & Pick<FormField, "name" | "type">): FormField => ({
  label: x.name,
  required: false,
  ...x,
});

describe("displayValue", () => {
  it("üres érték nem jelenik meg; választó a feliratát mutatja", () => {
    expect(displayValue(f({ name: "a", type: "text" }), { a: "" }, fmt)).toBeNull();
    expect(
      displayValue(
        f({ name: "s", type: "select", options: [{ value: "x", label: "Iks" }] }),
        { s: "x" },
        fmt
      )
    ).toEqual({ text: "Iks" });
    expect(displayValue(f({ name: "m", type: "money" }), { m: 5 }, fmt)).toEqual({ text: "5 Ft" });
    const refs = f({ name: "r", type: "tags", options: [{ value: "id1", label: "Weboldal" }] });
    expect(displayValue(refs, { r: ["id1", "kézi"] }, fmt)).toEqual({ text: "Weboldal, kézi" });
  });

  it("e-mail, telefon, weboldal kattintható; egyedi mező", () => {
    expect(displayValue(f({ name: "e", type: "email" }), { e: "a@b.hu" }, fmt)?.href).toBe(
      "mailto:a@b.hu"
    );
    expect(displayValue(f({ name: "p", type: "phone" }), { p: "+36 1 234" }, fmt)?.href).toBe(
      "tel:+361234"
    );
    expect(displayValue(f({ name: "w", type: "url" }), { w: "pelda.hu" }, fmt)).toEqual({
      text: "pelda.hu",
      href: "https://pelda.hu",
    });
    expect(
      displayValue(f({ name: "custom.k", type: "text" }), { custom: { k: "érték" } }, fmt)
    ).toEqual({ text: "érték" });
  });
});

describe("companyStats", () => {
  it("kapcsolatok, nyitott ajánlatok, nyitott feladatok", () => {
    let data = emptyData();
    const company = createRecord(data, "companies", {
      name: "Alphadent",
      website: "",
      email: "",
      phone: "",
      address: "",
      industry: "",
      notes: "",
    });
    data = company.data;
    const id = company.record.id;
    data = createRecord(data, "contacts", {
      firstName: "A",
      lastName: "B",
      email: "",
      phone: "",
      jobTitle: "",
      companyId: id,
      tags: [],
      notes: "",
    }).data;
    const open = crmConfig.pipeline.find((s) => s.kind === "open")!.id;
    const won = crmConfig.pipeline.find((s) => s.kind === "won")!.id;
    for (const stageId of [open, won]) {
      data = createRecord(data, "deals", {
        title: "X",
        value: 1,
        stageId,
        contactId: null,
        companyId: id,
        expectedCloseDate: null,
        closedAt: null,
        notes: "",
      }).data;
    }
    const counts = companyStats(data, crmConfig, id).map((s) => s.count);
    expect(counts).toEqual([1, 1, 0]);
  });
});
