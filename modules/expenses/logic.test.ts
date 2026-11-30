import { describe, expect, it } from "vitest";
import { withPaid } from "@/src/crm/billing";
import {
  byCategory,
  expenseStats,
  expensesByMonth,
  expensesOf,
  onCoreRemove,
  normalizeExpenses,
  saveExpense,
  updateExpense,
  type ExpenseInput,
} from "./logic";
import type { ExpensesData } from "./types";

const TODAY = new Date(2026, 10, 30);
const base: ExpenseInput = {
  name: "Tárhely",
  category: "Tárhely és domain",
  vendor: "Rackhost",
  contactId: null,
  companyId: null,
  fee: 5_000,
  billing: "monthly",
  startDate: "2026-09-01",
  endDate: null,
  status: "active",
  notes: "",
};
const add = (input: Partial<ExpenseInput>, data: ExpensesData = { expenses: [] }) =>
  saveExpense(data, { ...base, ...input }, null, TODAY).data;

describe("kiadások", () => {
  it("havi rendszeres kiadás, e havi fizetendő és kifizetett", () => {
    let data = add({});
    data = add(
      {
        name: "Figma",
        category: "Szoftver és előfizetés",
        fee: 120_000,
        billing: "yearly",
        startDate: "2026-02-01",
      },
      data
    );
    data = add(
      {
        name: "Laptop",
        category: "Eszköz",
        fee: 400_000,
        billing: "once",
        startDate: "2026-11-10",
      },
      data
    );
    data = updateExpense(data, data.expenses[0].id, (e) => withPaid(e, "2026-11", true, TODAY));
    const s = expenseStats(data, TODAY);
    expect(s.monthly).toBe(15_000);
    expect(s.paidAmount).toBe(5_000);
    expect(s.outstanding).toBe(520_000);
  });

  it("hónaponként és kategóriánként (esedékesség szerint)", () => {
    let data = add({});
    data = add(
      {
        name: "Laptop",
        category: "Eszköz",
        fee: 400_000,
        billing: "once",
        startDate: "2026-11-10",
      },
      data
    );
    const months = ["2026-09", "2026-10", "2026-11"];
    expect(expensesByMonth(data, months, TODAY)).toEqual([5_000, 5_000, 405_000]);
    expect(byCategory(data, months, TODAY)).toEqual([
      ["Eszköz", 400_000],
      ["Tárhely és domain", 15_000],
    ]);
  });

  it("kapcsolathoz / céghez köthető; törléskor a hivatkozás kiürül", () => {
    let data = add({ name: "Alvállalkozó", contactId: "c1", companyId: "co1" });
    data = add({ name: "Másik" }, data);
    expect(expensesOf(data, { contactId: "c1" }).map((e) => e.name)).toEqual(["Alvállalkozó"]);
    expect(expensesOf(data, { companyId: "co1" })).toHaveLength(1);
    const after = onCoreRemove(data, "companies", "co1");
    expect(after.expenses[0].companyId).toBeNull();
    expect(after.expenses).toHaveLength(2);
  });

  it("hiányos mentés normalizálása", () => {
    const n = normalizeExpenses({ expenses: [{ id: "x", name: "A" }] });
    expect(n.expenses[0]).toMatchObject({
      category: "",
      vendor: "",
      billing: "monthly",
      payments: {},
    });
  });
});
