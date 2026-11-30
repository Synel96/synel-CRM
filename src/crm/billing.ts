/*
 * Ismétlődő és egyszeri tételek közös logikája (havi / éves / egyszeri díj,
 * esedékes időszakok, „fizetve” pipa, számlák). A Szerződések (bevétel) és a
 * Kiadások bővítmény is erre épül. Tiszta logika, unit-tesztelt.
 */
import type { Id } from "./types";

/** Számlázás: havi, éves vagy egyszeri. */
export type Billing = "monthly" | "yearly" | "once";
export type BillableStatus = "active" | "paused" | "ended";

/** Feltöltött dokumentum (pl. szerződés, számla). */
export interface StoredDocument {
  id: Id;
  name: string;
  /** Nyilvános URL, vagy privát tárolásnál üres (megnyitáskor kér linket). */
  url: string;
  /** Cloudinary public_id (privát vagy nyilvános fájlnál). */
  publicId: string | null;
  /** Privát tárolás: megnyitáshoz a backend ad rövid ideig érvényes linket. */
  private: boolean;
  size: number;
  uploadedAt: string;
}

/** Egy számlázási időszak: mikor fizették, és a hozzá feltöltött számlák. */
export interface PeriodRecord {
  /** A fizetés ideje (ISO); null, ha még nincs fizetve. */
  paidAt: string | null;
  invoices: StoredDocument[];
}

/** Egy ismétlődő vagy egyszeri tétel közös mezői. */
export interface Billable {
  id: Id;
  createdAt: string;
  updatedAt: string;
  name: string;
  /** Összeg (díj vagy kiadás). */
  fee: number | null;
  billing: Billing;
  /** YYYY-MM-DD */
  startDate: string | null;
  endDate: string | null;
  status: BillableStatus;
  /** Időszak („2026-11” havi, „2026” éves, „once” egyszeri) → fizetés és számlák. */
  payments: Record<string, PeriodRecord>;
  documents: StoredDocument[];
  notes: string;
}

export const BILLINGS: Billing[] = ["monthly", "yearly", "once"];

/** Betöltött tétel közös mezőinek pótlása (régi/hiányos mentéshez). */
export function normalizeBillable<T extends Billable>(s: T): T {
  return {
    ...s,
    billing: BILLINGS.includes(s.billing) ? s.billing : "monthly",
    status: s.status ?? "active",
    payments: normalizePayments(s.payments),
    documents: Array.isArray(s.documents) ? s.documents : [],
    notes: s.notes ?? "",
  };
}

/** Régi mentés: időszak → fizetés ideje (szöveg); új: { paidAt, invoices }. */
export function normalizePayments(raw: unknown): Record<string, PeriodRecord> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, PeriodRecord> = {};
  for (const [period, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value === "string") out[period] = { paidAt: value, invoices: [] };
    else if (value && typeof value === "object") {
      const v = value as Partial<PeriodRecord>;
      out[period] = {
        paidAt: typeof v.paidAt === "string" ? v.paidAt : null,
        invoices: Array.isArray(v.invoices) ? v.invoices : [],
      };
    }
  }
  return out;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Az a számlázási időszak, amelybe a nap esik: „2026-11”, „2026” vagy „once”. */
export function periodOf(billing: Billing, date: Date): string {
  if (billing === "once") return "once";
  if (billing === "yearly") return String(date.getFullYear());
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
}

/** Az időszak részei (a felület adja a hónapneveket). */
export function periodParts(period: string): { year: number; month: number | null } {
  const [y, m] = period.split("-");
  return { year: Number(y), month: m ? Number(m) : null };
}

const parseDay = (s: string | null) => (s ? new Date(`${s}T00:00:00`) : null);

/** Él-e a tétel az adott napon (aktív, elkezdődött, nem járt le). */
export function isRunning(s: Billable, today: Date): boolean {
  if (s.status !== "active") return false;
  const start = parseDay(s.startDate);
  const end = parseDay(s.endDate);
  if (start && start > today) return false;
  if (end && end < new Date(today.getFullYear(), today.getMonth(), today.getDate())) return false;
  return true;
}

