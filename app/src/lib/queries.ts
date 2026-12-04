import { QueryClient, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import type { Payment } from '@workiz/shared';
import { ApiError, api, type HomeStats, type ReportFilters } from './api';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      // The simulated gateway fails now and then: retry transient errors, never client errors (4xx).
      retry: (count, err) => count < 3 && (!(err instanceof ApiError) || err.retryable),
    },
  },
});

export const keys = {
  stats: ['stats'] as const,
  latest: ['latest'] as const,
  report: (f: ReportFilters) => ['payments', 'report', f] as const,
};

/** The technician's UTC offset in minutes (Israel winter = 120), so "today" means THEIR today. */
const tzOffsetMinutes = () => -new Date().getTimezoneOffset();

export const useStats = () => useQuery({ queryKey: keys.stats, queryFn: () => api.stats(tzOffsetMinutes()) });
export const useLatest = () => useQuery({ queryKey: keys.latest, queryFn: () => api.latest(5) });

export const useReport = (filters: ReportFilters) =>
  useInfiniteQuery({
    queryKey: keys.report(filters),
    initialPageParam: 0,
    queryFn: ({ pageParam }) => api.report(filters, pageParam),
    getNextPageParam: (last, all) => (last.hasMore ? all.reduce((n, p) => n + p.items.length, 0) : undefined),
  });

/**
 * Pure helper: applies one new payment to cached Home stats, so the dashboard changes the instant the
 * payment succeeds. A background refetch then replaces it with the server's authoritative numbers.
 */
export function applyPaymentToStats(stats: HomeStats, p: Payment): HomeStats {
  const today = structuredClone(stats.today);
  today.count++;
  if (p.status === 'approved') {
    today.approvedCount++;
    today.approvedCents += p.amountCents;
    today.byMethod[p.method].count++;
    today.byMethod[p.method].cents += p.amountCents;
  } else {
    today.declinedCount++;
  }
  const days = stats.days.map((d) => ({ ...d }));
  const last = days[days.length - 1];
  if (last) {
    last.count++;
    if (p.status === 'approved') last.approvedCents += p.amountCents;
  }
  return {
    ...stats,
    today,
    days,
    successRate: today.approvedCount / today.count,
    averageCents: today.approvedCount ? Math.round(today.approvedCents / today.approvedCount) : null,
  };
}

/** Called after a successful payment: update Home immediately, then refresh everything for real. */
export function onPaymentCreated(p: Payment) {
  queryClient.setQueryData<HomeStats>(keys.stats, (old) => (old ? applyPaymentToStats(old, p) : old));
  queryClient.setQueryData<{ items: Payment[] }>(keys.latest, (old) =>
    old ? { items: [p, ...old.items.filter((x) => x.id !== p.id)].slice(0, 5) } : old,
  );
  void queryClient.invalidateQueries({ queryKey: keys.stats });
  void queryClient.invalidateQueries({ queryKey: keys.latest });
  void queryClient.invalidateQueries({ queryKey: ['payments'] });
}
