import type { Payment, PaymentMethod } from '@workiz/shared';

export interface ReportTotals {
  count: number;
  approvedCount: number;
  declinedCount: number;
  /** Sum of APPROVED payments only (declined money was never collected). */
  approvedCents: number;
  byMethod: Record<PaymentMethod, { count: number; cents: number }>;
}

export function computeTotals(payments: Payment[]): ReportTotals {
  const t: ReportTotals = {
    count: payments.length,
    approvedCount: 0,
    declinedCount: 0,
    approvedCents: 0,
    byMethod: { card: { count: 0, cents: 0 }, check: { count: 0, cents: 0 } },
  };
  for (const p of payments) {
    if (p.status === 'approved') {
      t.approvedCount++;
      t.approvedCents += p.amountCents;
      t.byMethod[p.method].count++;
      t.byMethod[p.method].cents += p.amountCents;
    } else {
      t.declinedCount++;
    }
  }
  return t;
}

const DAY_MS = 86_400_000;

/** Start (UTC ms) of the technician's local day, given their UTC offset in minutes (e.g. Israel winter = 120). */
export function startOfLocalDay(nowMs: number, offsetMinutes: number): number {
  const local = nowMs + offsetMinutes * 60_000;
  return Math.floor(local / DAY_MS) * DAY_MS - offsetMinutes * 60_000;
}

export function localDateKey(ms: number, offsetMinutes: number): string {
  return new Date(ms + offsetMinutes * 60_000).toISOString().slice(0, 10);
}

export interface HomeStats {
  today: ReportTotals;
  yesterdayApprovedCents: number;
  days: { date: string; approvedCents: number; count: number }[];
  successRate: number | null;
  averageCents: number | null;
}

/** `payments` must cover at least the last `days` local days. */
export function computeHomeStats(
  payments: Payment[],
  nowMs: number,
  offsetMinutes: number,
  days = 7,
): HomeStats {
  const todayStart = startOfLocalDay(nowMs, offsetMinutes);
  const buckets = new Map<string, { date: string; approvedCents: number; count: number }>();
  for (let i = days - 1; i >= 0; i--) {
    const date = localDateKey(todayStart - i * DAY_MS, offsetMinutes);
    buckets.set(date, { date, approvedCents: 0, count: 0 });
  }
  const todayPayments: Payment[] = [];
  for (const p of payments) {
    const ms = new Date(p.createdAt).getTime();
    const b = buckets.get(localDateKey(ms, offsetMinutes));
    if (b) {
      b.count++;
      if (p.status === 'approved') b.approvedCents += p.amountCents;
    }
    if (ms >= todayStart) todayPayments.push(p);
  }
  const today = computeTotals(todayPayments);
  const list = [...buckets.values()];
  const yesterday = list[list.length - 2];
  return {
    today,
    yesterdayApprovedCents: yesterday?.approvedCents ?? 0,
    days: list,
    successRate: today.count ? today.approvedCount / today.count : null,
    averageCents: today.approvedCount ? Math.round(today.approvedCents / today.approvedCount) : null,
  };
}
