import { describe, expect, it } from "vitest";
import {
  addInvoice,
  duePeriods,
  feesByMonth,
  receivedByMonth,
  invoicesOf,
  isPaid,
  removeInvoice,
  isRunning,
  monthlyValue,
  normalizeSubscriptions,
  onCoreRemove,
  periodOf,
  saveSubscription,
  setPaid,
  stats,
  subscriptionsOf,
  type SubscriptionInput,
} from "./logic";
import type { SubscriptionsData } from "./types";

const TODAY = new Date(2026, 10, 30); // 2026. november 30.
const base: SubscriptionInput = {
  name: "Weblap karbantartás",
  serviceId: null,
  contactId: "c1",
  companyId: null,
  fee: 25_000,
  billing: "monthly",
  startDate: "2026-08-15",
  endDate: null,
  status: "active",
  notes: "",
};
const make = (
  input: Partial<SubscriptionInput> = {},
  data: SubscriptionsData = { subscriptions: [] }
) => saveSubscription(data, { ...base, ...input }, null, TODAY);

describe("időszakok", () => {
  it("havi, éves, egyszeri", () => {
    expect(periodOf("monthly", TODAY)).toBe("2026-11");
    expect(periodOf("yearly", TODAY)).toBe("2026");
    expect(periodOf("once", TODAY)).toBe("once");
  });

  it("esedékes hónapok a kezdettől a mostaniig, a legújabb elöl", () => {
    const { subscription } = make();
    expect(duePeriods(subscription, TODAY)).toEqual(["2026-11", "2026-10", "2026-09", "2026-08"]);
    expect(duePeriods({ ...subscription, startDate: "2024-01-01" }, TODAY, 3)).toEqual([
      "2026-11",
      "2026-10",
      "2026-09",
    ]);
    expect(duePeriods({ ...subscription, endDate: "2026-09-30" }, TODAY)).toEqual([
      "2026-09",
      "2026-08",
    ]);
    expect(
      duePeriods({ ...subscription, billing: "yearly", startDate: "2025-03-01" }, TODAY)
    ).toEqual(["2026", "2025"]);
  });

  it("fut-e: állapot, kezdet, lejárat", () => {
    const { subscription: s } = make();
    expect(isRunning(s, TODAY)).toBe(true);
    expect(isRunning({ ...s, status: "paused" }, TODAY)).toBe(false);
    expect(isRunning({ ...s, startDate: "2026-12-01" }, TODAY)).toBe(false);
    expect(isRunning({ ...s, endDate: "2026-11-29" }, TODAY)).toBe(false);
    expect(isRunning({ ...s, endDate: "2026-11-30" }, TODAY)).toBe(true);
  });
});

describe("fizetés és összesítés", () => {
  it("fizetve pipa: be, ki; az első fizetés ideje megmarad", () => {
    const { data, subscription } = make();
    const later = new Date(2026, 11, 2);
    let next = setPaid(data, subscription.id, "2026-11", true, TODAY);
    const paidAt = next.subscriptions[0].payments["2026-11"].paidAt;
    next = setPaid(next, subscription.id, "2026-11", true, later);
    expect(next.subscriptions[0].payments["2026-11"].paidAt).toBe(paidAt);
    next = setPaid(next, subscription.id, "2026-11", false, later);
    expect(next.subscriptions[0].payments).toEqual({});
  });

  it("számla az időszakhoz, fizetéstől függetlenül; a fizetés visszavonása megtartja", () => {
    const { data, subscription } = make();
    const doc = {
      id: "d1",
      name: "szamla.pdf",
      url: "",
      publicId: "x/szamla.pdf",
      private: true,
      size: 10,
      uploadedAt: "2026-11-30T10:00:00Z",
    };
    let next = addInvoice(data, subscription.id, "2026-11", doc, TODAY);
    let s = next.subscriptions[0];
    expect(invoicesOf(s, "2026-11")).toEqual([doc]);
    expect(isPaid(s, "2026-11")).toBe(false);
    next = setPaid(next, s.id, "2026-11", true, TODAY);
    next = setPaid(next, s.id, "2026-11", false, TODAY);
    s = next.subscriptions[0];
    expect(invoicesOf(s, "2026-11")).toHaveLength(1);
    next = removeInvoice(next, s.id, "2026-11", "d1", TODAY);
    expect(next.subscriptions[0].payments).toEqual({});
  });

  it("havi bevétel, e havi fizetve / esedékes", () => {
    let { data } = make();
    const second = make({ name: "Hosting", fee: 120_000, billing: "yearly" }, data);
    data = make({ name: "Logó", fee: 80_000, billing: "once" }, second.data).data;
    data = make({ name: "Szünetel", status: "paused" }, data).data;
    data = setPaid(data, data.subscriptions[0].id, "2026-11", true, TODAY);
    data = make({ name: "Jövő hónaptól", startDate: "2026-12-01", fee: 30_000 }, data).data;
    const s = stats(data, TODAY);
    expect(s.active).toBe(3);
    expect(s.monthlyRevenue).toBe(35_000);
    // Esedékes: havi 25 000 (fizetve) + éves 120 000 + egyszeri 80 000.
    expect(s.dueThisPeriod).toBe(3);
    expect(s.paidThisPeriod).toBe(1);
    expect(s.expected).toBe(225_000);
    expect(s.received).toBe(25_000);
    expect(s.outstanding).toBe(200_000);
    expect(s.unpaid.map((x) => x.name)).toEqual(["Hosting", "Logó"]);
    expect(s.upcoming.map((x) => x.name)).toEqual(["Jövő hónaptól"]);
    expect(s.upcomingMonthly).toBe(30_000);
    expect(monthlyValue({ ...second.subscription, fee: null })).toBe(0);
  });
});

describe("ügyfélhez kötés", () => {
  it("kapcsolat és cég szerint szűr; törléskor a hivatkozás kiürül", () => {
    let { data } = make({ companyId: "co1" });
    data = make({ contactId: "c2", companyId: null }, data).data;
    expect(subscriptionsOf(data, { contactId: "c1" })).toHaveLength(1);
    expect(subscriptionsOf(data, { companyId: "co1" })).toHaveLength(1);
    const after = onCoreRemove(data, "contacts", "c1");
    expect(after.subscriptions[0].contactId).toBeNull();
    expect(after.subscriptions).toHaveLength(2);
  });

  it("hiányos mentés normalizálása", () => {
    const n = normalizeSubscriptions({ subscriptions: [{ id: "x", name: "A" }] });
    expect(n.subscriptions[0]).toMatchObject({
      billing: "monthly",
      status: "active",
      payments: {},
      documents: [],
    });
  });
});

describe("diagram-adatok", () => {
  it("befolyt díjak a fizetés hónapjában; esedékes díjak kifizetve / nincs", () => {
    const { data, subscription } = make();
    let next = setPaid(data, subscription.id, "2026-10", true, new Date(2026, 9, 3));
    next = setPaid(next, subscription.id, "2026-09", true, new Date(2026, 9, 3));
    const months = ["2026-09", "2026-10", "2026-11"];
    expect(receivedByMonth(next, months)).toEqual([0, 50_000, 0]);
    expect(feesByMonth(next, months, TODAY)).toEqual({
      paid: [25_000, 25_000, 0],
      unpaid: [0, 0, 25_000],
    });
  });
});