/** Aktív, de a kezdete még a jövőben van (pl. jövő hónaptól indul). */
export function isUpcoming(s: Billable, today: Date): boolean {
  const start = parseDay(s.startDate);
  return s.status === "active" && start !== null && start > today;
}

/**
 * Az esedékes időszakok, a legújabb elöl: a kezdettől (vagy legfeljebb
 * `limit` időszakkal korábbról) a mostaniig, illetve a lejáratig.
 */
export function duePeriods(s: Billable, today: Date, limit = 12): string[] {
  if (s.billing === "once") return ["once"];
  const start = parseDay(s.startDate) ?? today;
  const end = parseDay(s.endDate);
  const last = end && end < today ? end : today;
  const out: string[] = [];
  const cursor =
    s.billing === "yearly"
      ? new Date(last.getFullYear(), 0, 1)
      : new Date(last.getFullYear(), last.getMonth(), 1);
  const first =
    s.billing === "yearly"
      ? new Date(start.getFullYear(), 0, 1)
      : new Date(start.getFullYear(), start.getMonth(), 1);
  while (cursor >= first && out.length < limit) {
    out.push(periodOf(s.billing, cursor));
    if (s.billing === "yearly") cursor.setFullYear(cursor.getFullYear() - 1);
    else cursor.setMonth(cursor.getMonth() - 1);
  }
  return out;
}

export const isPaid = (s: Billable, period: string) => Boolean(s.payments[period]?.paidAt);

/**
 * A listában pipálható időszak: futó tételnél a mostani (e havi / idei /
 * egyszeri), hamarosan induló tételnél az első (előre utalás);
 * szüneteltetett vagy lezárt tételnél nincs.
 */
