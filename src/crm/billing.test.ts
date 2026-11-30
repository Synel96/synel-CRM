import { describe, expect, it } from "vitest";
import { billableState, checkablePeriod, isLate, withPaid, type Billable } from "./billing";

const TODAY = new Date(2026, 10, 30);
const item = (x: Partial<Billable> = {}): Billable => ({
  id: "1",
  createdAt: "2026-08-01T00:00:00Z",
  updatedAt: "2026-08-01T00:00:00Z",
  name: "Karbantartás",
  fee: 25_000,
  billing: "monthly",
  startDate: "2026-10-01",
  endDate: null,
  status: "active",
  payments: {},
  documents: [],
  notes: "",
  ...x,
});

describe("állapot", () => {
  it("késésben: az előző hónap nincs kifizetve; az aktuális hónap még nem késés", () => {
    const s = item();
    expect(isLate(s, TODAY)).toBe(true);
    expect(billableState(s, TODAY)).toBe("late");
    const paidOctober = withPaid(s, "2026-10", true, TODAY);
    expect(isLate(paidOctober, TODAY)).toBe(false);
    expect(billableState(paidOctober, TODAY)).toBe("active");
  });

  it("egyszeri tétel: elmúlt dátum és nincs fizetve → késésben", () => {
    expect(isLate(item({ billing: "once", startDate: "2026-11-20" }), TODAY)).toBe(true);
    expect(isLate(item({ billing: "once", startDate: "2026-11-30" }), TODAY)).toBe(false);
    const paid = withPaid(item({ billing: "once", startDate: "2026-11-20" }), "once", true, TODAY);
    expect(isLate(paid, TODAY)).toBe(false);
  });

  it("hamarosan, szünetel, lezárt", () => {
    expect(billableState(item({ startDate: "2026-12-01" }), TODAY)).toBe("upcoming");
    expect(billableState(item({ status: "paused" }), TODAY)).toBe("paused");
    expect(billableState(item({ status: "ended" }), TODAY)).toBe("ended");
    expect(
      billableState(
        item({
          startDate: "2026-11-01",
          endDate: "2026-11-15",
          payments: { "2026-11": { paidAt: "x", invoices: [] } },
        }),
        TODAY
      )
    ).toBe("ended");
  });
});

describe("pipálható időszak", () => {
  const base = {
    id: "x",
    createdAt: "",
    updatedAt: "",
    name: "Karbantartás",
    fee: 25000,
    billing: "monthly" as const,
    startDate: "2026-12-01",
    endDate: null,
    status: "active" as const,
    payments: {},
    documents: [],
    notes: "",
  };
  const today = new Date(2026, 10, 30);
  it("futónál a mostani, hamarosan indulónál az első, lezártnál nincs", () => {
    expect(checkablePeriod(base, today)).toBe("2026-12");
    expect(checkablePeriod({ ...base, startDate: "2026-11-01" }, today)).toBe("2026-11");
    expect(checkablePeriod({ ...base, startDate: "2026-11-01", fee: null }, today)).toBe("2026-11");
    expect(checkablePeriod({ ...base, status: "ended" }, today)).toBeNull();
    expect(checkablePeriod({ ...base, billing: "once" }, today)).toBe("once");
  });
});