export function checkablePeriod(s: Billable, today: Date): string | null {
  if (isRunning(s, today)) return periodOf(s.billing, today);
  const start = parseDay(s.startDate);
  if (start && isUpcoming(s, today)) return periodOf(s.billing, start);
  return null;
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/**
 * Késésben van-e: egy korábbi időszak (előző hónap / év) díja nincs
 * kifizetve, vagy egyszeri tételnél a dátuma elmúlt, és nincs kifizetve.
 * Az aktuális időszak még nem késés.
 */
export function isLate(s: Billable, today: Date): boolean {
  if (s.status !== "active") return false;
  if (s.billing === "once") {
    const due = parseDay(s.startDate);
    return due !== null && due < startOfDay(today) && !isPaid(s, "once");
  }
  if (typeof s.fee !== "number" || s.fee <= 0) return false;
  const current = periodOf(s.billing, today);
  return duePeriods(s, today).some((p) => p !== current && !isPaid(s, p));
}

/** Egy korábbi (már lejárt) időszak-e, pl. az előző hónap. */
export const isPastPeriod = (s: Billable, period: string, today: Date) =>
  period === "once"
    ? (parseDay(s.startDate) ?? today) < startOfDay(today)
    : period < periodOf(s.billing, today);

export type BillableState = "upcoming" | "late" | "active" | "paused" | "ended";

/** Az állapotjelző: hamarosan / késésben / aktív / szünetel / lezárt. */
export function billableState(s: Billable, today: Date): BillableState {
  if (isUpcoming(s, today)) return "upcoming";
  if (isLate(s, today)) return "late";
  if (s.status === "paused") return "paused";
  if (isRunning(s, today)) return "active";
  return "ended";
}

export const invoicesOf = (s: Billable, period: string): StoredDocument[] =>
  s.payments[period]?.invoices ?? [];

/** Egy tétel egy időszakának módosítása (üres időszakot nem tárolunk). */
export function updatePeriodOf<T extends Billable>(
  s: T,
  period: string,
  fn: (record: PeriodRecord) => PeriodRecord,
  now = new Date()
): T {
  const next = fn(s.payments[period] ?? { paidAt: null, invoices: [] });
  const payments = { ...s.payments };
  if (!next.paidAt && next.invoices.length === 0) delete payments[period];
  else payments[period] = next;
  return { ...s, payments, updatedAt: now.toISOString() };
}

export const withPaid = <T extends Billable>(
  s: T,
  period: string,
  paid: boolean,
  now = new Date()
) =>
  updatePeriodOf(
    s,
    period,
    (r) => ({ ...r, paidAt: paid ? (r.paidAt ?? now.toISOString()) : null }),
    now
  );

export const withInvoice = <T extends Billable>(
  s: T,
  period: string,
  doc: StoredDocument,
  now = new Date()
) => updatePeriodOf(s, period, (r) => ({ ...r, invoices: [...r.invoices, doc] }), now);

export const withoutInvoice = <T extends Billable>(
  s: T,
  period: string,
  docId: Id,
  now = new Date()
) =>
  updatePeriodOf(
    s,
    period,
    (r) => ({ ...r, invoices: r.invoices.filter((d) => d.id !== docId) }),
    now
  );

/** Havi értékre átszámolt összeg (éves / 12; egyszeri nem rendszeres). */
export function monthlyValue(s: Billable): number {
  if (typeof s.fee !== "number") return 0;
  if (s.billing === "monthly") return s.fee;
  if (s.billing === "yearly") return s.fee / 12;
  return 0;
}

/**
 * Összesítés az aktuális időszakra. Esedékes: minden futó, összeggel bíró
 * tétel a mostani időszakában (havi e hónapban, éves idén, egyszeri tétel).
 */
export function billingStats<T extends Billable>(list: T[], today: Date) {
  const running = list.filter((s) => isRunning(s, today));
  const recurring = running.filter((s) => s.billing !== "once");
  const due = running.filter((s) => typeof s.fee === "number" && s.fee > 0);
  const paid = due.filter((s) => isPaid(s, periodOf(s.billing, today)));
  const unpaid = due.filter((s) => !paid.includes(s));
  const upcoming = list.filter((s) => isUpcoming(s, today));
  const sum = (items: T[]) => items.reduce((total, s) => total + (s.fee ?? 0), 0);
  const monthly = (items: T[]) =>
    Math.round(items.reduce((total, s) => total + monthlyValue(s), 0));
  return {
    active: running.length,
    /** Havi rendszeres összeg (éves / 12). */
    monthly: monthly(recurring),
    /** Esedékes összeg és tételszám ebben az időszakban. */
    expected: sum(due),
    dueThisPeriod: due.length,
    /** Ebből kifizetve. */
    paidAmount: sum(paid),
    paidThisPeriod: paid.length,
    /** Még nincs kifizetve. */
    outstanding: sum(unpaid),
    unpaid,
    /** Később induló tételek (havi értéken). */
    upcoming,
    upcomingMonthly: monthly(upcoming),
  };
}

/** Az időszak melyik hónapra esik (éves: a kezdés hónapjában; egyszeri: a kezdetkor). */
export function periodMonth(s: Billable, period: string): string | null {
  const start = s.startDate ?? s.createdAt;
  if (period === "once") return start.slice(0, 7);
  if (/^\d{4}$/.test(period)) return `${period}-${start.slice(5, 7)}`;
  return period;
}

function monthOfDate(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

/** Kifizetett összegek hónaponként (a fizetés hónapjában). */
export function paidByMonth(list: Billable[], months: string[]): number[] {
  const index = new Map(months.map((m, i) => [m, i]));
  const values = months.map(() => 0);
  for (const s of list) {
    for (const record of Object.values(s.payments)) {
      const m = record.paidAt ? monthOfDate(record.paidAt) : null;
      const i = m ? index.get(m) : undefined;
      if (i !== undefined) values[i] += s.fee ?? 0;
    }
  }
  return values;
}

/** Esedékes összegek hónaponként: kifizetve / még nincs (az időszak hónapjában). */
export function dueByMonth(list: Billable[], months: string[], today: Date) {
  const index = new Map(months.map((m, i) => [m, i]));
  const paid = months.map(() => 0);
  const unpaid = months.map(() => 0);
  for (const s of list) {
    if (typeof s.fee !== "number" || s.fee <= 0 || s.status === "paused") continue;
    for (const period of duePeriods(s, today, 36)) {
      const m = periodMonth(s, period);
      const i = m ? index.get(m) : undefined;
      if (i === undefined) continue;
      if (isPaid(s, period)) paid[i] += s.fee;
      else unpaid[i] += s.fee;
    }
  }
  return { paid, unpaid };
}
